import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { decide, importRecords, parseFile } from "../src/history.js";
import { manualPlan } from "../src/plans.js";
import { accountLog } from "../worker/log.js";

function fixture(t, existing, shared = false) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE itineraries (owner TEXT PRIMARY KEY);
    CREATE TABLE users (id TEXT PRIMARY KEY);
    INSERT INTO users VALUES ('alex'), ('sam');
  `);
  sql.exec(
    readFileSync(
      new URL("../worker/migrations/0003_logs.sql", import.meta.url),
      "utf8",
    ),
  );
  if (shared)
    sql.exec(
      "INSERT INTO itineraries VALUES ('account:alex'), ('account:sam'), ('guest')",
    );
  if (existing)
    sql
      .prepare(
        "INSERT INTO account_logs (user_id,revision,log) VALUES ('alex',7,?)",
      )
      .run(JSON.stringify(existing));
  sql.exec(
    readFileSync(
      new URL("../worker/migrations/0004_log_modes.sql", import.meta.url),
      "utf8",
    ),
  );
  // Use real SQLite for constraints and conditional writes behind D1's API.
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      return {
        bind: (...args) => ({ first: () => statement.get(...args) ?? null }),
      };
    },
  };
  async function request(user, data, status = 200, token) {
    const req = new Request("https://example.invalid/api/log", {
      method: data === undefined ? "GET" : "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-Jaunty-Write": token } : {}),
      },
      body: JSON.stringify(data),
    });
    const response = await accountLog(req, db, user, {
      body: async (r) => r.json(),
      json: (data, status = 200) => Response.json(data, { status }),
    });
    assert.equal(response.status, status);
    return response.json();
  }
  return { sql, request };
}

const empty = { mode: null, revision: 0, history: [], plans: [] };
const imported = importRecords(
  [],
  parseFile(
    "original.csv",
    "from,to,date,number,trip\nLHR,LIS,2025-06-12,JT207,Lisbon",
  ),
);
const ids = [imported[0].id];
const trip = {
  mode: "standard",
  history: decide(imported, ids, ids, "Lisbon weekend"),
  plans: [
    manualPlan({
      kind: "stay",
      title: "Casa",
      start: "2025-06-12",
      reference: "private",
    }),
  ],
};

test("each account keeps only its own reviewed log and deletion cascades", async (t) => {
  const { sql, request } = fixture(t);
  assert.deepEqual(await request("alex"), empty);
  const saved = await request("alex", { ...trip, revision: 0, userId: "sam" });
  assert.ok(Number.isSafeInteger(saved.revision) && saved.revision > 0);
  assert.deepEqual(await request("sam"), empty);
  const other = { mode: "standard", history: [], plans: [] };
  const second = await request("sam", { ...other, revision: 0 });
  assert.deepEqual(await request("alex"), { ...trip, ...saved });
  sql.exec("DELETE FROM users WHERE id='alex'");
  assert.deepEqual(await request("alex"), empty);
  assert.deepEqual(await request("sam"), { ...other, ...second });
});

test("a stale save or repeated first save returns only the latest revision", async (t) => {
  const { request } = fixture(t);
  assert.deepEqual(await request("alex", { ...trip, revision: 1 }, 409), {
    revision: 0,
  });
  const first = await request("alex", { ...trip, revision: 0 });
  const edited = { ...trip, plans: [] };
  const next = await request("alex", { ...edited, ...first });
  assert.notEqual(next.revision, first.revision);
  for (const revision of [0, first.revision])
    assert.deepEqual(await request("alex", { ...trip, revision }, 409), next);
  assert.deepEqual(await request("alex"), { ...edited, ...next });
});

test("invalid revisions, duplicate records and malformed evidence leave the last save intact", async (t) => {
  const { request } = fixture(t);
  const saved = await request("alex", { ...trip, revision: 0 });
  const invalid = structuredClone(trip);
  invalid.history[0].sources[0].record = 0;
  for (const patch of [
    { revision: -1 },
    { revision: 0.5 },
    { revision: "1" },
    { revision: 2 ** 53 },
    { plans: null },
    { history: [...trip.history, ...trip.history] },
    invalid,
  ]) {
    await request("alex", { ...trip, ...saved, ...patch }, 400);
  }
  assert.deepEqual(await request("alex"), { ...trip, ...saved });
});

const token = "a".repeat(64);
const sealed = {
  mode: "private",
  revision: 0,
  ciphertext: btoa("fictional data".repeat(5)),
};

test("migration retains existing logs as standard and a new account must choose its mode", async (t) => {
  const { request } = fixture(t, { history: trip.history, plans: trip.plans });
  assert.deepEqual(await request("alex"), { ...trip, revision: 7 });
  await request("alex", { ...sealed, revision: 7 }, 403, token);
  await request("sam", { ...empty, mode: undefined }, 400);
  await request("sam", { ...empty, mode: "unknown" }, 400);
  assert.deepEqual(await request("sam"), empty);
  assert.deepEqual(await request("alex", { ...trip, revision: 7 }), {
    revision: 8,
  });
});

test("a private log needs the same write credential even with a current session and revision", async (t) => {
  const { request, sql } = fixture(t);
  await request("alex", sealed, 403);
  const first = await request("alex", sealed, 200, token);
  const original = { ...sealed, ...first };
  const row = sql.prepare("SELECT * FROM account_logs").get();
  assert.match(row.write_hash, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(row).includes(token));
  assert.deepEqual(JSON.parse(row.log), { ciphertext: sealed.ciphertext });
  const next = {
    ...original,
    ciphertext: btoa("another fictional value".repeat(3)),
  };
  for (const wrong of [undefined, "invalid", "b".repeat(64)])
    await request("alex", next, 403, wrong);
  await request("alex", { ...trip, ...first }, 403);
  assert.throws(
    () =>
      sql.prepare("UPDATE account_logs SET log = ?").run(JSON.stringify(trip)),
    /CHECK/,
  );
  assert.deepEqual(await request("alex"), original);
  const updated = await request("alex", next, 200, token);
  assert.deepEqual(await request("alex", original, 409, token), updated);
  assert.deepEqual(await request("alex"), { ...next, ...updated });
});

test("private writes reject additional fields and malformed envelopes before creating a log", async (t) => {
  const { request } = fixture(t);
  for (const patch of [
    { history: [] },
    { plans: [] },
    { key: token },
    { ciphertext: "abc" },
    { ciphertext: "!".repeat(60) },
    { ciphertext: null },
  ]) {
    await request("alex", { ...sealed, ...patch }, 400, token);
  }
  assert.deepEqual(await request("alex"), empty);
});

test("an older account link remains revocable even if its owner never saved a log", async (t) => {
  const { sql, request } = fixture(
    t,
    { history: trip.history, plans: trip.plans },
    true,
  );
  assert.deepEqual(await request("alex"), { ...trip, revision: 7 });
  assert.deepEqual(await request("sam"), {
    ...empty,
    mode: "standard",
    revision: 1,
  });
  assert.equal(
    sql.prepare("SELECT count(*) AS n FROM account_logs").get().n,
    2,
  );
  assert.equal(sql.prepare("SELECT count(*) AS n FROM itineraries").get().n, 3);
  await request("sam", sealed, 403, token);
});

test("a rolled back Worker cannot publish an account share without a standard log", async (t) => {
  const { sql, request } = fixture(t);
  const share = sql.prepare("INSERT INTO itineraries VALUES (?)");
  assert.throws(() => share.run("account:alex"), /standard/);
  await request("alex", sealed, 200, token);
  assert.throws(() => share.run("account:alex"), /standard/);
  await request("sam", { ...trip, revision: 0 });
  share.run("account:sam");
  share.run("guest");
});
