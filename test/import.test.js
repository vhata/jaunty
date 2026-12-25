import { parseImport } from "../src/import/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importRecords, parseFile } from "../src/history.js";

const fixture = (name) =>
  readFileSync(new URL("../examples/" + name, import.meta.url), "utf8");
const sample = fixture("flighty.csv");

test("Flighty rows retain scheduled departures and cancellations", () => {
  const { records } = parseImport("flighty.csv", sample);
  assert.equal(records[0].original.time, "13:45");
  assert.equal(records[0].original.number, "JT207");
  assert.equal(records[1].canceled, true);
  assert.doesNotMatch(JSON.stringify(records), /Private|TEST42/);
});

test("CSV imports agree across providers and repeat without changing a decision", () => {
  const csv = fixture("replacement.csv");
  const native = parseImport("replacement.csv", csv);
  assert.deepEqual(native.records, parseFile("replacement.csv", csv));
  const result = parseImport("renamed.csv", "\ufeff" + sample);
  assert.equal(result.format, "Flighty CSV");
  assert.deepEqual(result.warnings, []);
  const rows = [...native.records, ...result.records];
  const history = importRecords([], rows);
  assert.deepEqual(
    history.map((e) => e.status),
    ["pending", "excluded"],
  );
  assert.equal(history[0].sources.length, 2);
  history[0].status = "flown";
  assert.deepEqual(importRecords(history, rows.reverse()), history);
});

test("diversions flag the booked route and missing scheduled details stay incomplete", () => {
  const csv = sample
    .replace("false,,2025-06-12T13:45", "false,OPO,")
    .replace("JT,207", "JT,");
  const { records, warnings } = parseImport("sample.csv", csv);
  assert.match(warnings[0], /diverted/);
  assert.equal(records[0].original.to, "LIS");
  assert.equal(records[0].original.time, "");
  assert.equal(records[0].original.number, "");
  assert.equal(records[0].original.date, "2025-06-12");
});

test("invalid CSV rejects the batch with the source filename", () => {
  for (const csv of [
    sample.replace("true", "maybe"),
    sample.replace("13:45", "25:00"),
    sample.replace("13:45", ""),
    sample.replace("Canceled", "other"),
    sample.replace("Canceled", "Date"),
    sample.replace("LIS", "XYZQ"),
    sample + "\na,b,c",
    "from,to\nLHR,LIS\nLIS",
  ])
    assert.throws(() => parseImport("broken.csv", csv), /broken.csv/);
});

test("native CSV still ignores extra airline and flight columns", () => {
  const text = "from,to,number,airline,flight\nLHR,LIS,JT207,JT,207";
  assert.deepEqual(
    parseImport("flight.csv", text).records,
    parseFile("flight.csv", text),
  );
});
