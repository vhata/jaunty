import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importPlans } from "../src/plans.js";
import { parseImport } from "../src/import/index.js";

const sample = readFileSync(
  new URL("../examples/tripit-export.json", import.meta.url),
  "utf8",
);
const read = (data) => parseImport("trips.json", JSON.stringify(data));

test("mixed TripIt exports preserve evidence, source numbering and removed plans", () => {
  const { records, plans, warnings } = parseImport("trips.json", sample);
  assert.deepEqual(warnings, []);
  assert.deepEqual(records[0].original, {
    from: "LHR",
    to: "LIS",
    number: "JT207",
    date: "2025-06-12",
    time: "13:45",
    trip: "Lisbon weekend",
  });
  assert.equal(records[0].source.record, 2);
  assert.deepEqual(
    plans.map((p) => p.original.kind),
    ["stay", "rail"],
  );
  assert.equal(plans[0].original.endTime, "10:30");
  assert.equal(plans[0].original.reference, "FICT42");
  assert.equal(plans[1].original.place, "Lisbon → Porto");
  assert.equal(plans[1].source.record, 3);
  const saved = importPlans([], plans);
  saved[0].status = "removed";
  assert.deepEqual(importPlans(saved, plans), saved);
});

test("TripWaffle CSV and JSON use the same departure keys", () => {
  const csv =
    "trip_name,tripit_trip_id,not_traveling,type,title,start,location_start,location_end\nLisbon weekend,1,false,air,JT207,2025-06-12 13:45,LHR,LIS";
  const file = parseImport("tripit-trips.csv", csv);
  assert.equal(
    file.records[0].key,
    parseImport("trips.json", sample).records[0].key,
  );
  assert.throws(
    () => parseImport("tripit-trips.csv", csv + ",extra"),
    /columns/,
  );
});

test("warn about omitted bookings, separate repeated activities and exclude other travelers", () => {
  const data = JSON.parse(sample);
  const activity = {
    type: "event",
    title: "Gallery tour",
    start: "2025-06-13",
  };
  data.trips.unshift({ not_traveling: true, events: [activity] });
  data.trips[1].events.push(activity, activity);
  data._skipped.push({});
  const result = read(data);
  assert.equal(result.warnings.length, 2);
  assert.equal(result.records[0].source.record, 3);
  assert.equal(importPlans([], result.plans).length, 4);
});

test("reject malformed files and invalid mixed trips before returning any rows", () => {
  for (const text of [
    "",
    "null",
    "{}",
    '{"trips":[{}]}',
    sample.replace("London (LHR)", "London"),
    sample.replace("2025-06-13", "2025-02-29"),
  ]) {
    assert.throws(() => parseImport("bad.json", text), /bad.json/);
  }
});

test("traveler flags handle whitespace, capitalization and unknown values conservatively", () => {
  const text =
    "trip_name,not_traveling,type,title,start,location_start,location_end\nLisbon, TRUE ,air,JT207,2025-06-12,LHR,LIS\nLondon, false ,air,JT210,2025-06-15,LIS,LHR";
  const result = parseImport("file.csv", text);
  assert.equal(result.records.length, 1);
  assert.match(result.warnings[0], /someone else/);
  assert.throws(
    () => parseImport("file.csv", text.replace("TRUE", "unsure")),
    /not_traveling/,
  );
});
