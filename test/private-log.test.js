import assert from "node:assert/strict";
import test from "node:test";
import { manualPlan } from "../src/plans.js";
import { decide, importRecords, parseFile } from "../src/history.js";
import { newKey, openLog, sealLog, save, load } from "../src/sync.js";

const alex = crypto.randomUUID();
const rows = importRecords(
  [],
  parseFile("old-booking.csv", "from,to,date,number\nLHR,LIS,2025-06-12,JT207"),
);
const ids = [rows[0].id];
const log = {
  history: decide(rows, ids, ids, "Lisbon weekend"),
  plans: [
    manualPlan({
      kind: "stay",
      title: "Hotel",
      reference: "TEST-42",
      notes: "Private notes",
      start: "2025-06-12",
    }),
  ],
};

test("private logs preserve decisions and sources across devices without sending the recovery key", async () => {
  const key = newKey();
  const first = await sealLog(key, alex, log);
  const second = await sealLog(key, alex, log);
  assert.deepEqual(Object.keys(first).sort(), ["ciphertext", "writeToken"]);
  assert.match(first.writeToken, /^[a-f0-9]{64}$/);
  assert.equal(first.writeToken, second.writeToken);
  assert.notEqual(first.writeToken, key);
  assert.notEqual(first.ciphertext, second.ciphertext);
  assert.deepEqual(
    await openLog(" " + key.toUpperCase() + " ", alex, second.ciphertext),
    log,
  );
  assert.doesNotMatch(
    JSON.stringify(first),
    /old-booking|Lisbon weekend|Private notes|TEST-42/,
  );
});

test("a private log needs the right key and account and rejects damaged or malformed data", async () => {
  const key = newKey();
  const sam = crypto.randomUUID();
  const { ciphertext, writeToken } = await sealLog(key, alex, log);
  assert.notEqual((await sealLog(key, sam, log)).writeToken, writeToken);
  for (const [secret, owner, data] of [
    [newKey(), alex, ciphertext],
    [key, sam, ciphertext],
    [key, alex, ciphertext.slice(4)],
    [key, alex, "invalid!"],
  ])
    await assert.rejects(openLog(secret, owner, data), /unlock/);
  await assert.rejects(sealLog(key, "", log), /account/);
  await assert.rejects(
    sealLog("short", alex, log),
    /64-character recovery key/,
  );
  await assert.rejects(
    openLog("short", alex, ciphertext),
    /64-character recovery key/,
  );
  await assert.rejects(load("short"), /64-character access key/);
  await assert.rejects(
    sealLog(key, alex, { history: [...rows, ...rows], plans: [] }),
    /Flight 2/,
  );
  const large = structuredClone(log);
  large.history[0].sources[0].name = "a".repeat(1400000);
  await assert.rejects(sealLog(key, alex, large), /1.4 MB/);
});

test("guest backups and private accounts keep their credentials and copies separate", async (t) => {
  const key = newKey();
  let backup, auth;
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/backup");
    if (options.method === "PUT") {
      backup = JSON.parse(options.body);
      auth = options.headers.Authorization;
    }
    return Response.json({ ...backup, version: 7 });
  });
  assert.equal(await save(key, log), 7);
  assert.deepEqual(await load(key), { ...log, version: 7 });
  const { writeToken, ciphertext } = await sealLog(key, alex, log);
  assert.notEqual("Bearer " + writeToken, auth);
  await assert.rejects(openLog(key, alex, backup.ciphertext), /unlock/);
  backup.ciphertext = ciphertext;
  await assert.rejects(load(key), /verify this backup/);
});
