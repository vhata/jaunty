import { accountLog } from "./log.js";
import { account } from "./auth.js";
import { publicItems, calendar, page } from "./itinerary.js";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
const error = (status) => json({ status }, status);

async function body(request, limit) {
  if (
    !request.body ||
    request.headers.get("Content-Type") !== "application/json"
  )
    throw error(400);
  if (Number(request.headers.get("Content-Length")) > limit) throw error(413);
  const decoder = new TextDecoder();
  let value = "";
  for await (const chunk of request.body) {
    limit -= chunk.length;
    if (limit < 0) throw error(413);
    value += decoder.decode(chunk, { stream: true });
  }
  try {
    return JSON.parse(value + decoder.decode());
  } catch {
    throw error(400);
  }
}

async function backup(request, db, owner) {
  if (request.method === "GET") {
    const row = await db
      .prepare("SELECT version, ciphertext FROM backups WHERE owner = ?")
      .bind(owner)
      .first();
    return row ? json(row) : error(404);
  }
  const input = await body(request, 1900000);
  if (!Number.isSafeInteger(input?.version) || input.version < 0)
    return error(400);
  const { version, ciphertext } = input;
  if (request.method === "DELETE") {
    const result = await db
      .prepare("DELETE FROM backups WHERE owner = ? AND version = ?")
      .bind(owner, version)
      .run();
    return result.meta.changes ? json({}) : error(409);
  }
  if (
    typeof ciphertext !== "string" ||
    ciphertext.length < 40 ||
    !/^[A-Za-z0-9+/]+=*$/.test(ciphertext)
  )
    return error(400);
  // Compare and swap in a single statement. A fresh version after deletion
  // prevents a stale browser from overwriting a newly created backup.
  const random = crypto.getRandomValues(new Uint32Array(2));
  const next = 1 + random[0] * 65536 + (random[1] & 65535);
  const statement =
    version === 0
      ? db
          .prepare(
            "INSERT INTO backups (owner,version,ciphertext) VALUES (?,?,?) ON CONFLICT DO NOTHING",
          )
          .bind(owner, next, ciphertext)
      : db
          .prepare(
            "UPDATE backups SET version = ?, ciphertext = ? WHERE owner = ? AND version = ?",
          )
          .bind(next, ciphertext, owner, version);
  const result = await statement.run();
  return result.meta.changes ? json({ version: next }) : error(409);
}

async function publish(request, db, owner) {
  if (request.method === "GET") {
    const link = await db
      .prepare("SELECT token FROM itineraries WHERE owner = ?")
      .bind(owner)
      .first();
    return json(link || { token: null });
  }
  const input = await body(request, 250000);
  const current = input?.current;
  if (current !== null && typeof current !== "string") return error(400);
  if (request.method === "DELETE") {
    const result = await db
      .prepare("DELETE FROM itineraries WHERE owner = ? AND token = ?")
      .bind(owner, current)
      .run();
    return result.meta.changes ? json({}) : error(409);
  }
  const items = publicItems(input.items);
  if (!items) return error(400);
  // A new device may know the owner's key without knowing who already
  // has the link. Only replace a link the traveler has seen.
  const updated = new Date().toISOString();
  const text = JSON.stringify(items);
  const statement =
    current === null
      ? db
          .prepare(
            "INSERT INTO itineraries (owner,token,items,updated) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING token",
          )
          .bind(owner, crypto.randomUUID(), text, updated)
      : db
          .prepare(
            "UPDATE itineraries SET items = ?, updated = ?, revision = revision + 1 WHERE owner = ? AND token = ? RETURNING token",
          )
          .bind(text, updated, owner, current);
  const row = await statement.first();
  return row ? json(row) : error(409);
}

async function visit(db, token, feed) {
  const row = await db
    .prepare("SELECT items, updated, revision FROM itineraries WHERE token = ?")
    .bind(token)
    .first();
  if (!row) return error(404);
  const items = JSON.parse(row.items);
  return new Response(
    feed ? calendar(items, row.updated, row.revision) : page(items),
    {
      headers: {
        ...headers,
        "Content-Type": feed
          ? "text/calendar; charset=utf-8"
          : "text/html; charset=utf-8",
      },
    },
  );
}

async function route(request, env, fixture) {
  const url = new URL(request.url);
  const shared = /^\/trip\/([a-f0-9-]{36})(\.ics)?$/.exec(url.pathname);
  if (shared && request.method === "GET")
    return visit(env.DB, shared[1], shared[2]);
  if (
    url.pathname.startsWith("/auth/") ||
    ["/api/session", "/api/account", "/api/account/share", "/api/log"].includes(
      url.pathname,
    )
  ) {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return error(403);
    const { success } = await env.LIMIT.limit({
      key: request.headers.get("CF-Connecting-IP") || "local",
    });
    if (!success) return error(429);
    return account(
      request,
      env,
      { headers, json, error, publish, body, accountLog },
      fixture,
    );
  }
  if (!["/api/backup", "/api/share"].includes(url.pathname)) return error(404);
  if (!["GET", "PUT", "DELETE"].includes(request.method)) return error(405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return error(403);
  const auth = request.headers.get("Authorization");
  if (!/^Bearer [a-f0-9]{64}$/.test(auth)) return error(401);
  const { success } = await env.LIMIT.limit({
    key: request.headers.get("CF-Connecting-IP") || "local",
  });
  if (!success) return error(429);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(auth),
  );
  const owner = Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return url.pathname === "/api/backup"
    ? backup(request, env.DB, owner)
    : publish(request, env.DB, owner);
}

export function createWorker(fixture) {
  return {
    async fetch(request, env) {
      try {
        return await route(request, env, fixture);
      } catch (cause) {
        // No tokens, payloads or database errors in client responses or logs.
        return cause instanceof Response ? cause : error(503);
      }
    },
  };
}
export default createWorker();
