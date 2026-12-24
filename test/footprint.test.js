import test from "node:test";
import assert from "node:assert/strict";
import {
  airports,
  decide,
  flight,
  importRecords,
  manual,
  parseFile,
} from "../src/history.js";
import { emissions, footprint, measure } from "../src/footprint.js";

test("each airport supplies country or territory and continent codes", () => {
  for (const [code, airport] of airports) {
    assert.match(airport.country, /^[A-Z]{2}$/, code);
    assert.match(airport.continent, /^(AF|AN|AS|EU|NA|OC|SA)$/, code);
  }
});

test("use unrounded passenger miles to choose a CO₂ factor at each boundary", () => {
  for (const [miles, band, factor] of [
    [299.99, "Short", 0.207],
    [300, "Medium", 0.129],
    [300.01, "Medium", 0.129],
    [2299.99, "Medium", 0.129],
    [2300, "Long", 0.163],
    [2300.01, "Long", 0.163],
  ]) {
    assert.deepEqual(emissions(miles), { kg: miles * factor, band });
  }
});

test("great-circle distance and one passenger's emissions for three routes", () => {
  for (const [to, km, kg, band] of [
    ["CDG", 348, 44.8, "Short"],
    ["LIS", 1565, 125.4, "Medium"],
    ["JFK", 5541, 561.2, "Long"],
  ]) {
    const leg = measure({ from: "LHR", to });
    assert.ok(Math.abs(leg.km - km) < 2, to);
    assert.ok(Math.abs(leg.kg - kg) < 0.3, to);
    assert.equal(leg.band, band);
  }
});

test("count connections, repeated routes and movements, measuring each leg separately", () => {
  const history = [
    manual({ from: "CDG", to: "LHR", date: "2025-02-01", trip: "Winter" }),
    manual({ from: "LHR", to: "JFK", date: "2025-02-01", trip: "Winter" }),
    manual({ from: "JFK", to: "LHR", date: "2025-02-05", trip: "Winter" }),
  ];
  const stats = footprint(history);
  assert.deepEqual(stats.countries, new Set(["FR", "GB", "US"]));
  assert.deepEqual(stats.continents, new Set(["EU", "NA"]));
  assert.deepEqual(stats.codes, new Set(["CDG", "LHR", "JFK"]));
  assert.deepEqual(stats.trips.get("Winter"), stats.flown);
  assert.deepEqual(stats.hubs, [
    { code: "LHR", count: 3 },
    { code: "JFK", count: 2 },
    { code: "CDG", count: 1 },
  ]);
  assert.deepEqual(stats.routes, [
    { from: "JFK", to: "LHR", count: 2 },
    { from: "CDG", to: "LHR", count: 1 },
  ]);
  assert.deepEqual(
    stats.legs.map((leg) => leg.entry),
    stats.flown,
  );
  assert.equal(stats.legs[0].entry, history[2]);
  const short = measure(history[0].flight);
  const long = measure(history[1].flight);
  assert.ok(Math.abs(stats.km - (short.km + 2 * long.km)) < 1e-8);
  assert.ok(Math.abs(stats.kg - (short.kg + 2 * long.kg)) < 1e-8);
});

test("only confirmed, corrected legs contribute after replaying bookings", () => {
  const records = parseFile(
    "trips.csv",
    [
      "from,to,date,time,number,status",
      "LHR,LIS,2025-06-12,08:10,JT101,",
      "LHR,LIS,2025-06-12,13:45,JT207,",
      "LHR,LIS,2025-06-12,13:45,JT207,",
      "LHR,CDG,2025-06-13,07:00,JT304,canceled",
    ].join("\n"),
  );
  const pending = importRecords([], records);
  assert.deepEqual(footprint(pending), footprint([]));
  const ids = pending.map((entry) => entry.id);
  const chosen = decide(pending, ids, [ids[1]], "Summer");
  chosen[1].flight = flight({ ...chosen[1].flight, to: "JFK" });
  const stats = footprint(importRecords(chosen, [...records].reverse()));
  assert.deepEqual(stats, footprint(chosen));
  assert.deepEqual(stats.countries, new Set(["GB", "US"]));
  assert.deepEqual(stats.legs, [
    { entry: chosen[1], ...measure(chosen[1].flight) },
  ]);
  assert.equal(stats.km, stats.legs[0].km);
  assert.equal(stats.kg, stats.legs[0].kg);
  assert.deepEqual(footprint(decide(chosen, ids, [], "")), footprint([]));
});

test("unknown and coincident airports preserve counts without inventing measurements", () => {
  const known = manual({ from: "LHR", to: "LIS" });
  const legacy = [
    ["ZZZ", "JFK"],
    ["LIS", "ZZZ"],
    ["LHR", "LHR"],
  ].map(([from, to]) => ({
    status: "flown",
    flight: { ...known.flight, from, to },
  }));
  const stats = footprint([known, ...legacy]);
  assert.equal(stats.flown.length, 4);
  assert.equal(stats.codes.size, 4);
  assert.equal(stats.missing, 3);
  assert.deepEqual(stats.countries, new Set(["GB", "PT", "US"]));
  assert.deepEqual(stats.continents, new Set(["EU", "NA"]));
  assert.equal(stats.km, measure(known.flight).km);
  assert.equal(stats.kg, measure(known.flight).kg);
  assert.deepEqual(
    stats.legs.slice(1),
    legacy.map((entry) => ({ entry, km: null, kg: null, band: null })),
  );
});
