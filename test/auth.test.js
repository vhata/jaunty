import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, sign, createHash } from "node:crypto";
import worker from "../worker/index.js";
import smoke from "../worker/auth-smoke.js";

const origin = "https://jaunty.example";
function setup(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec("PRAGMA foreign_keys=ON");
  for (const migration of ["0001_travel", "0002_accounts", "0003_logs"])
    sql.exec(
      readFileSync(
        new URL("../worker/migrations/" + migration + ".sql", import.meta.url),
        "utf8",
      ),
    );
  const env = {
    AUTH_ORIGIN: origin,
    GOOGLE_CLIENT_ID: "google-id",
    GOOGLE_CLIENT_SECRET: "private-google",
    DISCORD_CLIENT_ID: "discord-id",
    DISCORD_CLIENT_SECRET: "private-discord",
    LIMIT: { limit: async () => ({ success: true }) },
    DB: {
      prepare(query) {
        const statement = sql.prepare(query);
        return {
          bind(...args) {
            return {
              first: () => statement.get(...args) ?? null,
              run: () => statement.run(...args),
            };
          },
        };
      },
      batch(queries) {
        return queries.map((q) => q.run());
      },
    },
  };
  async function get(path, cookie = "", status = 200) {
    const response = await worker.fetch(
      new Request(origin + path, { headers: { Cookie: cookie } }),
      env,
    );
    assert.equal(response.status, status, path);
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response;
  }
  async function start(provider) {
    const result = await get(
      "/auth/" + provider + "/start?return=https://elsewhere.invalid",
      "",
      303,
    );
    const url = new URL(result.headers.get("location"));
    const cookie = result.headers.get("set-cookie");
    assert.match(
      cookie,
      /^__Host-jaunty-login=.*HttpOnly; SameSite=Lax; Max-Age=600; Secure/,
    );
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    const redirect = url.searchParams.get("redirect_uri");
    assert.equal(redirect, origin + "/auth/" + provider + "/callback");
    assert.ok(!url.href.includes("private-"));
    const path =
      new URL(redirect).pathname +
      "?code=fictional&state=" +
      url.searchParams.get("state");
    return { url, cookie: cookie.split(";")[0], path };
  }
  return { sql, env, get, start };
}

test("only configured providers appear on the registered HTTPS origin, never the smoke identity", async (t) => {
  const { get, env } = setup(t);
  const list = await (await get("/api/session")).json();
  assert.deepEqual(list, {
    user: null,
    providers: [
      { id: "google", name: "Google" },
      { id: "discord", name: "Discord" },
    ],
  });
  delete env.GOOGLE_CLIENT_SECRET;
  assert.deepEqual((await (await get("/api/session")).json()).providers, [
    list.providers[1],
  ]);
  await get("/auth/google/start", "", 404);
  await get("/auth/test/start", "", 404);
  assert.equal(
    (await smoke.fetch(new Request(origin + "/auth/test/start"), env)).status,
    404,
  );
  env.AUTH_ORIGIN = "https://other.example";
  await get("/auth/discord/start", "", 404);
  assert.deepEqual(await (await get("/api/session")).json(), {
    user: null,
    providers: [],
  });
});

test("callback must match this browser, provider, state and lifetime and can run only once", async (t) => {
  const { get, sql, start } = setup(t);
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw Error();
  });
  const { cookie, path } = await start("google");
  for (const [url, header] of [
    [path, ""],
    [path.replace("google", "discord"), cookie],
    [path + "bad", cookie],
    [path, cookie],
  ]) {
    assert.equal(
      (await get(url, header, 303)).headers.get("location"),
      "/?auth=failed",
    );
  }
  const expired = await start("discord");
  sql.exec("UPDATE login_attempts SET expires=0");
  assert.equal(
    (await get(expired.path, expired.cookie, 303)).headers.get("location"),
    "/?auth=failed",
  );
  assert.equal(fetch.mock.calls.length, 0);
  assert.equal(sql.prepare("SELECT count(*) n FROM sessions").get().n, 0);
});

test("Google validates the signed ID token and nonce, Discord looks up only the account identity", async (t) => {
  const { get, sql, start } = setup(t);
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const key = {
    ...publicKey.export({ format: "jwk" }),
    kid: "one",
    alg: "RS256",
    use: "sig",
  };
  const encode = (data) =>
    Buffer.from(JSON.stringify(data)).toString("base64url");
  let flow, provider, invalid;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push([String(url), options]);
    if (String(url) === "https://www.googleapis.com/oauth2/v3/certs")
      return Response.json({ keys: [key] });
    if (String(url) === "https://discord.com/api/v10/users/@me")
      return Response.json({
        id: "123",
        username: "Ada",
        email: "ignored@example.invalid",
      });
    const tokens = { access_token: "example-token", token_type: "Bearer" };
    if (provider === "google") {
      const now = Math.floor(Date.now() / 1000);
      const body =
        encode({ alg: "RS256", kid: "one" }) +
        "." +
        encode({
          iss: "https://accounts.google.com",
          aud: "google-id",
          iat: now,
          exp: now + 300,
          nonce:
            invalid === "nonce" ? "wrong" : flow.url.searchParams.get("nonce"),
          sub: "123",
          name: "Ada",
          email: "ada@example.invalid",
          email_verified: true,
        });
      tokens.id_token =
        body +
        "." +
        sign(
          "sha256",
          Buffer.from(invalid === "signature" ? "other" : body),
          privateKey,
        ).toString("base64url");
    }
    return Response.json(tokens);
  });
  const ids = [];
  for ([provider, invalid] of [
    ["google", "nonce"],
    ["google", "signature"],
    ["google"],
    ["google"],
    ["discord"],
  ]) {
    flow = await start(provider);
    assert.equal(
      flow.url.searchParams.get("scope"),
      provider === "google" ? "openid email profile" : "identify",
    );
    requests.length = 0;
    const result = await get(
      flow.path +
        (provider === "discord" ? "&iss=https%3A%2F%2Fdiscord.com" : ""),
      flow.cookie,
      303,
    );
    const [endpoint, options] = requests[0];
    assert.equal(
      endpoint,
      provider === "google"
        ? "https://oauth2.googleapis.com/token"
        : "https://discord.com/api/oauth2/token",
    );
    const params = new URLSearchParams(options.body);
    assert.equal(params.get("client_secret"), "private-" + provider);
    assert.equal(
      createHash("sha256")
        .update(params.get("code_verifier"))
        .digest("base64url"),
      flow.url.searchParams.get("code_challenge"),
    );
    if (invalid) {
      assert.equal(result.headers.get("location"), "/?auth=failed");
      assert.equal(sql.prepare("SELECT count(*) n FROM sessions").get().n, 0);
      continue;
    }
    assert.equal(result.headers.get("location"), "/");
    const cookie = result.headers.getSetCookie()[0];
    assert.match(
      cookie,
      /^__Host-jaunty-session=.*HttpOnly; SameSite=Lax; Max-Age=2592000; Secure/,
    );
    const session = cookie.split(";")[0];
    const { user } = await (await get("/api/session", session)).json();
    assert.equal(user.name, "Ada");
    assert.equal(
      user.email,
      provider === "google" ? "ada@example.invalid" : null,
    );
    assert.equal(user.provider, provider);
    ids.push(user.id);
    if (provider === "discord")
      assert.equal(
        new Headers(requests.at(-1)[1].headers).get("authorization"),
        "Bearer example-token",
      );
    assert.notEqual(
      sql.prepare("SELECT token_hash FROM sessions").get().token_hash,
      session.split("=")[1],
    );
    sql.exec("UPDATE sessions SET expires=0");
    assert.equal(
      (await (await get("/api/session", session)).json()).user,
      null,
    );
  }
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[1], ids[2]);
});
