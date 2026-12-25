import test from "node:test";
import assert from "node:assert/strict";
import { manual, importRecords, parseFile } from "../src/history.js";
import { rangeLabel } from "../src/format.js";
import { importPlans, itinerary, manualPlan, plan } from "../src/plans.js";

const stay = {
  kind: "Stay",
  title: " Casa do Miradouro ",
  place: "Alfama, Lisbon",
  start: "2025-06-12",
  startTime: "15:00",
  end: "2025-06-15",
  endTime: "11:00",
  reference: "JNT-4471",
  trip: "Lisbon weekend",
};

test("a plan is normalised and rejects details that cannot be placed", () => {
  const p = plan(stay);
  assert.equal(p.kind, "stay");
  assert.equal(p.title, "Casa do Miradouro");
  assert.equal(p.notes, "");
  assert.throws(() => plan({ ...stay, kind: "flight" }), /Choose a stay/);
  assert.throws(() => plan({ ...stay, title: " " }), /name/);
  assert.throws(() => plan({ ...stay, start: "" }), /start date/);
  assert.throws(() => plan({ ...stay, start: "2025-02-30" }), /start date/);
  assert.throws(() => plan({ ...stay, end: "2025-06-11" }), /before it starts/);
  assert.throws(
    () => plan({ ...stay, end: "2025-06-12", endTime: "09:00" }),
    /before it starts/,
  );
  assert.throws(() => plan({ ...stay, endTime: "25:00" }), /24-hour/);
  assert.throws(() => plan({ ...stay, title: "x".repeat(121) }), /120/);
  assert.throws(() => plan({ ...stay, kind: "constructor" }), /Choose a stay/);
  // A same-day end time needs no end date.
  assert.equal(
    plan({ ...stay, end: "", startTime: "19:00", endTime: "21:30" }).end,
    "2025-06-12",
  );
  assert.throws(
    () => plan({ ...stay, end: "", startTime: "19:00", endTime: "09:00" }),
    /before it starts/,
  );
});

test("reimporting a plan adds a source and respects removal and edits", () => {
  const record = (name) => ({
    key: "k1",
    original: stay,
    canceled: false,
    source: { name, record: 1, trip: stay.trip },
  });
  let plans = importPlans([], [record("a.ics"), record("a.ics")]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].sources.length, 1);
  plans[0].status = "removed";
  plans[0].plan = { ...plans[0].plan, title: "Edited" };
  plans = importPlans(plans, [record("b.ics")]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].status, "removed");
  assert.equal(plans[0].plan.title, "Edited");
  assert.equal(plans[0].original.title, "Casa do Miradouro");
  assert.equal(plans[0].sources.length, 2);
  const canceled = importPlans([], [{ ...record("c.ics"), canceled: true }]);
  assert.equal(itinerary([], canceled, "2025-01-01").length, 0);
  assert.throws(() =>
    importPlans([], [{ ...record("d"), original: { ...stay, kind: "x" } }]),
  );
});

test("a trip reads as one timeline of flights and plans", () => {
  const history = [
    manual({
      from: "LIS",
      to: "LHR",
      date: "2025-06-15",
      time: "16:20",
      trip: "Lisbon weekend",
    }),
    manual({
      from: "LHR",
      to: "LIS",
      date: "2025-06-12",
      time: "13:45",
      trip: "Lisbon weekend",
    }),
    manual({ from: "LHR", to: "CDG", date: "2024-04-02", trip: "Paris" }),
    manual({ from: "LHR", to: "JFK", date: "2025-09-01", trip: "New York" }),
    manual({ from: "LHR", to: "CPT" }),
  ];
  const plans = [
    manualPlan(stay),
    manualPlan({
      kind: "activity",
      title: "Fado night",
      start: "2025-06-13",
      startTime: "20:00",
      trip: "Lisbon weekend",
    }),
    manualPlan({ kind: "other", title: "Renew passport", start: "2025-07-01" }),
  ];
  const trips = itinerary(history, plans, "2025-06-13");
  assert.deepEqual(
    trips.map((t) => [t.name, t.when]),
    [
      ["Lisbon weekend", "now"],
      ["New York", "upcoming"],
      ["Paris", "past"],
      ["", "upcoming"],
    ],
  );
  const lisbon = trips[0];
  assert.equal(lisbon.start, "2025-06-12");
  assert.equal(lisbon.end, "2025-06-15");
  assert.equal(lisbon.flights, 2);
  assert.equal(lisbon.plans, 2);
  assert.deepEqual(
    lisbon.days.map((d) => [
      d.date,
      d.items.map((i) =>
        i.flight ? i.flight.to : i.plan.title + ":" + i.moment,
      ),
    ]),
    [
      ["2025-06-12", ["LIS", "Casa do Miradouro:start"]],
      ["2025-06-13", ["Fado night:start"]],
      ["2025-06-15", ["Casa do Miradouro:end", "LHR"]],
    ],
  );
  // The undated flight sorts after the dated plan in the loose group.
  assert.deepEqual(
    trips[3].days.map((d) => d.date),
    ["2025-07-01", ""],
  );
});

test("an undecided booking shows only while it is still ahead", () => {
  const records = parseFile(
    "next.csv",
    "from,to,date,time,number,trip\nLHR,LIS,2025-06-12,13:45,JT207,Lisbon weekend\n",
  );
  const pending = importRecords([], records);
  const ahead = itinerary(pending, [], "2025-06-12");
  assert.equal(ahead[0].days[0].items[0].booked, true);
  assert.equal(itinerary(pending, [], "2025-06-13").length, 0);
  pending[0].status = "excluded";
  assert.equal(itinerary(pending, [], "2025-06-01").length, 0);
});

test("a trip's dates read once when they share a month", () => {
  assert.equal(rangeLabel("2025-06-12", "2025-06-15"), "12 to 15 Jun 2025");
  assert.equal(
    rangeLabel("2024-12-31", "2025-01-01"),
    "31 Dec 2024 to 1 Jan 2025",
  );
  assert.equal(rangeLabel("2025-06-12", "2025-06-12"), "12 Jun 2025");
  assert.equal(rangeLabel("", ""), "");
});
