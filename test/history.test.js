import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  csv,
  decide,
  flight,
  flightRecords,
  importRecords,
  manual,
  parseFile,
  recap,
  reviewGroups,
} from "../src/history.js";

const records = ["original", "replacement", "copy"].flatMap((name) =>
  parseFile(
    name + ".csv",
    readFileSync(
      new URL("../examples/" + name + ".csv", import.meta.url),
      "utf8",
    ),
  ),
);
const pending = importRecords([], records);
const ids = pending.map((e) => e.id);
const confirmed = decide(pending, ids, [ids[1]], "Lisbon weekend");

test("three records make two choices with every source and no inferred boarding", () => {
  assert.equal(reviewGroups(pending).length, 1);
  assert.equal(pending.length, 2);
  assert.deepEqual(
    pending[1].sources.map((s) => s.name),
    ["replacement.csv", "copy.csv"],
  );
  assert.equal(recap(pending).flown.length, 0);
});

test("one decision survives serialization, replay in reverse order and correction", () => {
  const replay = (history) =>
    importRecords(JSON.parse(JSON.stringify(history)), [...records].reverse());
  assert.deepEqual(replay(confirmed), confirmed);
  const { flown, codes, trips } = recap(confirmed);
  assert.deepEqual([...codes], ["LHR", "LIS"]);
  assert.deepEqual(trips.get("Lisbon weekend"), flown);
  assert.deepEqual(
    flown.map((e) => e.flight.number),
    ["JT207"],
  );
  const edited = structuredClone(confirmed);
  edited[1].flight = flight({
    ...edited[1].flight,
    date: "2025-06-13",
    trip: "Holiday",
  });
  assert.deepEqual(replay(edited), edited);
  const changed = decide(edited, ids, [ids[0]], "Holiday");
  assert.deepEqual(replay(changed), changed);
  assert.equal(recap(changed).flown[0].flight.number, "JT101");
});

test("both departures or neither can count and a return reuses both airports", () => {
  assert.equal(recap(decide(pending, ids, ids, "")).flown.length, 2);
  assert.equal(recap(decide(confirmed, ids, [], "")).flown.length, 0);
  const { codes, flown } = recap([
    ...confirmed,
    manual({ from: "lis", to: "lhr" }),
  ]);
  assert.equal(codes.size, 2);
  assert.equal(flown.length, 2);
  assert.equal(
    recap([...flown, manual({ from: "LHR", to: "SFO" })]).codes.size,
    3,
  );
});

test("unknown times, missing numbers and canceled records do not silently merge or count", () => {
  const rows = parseFile(
    "travel.csv",
    "from,to,status\nLHR,LIS,\nLHR,LIS,\nLHR,LIS,cancelled",
  );
  const history = importRecords([], rows);
  assert.deepEqual(
    history.map((e) => e.status),
    ["pending", "pending", "excluded"],
  );
  assert.deepEqual(importRecords(history, rows), history);
  assert.equal(recap(history).flown.length, 0);
});

test("CSV accepts quoted fields and reports errors before applying any rows", () => {
  assert.equal(
    parseFile("flight.csv", 'From,To,trip\nlhr,lis,"Lisbon, Portugal"')[0]
      .original.trip,
    "Lisbon, Portugal",
  );
  for (const text of [
    "",
    "date\n2025",
    "from,to\nx,x",
    "from,to\nLHR,LHR",
    "from,to\nLHR,LIS\nLIS",
    "from,to,date\nLHR,LIS,2025-02-29",
    "from,to,time\nLHR,LIS,24:00",
  ]) {
    assert.throws(() => parseFile("invalid.csv", text), /invalid.csv/);
  }
});

test("export contains only confirmed flights and protects spreadsheet cells", () => {
  const output = csv(confirmed);
  assert.match(output, /JT207/);
  assert.doesNotMatch(output, /JT101|\.csv/);
  assert.match(
    csv([manual({ from: "LHR", to: "LIS", trip: "=1+1" })]),
    /'=1\+1/,
  );
});

test("distinct incomplete trips in same-named files survive replay", () => {
  const rows = ["Work", "Vacation"].flatMap((trip) =>
    parseFile("trips.csv", "from,to,trip\nLHR,LIS," + trip),
  );
  const history = importRecords([], rows);
  assert.deepEqual(
    history.map((e) => e.flight.trip),
    ["Work", "Vacation"],
  );
  assert.deepEqual(importRecords(history, rows), history);
});

test("canceled records stay excluded even if selected", () => {
  const history = importRecords(
    [],
    parseFile("cancel.csv", "from,to,status\nLHR,LIS,canceled"),
  );
  const ids = [history[0].id];
  assert.deepEqual(decide(history, ids, ids, "Test"), history);
});

test("retain conflicting source trip labels without double counting a departure", () => {
  const records = ["Holiday", "Work"].flatMap((t) =>
    parseFile(
      "flight.csv",
      "from,to,date,time,number,trip\nBER,PKX,2025-12-02,12:30,JT100," + t,
    ),
  );
  const history = importRecords([], records);
  assert.equal(history.length, 1);
  assert.deepEqual(
    history[0].sources.map((s) => s.trip),
    ["Holiday", "Work"],
  );
  assert.deepEqual(importRecords(history, records), history);
});

test("spreadsheet-safe export can be imported at the trip length limit", () => {
  const trip = "+" + "a".repeat(79);
  const output = csv([manual({ from: "LHR", to: "LIS", trip })]);
  assert.match(output, /'\+/);
  assert.equal(parseFile("flights.csv", output)[0].original.trip, trip);
});

test("rows from another source keep their own record numbers and match CSV keys", () => {
  const rows = [
    {
      record: 7,
      from: "lhr",
      to: "lis",
      date: "2025-06-12",
      time: "13:45",
      number: "jt 207",
      trip: "=Lisbon",
    },
    { record: 9, from: "LIS", to: "LHR", status: "Cancelled" },
  ];
  const made = flightRecords("trips.json", rows);
  assert.deepEqual(made[0].source, {
    name: "trips.json",
    record: 7,
    trip: "=Lisbon",
  });
  assert.equal(made[1].canceled, true);
  assert.equal(
    made[0].key,
    parseFile(
      "x.csv",
      "from,to,date,time,number\nLHR,LIS,2025-06-12,13:45,JT207\n",
    )[0].key,
  );
  assert.throws(
    () => flightRecords("trips.json", [{ record: 4, from: "LHR", to: "ZZZ" }]),
    /trips\.json, record 4 — Unknown airport/,
  );
});

test("a CSV column named record cannot replace the row's own number", () => {
  const made = parseFile(
    "x.csv",
    "from,to,record\nLHR,LIS,<img src=x onerror=alert(1)>\nLIS,LHR,99\n",
  );
  assert.deepEqual(
    made.map((r) => r.source.record),
    [1, 2],
  );
  assert.throws(
    () => flightRecords("x.json", [{ record: "<b>", from: "LHR", to: "LIS" }]),
    /whole number/,
  );
});

test("an undecided booking takes its trip name from the first source that has one", () => {
  const row = {
    from: "LHR",
    to: "LIS",
    date: "2025-06-12",
    time: "13:45",
    number: "JT207",
  };
  const bare = flightRecords("a.csv", [row]);
  const named = flightRecords("b.json", [{ ...row, trip: "Lisbon weekend" }]);
  const other = flightRecords("c.json", [{ ...row, trip: "Work" }]);
  let history = importRecords([], [...bare, ...named, ...other]);
  assert.equal(history.length, 1);
  assert.equal(history[0].flight.trip, "Lisbon weekend");
  assert.equal(history[0].original.trip, "");
  // A decision or a correction is never overwritten by a later file.
  const flown = importRecords([], bare).map((e) => ({ ...e, status: "flown" }));
  assert.equal(importRecords(flown, named)[0].flight.trip, "");
  const renamed = importRecords([], bare).map((e) => ({
    ...e,
    flight: { ...e.flight, trip: "Mine" },
  }));
  assert.equal(importRecords(renamed, named)[0].flight.trip, "Mine");
});
