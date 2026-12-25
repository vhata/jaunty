import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseImport } from "../src/import/index.js";

const sample = readFileSync(
  new URL("../examples/confirmation.eml", import.meta.url),
  "utf8",
);
const read = (text) => parseImport("message.eml", text);

test("prefer structured reservations over duplicate plain text without keeping private fields", () => {
  const result = read(sample.replaceAll("\n", "\r\n"));
  assert.equal(result.records.length, 1);
  assert.deepEqual(result.records[0].original, {
    from: "LHR",
    to: "LIS",
    date: "2025-06-12",
    time: "13:45",
    number: "JT207",
    trip: "",
  });
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE|example.invalid|Lisbon weekend/,
  );
  assert.equal(
    read(sample.replace("ReservationConfirmed", "ReservationCancelled"))
      .records[0].canceled,
    true,
  );
  assert.equal(
    read(sample.replace("13:45:00+01:00", "12:45:00Z")).records[0].original
      .time,
    "13:45",
  );
});

test("pasted confirmations take one explicit flight per line with review warnings", () => {
  const { records, warnings } = parseImport(
    "confirmation.txt",
    "Fwd: Your booking\n> Flight JT 207 LHR → LIS 2025-06-12 13:45\nCanceled: JT210 LIS-LHR 2025-06-15 09:00",
  );
  assert.equal(records.length, 2);
  assert.equal(records[1].source.record, 2);
  assert.equal(records[1].canceled, true);
  assert.equal(records[0].original.number, "JT207");
  assert.match(warnings[0], /Check/);
});

test("read encoded text bodies but ignore attachments and incomplete confirmations", () => {
  const line = "JT207 LHR to LIS 2025-06-12 13:45";
  for (const [encoding, text] of [
    ["base64", btoa(line)],
    ["quoted-printable", line.replace("LIS", "L=49=\nS")],
  ]) {
    const body = "Content-Transfer-Encoding: " + encoding + "\n\n" + text;
    assert.equal(read(body).records.length, 1);
    assert.throws(
      () => read("Content-Disposition: attachment\n" + body),
      /flight lines/,
    );
  }
  assert.throws(() => read("Your booking from London to Lisbon"), /JT207/);
  assert.throws(
    () => read(sample.replace("departureTime", "missing")),
    /message.eml/,
  );
});
