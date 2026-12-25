import test from "node:test";
import assert from "node:assert/strict";
import {
  flightRecords,
  importRecords,
  manual,
  recap,
  decide,
} from "../src/history.js";
import { bulkView, confirmFlights, eligibleFlights } from "../src/bulk.js";

const today = "2026-06-10";
const base = {
  from: "LHR",
  to: "LIS",
  date: "2025-06-12",
  time: "13:45",
  number: "JT207",
  trip: "Lisbon",
};
const other = {
  ...base,
  date: "2025-06-15",
  from: "LIS",
  to: "LHR",
  number: "JT210",
};
const entries = (...rows) =>
  importRecords([], flightRecords("travel.csv", rows));

test("only complete past bookings without unresolved conflicts are offered", () => {
  const history = entries(
    base,
    other,
    { ...base, date: today },
    { ...base, date: "2027-02-03" },
    { ...other, date: "2025-05-05", number: "" },
    { ...other, date: "2025-05-06", time: "" },
    { ...other, date: "2025-05-07", status: "canceled" },
  );
  assert.deepEqual(eligibleFlights(history, today), [history[1], history[0]]);
  assert.deepEqual(eligibleFlights([...history, manual(base)], today), [
    history[1],
  ]);
  assert.deepEqual(
    eligibleFlights([...history, manual({ ...base, date: "" })], today),
    [history[1]],
  );
});

test("missed, canceled, corrected and manually entered alternatives still block a group", () => {
  const missed = { ...base, number: "JT101", time: "08:10" };
  for (const status of ["pending", "excluded", "flown"]) {
    const history = entries(missed, base);
    history[0].status = status;
    assert.deepEqual(eligibleFlights(history, today), []);
    history[0].flight = { ...other };
    const also = [...history, ...entries(other)];
    assert.deepEqual(eligibleFlights(also, today), []);
  }
  assert.deepEqual(
    eligibleFlights(entries({ ...missed, status: "cancelled" }, base), today),
    [],
  );
  assert.deepEqual(
    eligibleFlights(entries({ ...missed, date: "" }, base), today),
    [],
  );
});

test("keep unchecked bookings pending and decisions intact across reimports", () => {
  const history = importRecords(
    entries(base, other),
    flightRecords("copy.csv", [base]),
  );
  assert.equal(eligibleFlights(history, today).length, 2);
  const next = confirmFlights(history, [history[0].id], today);
  assert.equal(recap(next).flown.length, 1);
  assert.equal(history[0].status, "pending");
  assert.equal(next[1].status, "pending");
  assert.equal(next[0].sources.length, 2);
  assert.equal(next[0].flight.trip, "Lisbon");
  assert.deepEqual(
    importRecords(next, flightRecords("travel.csv", [base, other])),
    next,
  );
  assert.deepEqual(eligibleFlights(next, today), [next[1]]);
});

test("reject the entire selection when an intervening choice makes any row ineligible", () => {
  const history = entries(base, other);
  const ids = history.map((e) => e.id);
  const changed = decide(history, [ids[0]], [], "");
  assert.throws(() => confirmFlights(changed, ids, today), /changed/);
  assert.throws(
    () => confirmFlights(history, [...ids, "unknown"], today),
    /changed/,
  );
  assert.throws(() => confirmFlights(history, [], today), /Select/);
  assert.equal(changed[1].status, "pending");
});

test("a large review starts unselected with escaped source details and a disabled confirmation", () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({
    ...base,
    date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    trip: "<Weekend>",
  }));
  const history = importRecords([], flightRecords("<log>.csv", rows));
  const html = bulkView(history, today);
  assert.equal(html.match(/name="flown"/g).length, 200);
  assert.doesNotMatch(html, /<Weekend>|<log>|<input[^>]* checked/);
  assert.match(html, /&lt;log&gt;.csv/);
  assert.match(html, /&lt;Weekend&gt;/);
  assert.match(html, /disabled>Confirm 0 flights/);
  assert.equal(
    recap(
      confirmFlights(
        history,
        history.map((e) => e.id),
        today,
      ),
    ).flown.length,
    200,
  );
});
