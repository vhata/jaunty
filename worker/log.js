import { snapshot } from "../src/sync.js";

// The router verifies the session and expected user before dispatch.
// Only the authenticated user's ID selects the row.
export async function accountLog(request, db, userId, { body, json }) {
  if (request.method === "GET") {
    const row = await db
      .prepare("SELECT revision, log FROM account_logs WHERE user_id = ?")
      .bind(userId)
      .first();
    return json(
      row
        ? { revision: row.revision, ...JSON.parse(row.log) }
        : { revision: 0, history: [], plans: [] },
    );
  }
  if (request.method !== "PUT") return json({ status: 405 }, 405);

  const limit = 1400000;
  const input = await body(request, limit);
  const revision = input?.revision;
  if (!Number.isSafeInteger(revision) || revision < 0)
    return json({ status: 400 }, 400);
  let log;
  try {
    log = JSON.stringify(snapshot(input));
  } catch {
    return json({ status: 400 }, 400);
  }
  // Normalization fills in omitted fields. Bound the stored copy too.
  if (new TextEncoder().encode(log).length > limit)
    return json({ status: 413 }, 413);

  // Revision zero creates a log once. An update can only replace the
  // revision that this device saw, even if two saves arrive together.
  const write =
    revision === 0
      ? db
          .prepare(
            "INSERT INTO account_logs (user_id, revision, log) VALUES (?, 1, ?) ON CONFLICT(user_id) DO NOTHING RETURNING revision",
          )
          .bind(userId, log)
      : db
          .prepare(
            "UPDATE account_logs SET revision = revision + 1, log = ? WHERE user_id = ? AND revision = ? RETURNING revision",
          )
          .bind(log, userId, revision);
  const saved = await write.first();
  if (saved) return json(saved);
  const current = await db
    .prepare("SELECT revision FROM account_logs WHERE user_id = ?")
    .bind(userId)
    .first();
  return json({ revision: current?.revision ?? 0 }, 409);
}
