import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseImport } from "../src/import/index.js";
import { airports } from "../src/history.js";

const sample = readFileSync(
  new URL("../examples/lisbon.ics", import.meta.url),
  "utf8",
);
const read = (text) => parseImport("weekend.ics", text);
const one = (start, summary = "JT207 LHR to LIS", extra = "") =>
  read(
    [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "SUMMARY:" + summary,
      "DTSTART:" + start,
      extra,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n"),
  );

test("TripIt summaries use folded lines and ignore private descriptions and alarms", () => {
  const file = read(
    sample.replace(
      "LHR to LIS",
      "LHR to \r\n LIS\r\nDESCRIPTION:Private\r\nBEGIN:VALARM\r\nSUMMARY:Alarm\r\nEND:VALARM",
    ),
  );
  assert.deepEqual(file.warnings, []);
  assert.equal(file.records[0].original.time, "13:45");
  assert.equal(file.plans[0].original.place, "Lisbon, Portugal");
  assert.equal(file.plans[0].original.endTime, "10:30");
  assert.doesNotMatch(JSON.stringify(file), /Private|Alarm/);
});

test("departure day rolls back in Los Angeles and London switches to summer time", () => {
  const departure = (...args) => one(...args).records[0].original;
  const f = departure("20250101T015000Z", "JT207 LAX to LHR");
  assert.equal(f.date, "2024-12-31");
  assert.equal(f.time, "17:50");
  assert.equal(departure("20250330T005900Z").time, "00:59");
  assert.equal(departure("20250330T010000Z").time, "02:00");
  assert.equal(departure("20250330T010000").time, "01:00");
});

test("no guessing when UTC dates are invalid or a departure zone is unavailable", () => {
  assert.throws(() => one("20250230T010000Z"), /Invalid UTC/);
  const airport = airports.get("LHR");
  const zone = airport.timeZone;
  try {
    airport.timeZone = "";
    assert.throws(() => one("20250101T120000Z"), /No time zone/);
  } finally {
    airport.timeZone = zone;
  }
});

test("cancellations stay excluded and unsupported events are reported", () => {
  assert.equal(
    one("20250612T134500", "JT207 LHR to LIS", "STATUS:CANCELLED").records[0]
      .canceled,
    true,
  );
  const mixed = read(
    sample.replace("Hotel Juniper House", "Unrelated private event"),
  );
  assert.equal(mixed.plans.length, 0);
  assert.match(mixed.warnings[0], /Skipped event 2/);
  assert.throws(() => read(sample.replace("END:VEVENT", "")), /weekend.ics/);
  assert.throws(
    () => one("20250612T134500", "JT207 LHR to LIS", "RRULE:FREQ=DAILY"),
    /Recurring/,
  );
});

test("skip explicit calendar zones that disagree with the departure airport", () => {
  const local = sample.replace(
    "DTSTART:20250612T124500Z",
    "DTSTART;TZID=Europe/London:20250612T134500",
  );
  assert.equal(read(local).records[0].original.time, "13:45");
  const result = read(local.replace("Europe/London", "America/Los_Angeles"));
  assert.equal(result.records.length, 0);
  assert.match(result.warnings[0], /time zone/);
});
