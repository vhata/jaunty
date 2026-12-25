import * as oauth from "oauth4webapi";
import { authorization, configured, identify } from "./auth-providers.js";

const lifetime = 30 * 86400;
const loginWindow = 600;
const now = () => Math.floor(Date.now() / 1000);
const random = () => oauth.generateRandomState();

async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function cookies(request) {
  const secure = request.url.startsWith("https:");
  const prefix = secure ? "__Host-jaunty-" : "jaunty-local-";
  const parts = (request.headers.get("Cookie") || "")
    .split(";")
    .map((x) => x.trim());
  return {
    get(name) {
      const key = prefix + name + "=";
      return parts.find((x) => x.startsWith(key))?.slice(key.length);
    },
    set(name, value = "", seconds = 0) {
      return (
        prefix +
        name +
        "=" +
        value +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
        seconds +
        (secure ? "; Secure" : "")
      );
    },
  };
}

// D1 batches run transactionally. Two simultaneous first logins must end
// up with the same user ID. Neither name nor email participates in lookup.
async function signIn(db, provider, { subject, name, email }, oldToken) {
  const id = crypto.randomUUID();
  const token = random();
  const args = [provider, subject];
  const lookup =
    "SELECT user_id FROM identities WHERE provider = ? AND subject = ?";
  const statements = [
    db
      .prepare(
        "INSERT INTO users (id, name, email) SELECT ?, ?, ? WHERE NOT EXISTS (" +
          lookup +
          ")",
      )
      .bind(id, name, email, ...args),
    db
      .prepare(
        "INSERT INTO identities(provider,subject,user_id) VALUES (?,?,?) ON CONFLICT(provider,subject) DO NOTHING",
      )
      .bind(...args, id),
    db
      .prepare(
        "UPDATE users SET name = ?, email = ? WHERE id = (" + lookup + ")",
      )
      .bind(name, email, ...args),
    db.prepare("DELETE FROM sessions WHERE expires <= ?").bind(now()),
    db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await digest(oldToken || "")),
    db
      .prepare(
        "INSERT INTO sessions(token_hash,expires,user_id) SELECT ?, ?, user_id FROM identities WHERE provider = ? AND subject = ?",
      )
      .bind(await digest(token), now() + lifetime, ...args),
  ];
  await db.batch(statements);
  return token;
}

async function session(db, token) {
  if (!token) return null;
  return db
    .prepare(
      `SELECT users.id, users.name, NULLIF(users.email, '') AS email, identities.provider
    FROM sessions JOIN users ON sessions.user_id = users.id
    JOIN identities ON users.id = identities.user_id
    WHERE token_hash = ? AND expires > ?`,
    )
    .bind(await digest(token), now())
    .first();
}

export async function account(request, env, handlers, fixture) {
  const { headers, json, error, publish, body, accountLog } = handlers;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const db = env.DB;
  const cookie = cookies(request);
  const token = cookie.get("session");
  const providers = fixture ? [fixture] : configured(env, url.origin);
  const redirect = (location, ...values) => {
    const response = new Response(null, {
      status: 303,
      headers: { ...headers, Location: location },
    });
    for (const value of values) response.headers.append("Set-Cookie", value);
    return response;
  };
  const route = /^\/auth\/([a-z]+)\/(start|callback)$/.exec(path);
  if (route) {
    if (method !== "GET") return error(405);
    const provider = providers.find((p) => p.id === route[1]);
    if (!provider) return error(404);
    if (route[2] === "start") {
      if (request.headers.get("Sec-Fetch-Site") === "cross-site")
        return error(403);
      if (fixture) {
        const profile = fixture.profile(url);
        if (!profile) return error(400);
        const fresh = await signIn(db, provider.id, profile, token);
        return redirect("/", cookie.set("session", fresh, lifetime));
      }
      const browser = random();
      const attempt = {
        state: random(),
        nonce: oauth.generateRandomNonce(),
        verifier: oauth.generateRandomCodeVerifier(),
      };
      await db.batch([
        db.prepare("DELETE FROM login_attempts WHERE expires <= ?").bind(now()),
        db
          .prepare(
            "INSERT INTO login_attempts(browser_hash,provider,state,verifier,nonce,expires) VALUES (?,?,?,?,?,?)",
          )
          .bind(
            await digest(browser),
            provider.id,
            attempt.state,
            attempt.verifier,
            attempt.nonce,
            now() + loginWindow,
          ),
      ]);
      return redirect(
        await authorization(provider, attempt),
        cookie.set("login", browser, loginWindow),
      );
    }
    const browser = cookie.get("login");
    const failure = () => redirect("/?auth=failed", cookie.set("login"));
    if (!browser || fixture) return failure();
    const attempt = await db
      .prepare(
        `DELETE FROM login_attempts
      WHERE browser_hash = ? AND provider = ? AND expires > ?
      RETURNING state,verifier,nonce`,
      )
      .bind(await digest(browser), provider.id, now())
      .first();
    if (!attempt) return failure();
    try {
      const profile = await identify(provider, url, attempt);
      const fresh = await signIn(db, provider.id, profile, token);
      return redirect(
        "/",
        cookie.set("session", fresh, lifetime),
        cookie.set("login"),
      );
    } catch {
      // Never reflect provider messages, credentials or authorization codes.
      return failure();
    }
  }

  const user = providers.length ? await session(db, token) : null;
  if (path === "/api/session") {
    if (method !== "GET") return error(405);
    return json({
      user,
      providers: providers.map(({ id, name }) => ({ id, name })),
    });
  }
  if (!user) return error(401);
  // A second tab can switch the browser cookie under a pending edit.
  if (request.headers.get("X-Jaunty-User") !== user.id) return error(403);
  if (
    method !== "GET" &&
    (request.headers.get("Origin") !== url.origin ||
      request.headers.get("Content-Type") !== "application/json")
  )
    return error(403);
  if (path === "/api/log") {
    if (!["GET", "PUT"].includes(method)) return error(405);
    return accountLog(request, db, user.id, { body, json });
  }
  if (path === "/api/account/share") {
    if (!["GET", "PUT", "DELETE"].includes(method)) return error(405);
    // The public page and calendar are readable by the service. Even a
    // stale tab cannot publish before choosing standard account storage.
    const allowed = await db
      .prepare(
        "SELECT 1 AS allowed FROM account_logs WHERE user_id = ? AND mode = 'standard'",
      )
      .bind(user.id)
      .first();
    if (!allowed) return error(403);
    return publish(request, db, "account:" + user.id);
  }
  if (path === "/api/account" && method === "DELETE") {
    await db.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  } else if (path === "/auth/signout-all" && method === "POST") {
    await db
      .prepare("DELETE FROM sessions WHERE user_id = ?")
      .bind(user.id)
      .run();
  } else if (path === "/auth/signout" && method === "POST") {
    await db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await digest(token))
      .run();
  } else return error(405);
  const response = new Response(null, { status: 204, headers });
  response.headers.append("Set-Cookie", cookie.set("session"));
  response.headers.append("Set-Cookie", cookie.set("login"));
  return response;
}
