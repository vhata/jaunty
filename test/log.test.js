import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { decide, importRecords, parseFile } from "../src/history.js";
import { manualPlan } from "../src/plans.js";
import { accountLog } from "../worker/log.js";

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id TEXT PRIMARY KEY);
    INSERT INTO users VALUES ('alex'), ('sam');
  `);
  sql.exec(
    readFileSync(
      new URL("../worker/migrations/0003_logs.sql", import.meta.url),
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
  async function request(user, data, status = 200) {
    const req = new Request("https://example.invalid/api/log", {
      method: data === undefined ? "GET" : "PUT",
      headers: { "Content-Type": "application/json" },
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

const empty = { revision: 0, history: [], plans: [] };
const imported = importRecords(
  [],
  parseFile(
    "original.csv",
    "from,to,date,number,trip\nLHR,LIS,2025-06-12,JT207,Lisbon",
  ),
);
const ids = [imported[0].id];
const trip = {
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
  const other = { history: [], plans: [] };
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
