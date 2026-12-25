import { snapshot } from "../src/sync.js";

const standardLimit = 1400000;
const privateLimit = 1900000;

// A separate write credential keeps a signed-in but locked device from
// replacing the encrypted copy. Only its digest reaches the database.
async function writeHash(token) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

// The router verifies the session and expected user before dispatch.
// Only the authenticated user's ID selects the row.
export async function accountLog(request, db, userId, { body, json }) {
  const error = (status) => json({ status }, status);
  if (request.method === "GET") {
    const row = await db
      .prepare("SELECT revision, mode, log FROM account_logs WHERE user_id = ?")
      .bind(userId)
      .first();
    return json(
      row
        ? { revision: row.revision, mode: row.mode, ...JSON.parse(row.log) }
        : { revision: 0, mode: null, history: [], plans: [] },
    );
  }
  if (request.method !== "PUT") return error(405);

  const token = request.headers.get("X-Jaunty-Write");
  const input = await body(
    request,
    token === null ? standardLimit : privateLimit,
  );
  const revision = input?.revision;
  if (!Number.isSafeInteger(revision) || revision < 0) return error(400);

  const { mode } = input;
  let hash = null,
    log;
  if (mode === "private") {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return error(403);
    // Only the browser can validate the contents. Accept exactly one
    // base64 envelope, with no sidecar fields for travel data or keys.
    const { ciphertext } = input;
    if (
      Object.keys(input).length !== 3 ||
      typeof ciphertext !== "string" ||
      ciphertext.length < 40 ||
      ciphertext.length % 4 ||
      !/^[a-zA-Z0-9+/]+={0,2}$/.test(ciphertext)
    )
      return error(400);
    hash = await writeHash(token);
    log = JSON.stringify({ ciphertext });
  } else if (mode === "standard") {
    if (token !== null || "ciphertext" in input) return error(400);
    try {
      log = JSON.stringify(snapshot(input));
    } catch {
      return error(400);
    }
    // Normalization fills in omitted fields. Bound the stored copy too.
    if (new TextEncoder().encode(log).length > standardLimit) return error(413);
  } else return error(400);

  // The first device chooses the mode once. Subsequent saves check the
  // mode, credential and revision together in one conditional write.
  const write =
    revision === 0
      ? db
          .prepare(
            "INSERT INTO account_logs (user_id, revision, mode, write_hash, log) VALUES (?, 1, ?, ?, ?) ON CONFLICT(user_id) DO NOTHING RETURNING revision",
          )
          .bind(userId, mode, hash, log)
      : db
          .prepare(
            "UPDATE account_logs SET revision = revision + 1, log = ? WHERE user_id = ? AND revision = ? AND mode = ? AND write_hash IS ? RETURNING revision",
          )
          .bind(log, userId, revision, mode, hash);
  const saved = await write.first();
  if (saved) return json(saved);
  const current = await db
    .prepare(
      "SELECT revision, mode = ? AND write_hash IS ? AS allowed FROM account_logs WHERE user_id = ?",
    )
    .bind(mode, hash, userId)
    .first();
  if (current && !current.allowed) return error(403);
  return json({ revision: current?.revision ?? 0 }, 409);
}
