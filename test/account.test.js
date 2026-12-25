import test from "node:test";
import assert from "node:assert/strict";
import { combine } from "../src/account.js";

const source = (name, record = 1) => ({ name, record, trip: "" });
const booking = (id, key, status, sources) => ({
  id,
  key,
  status,
  sources,
  original: { from: "LHR", to: "LIS" },
  flight: { from: "LHR", to: "LIS" },
});
const byHand = (id) => ({
  id,
  status: "flown",
  sources: [],
  original: { from: "SFO", to: "HNL" },
  flight: { from: "SFO", to: "HNL" },
});

test("an account keeps its decisions and gains only what the browser adds", () => {
  const account = {
    history: [
      booking("a1", "k1", "flown", [source("flighty.csv")]),
      byHand("a2"),
    ],
    plans: [],
  };
  const local = {
    history: [
      // The same booking, undecided here and seen in a second file.
      booking("b1", "k1", "pending", [
        source("flighty.csv"),
        source("tripit.ics"),
      ]),
      booking("b2", "k2", "excluded", [source("tripit.ics", 2)]),
      byHand("b3"),
      // Already copied once: the same entry by id.
      byHand("a2"),
    ],
    plans: [{ id: "p1", status: "kept", sources: [], plan: { title: "Stay" } }],
  };
  const before = structuredClone({ account, local });
  const next = combine(account, local);

  assert.deepEqual(
    next.history.map((e) => [e.id, e.status, e.sources.length]),
    [
      ["a1", "flown", 2],
      ["a2", "flown", 0],
      ["b2", "excluded", 1],
      ["b3", "flown", 0],
    ],
  );
  assert.deepEqual(
    next.plans.map((e) => e.id),
    ["p1"],
  );
  // Neither input changes, and adding the same log twice adds nothing.
  assert.deepEqual({ account, local }, before);
  assert.deepEqual(combine(next, local), next);
});

test("an empty account receives the browser's log unchanged", () => {
  const local = {
    history: [booking("b1", "k1", "pending", [source("a.csv")]), byHand("b2")],
    plans: [],
  };
  assert.deepEqual(combine({ history: [], plans: [] }, local), local);
});
