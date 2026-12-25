import test from "node:test";
import assert from "node:assert/strict";
import { manual, recap } from "../src/history.js";
import { statusFor, alertText, statusCard } from "../src/status.js";

const flight = {
  from: "LIS",
  to: "LHR",
  date: "2025-06-15",
  time: "09:00",
  number: "JT210",
};
const report = {
  ...flight,
  reportedAt: "2025-06-15T07:40:00+01:00",
  estimate: "09:35",
  gate: "A12",
};

test("only a complete matching booking receives an update", () => {
  const entry = manual(flight);
  assert.equal(statusFor(entry, []), undefined);
  for (const field of Object.keys(flight)) {
    assert.equal(
      statusFor(entry, [{ ...report, [field]: "different" }]),
      undefined,
    );
    assert.equal(
      statusFor({ flight: { ...flight, [field]: "" } }, [
        { ...report, [field]: "" },
      ]),
      undefined,
    );
  }
  assert.equal(
    statusFor({ ...entry, status: "excluded" }, [report]),
    undefined,
  );
  assert.equal(statusFor({ ...entry, canceled: true }, [report]), undefined);
});

test("timestamps beat delivery order and status never changes the recap", () => {
  const entry = manual(flight);
  const before = structuredClone(entry);
  const changed = {
    ...report,
    reportedAt: "2025-06-15T07:05:00Z",
    gate: "B04",
  };
  const canceled = {
    ...changed,
    reportedAt: "2025-06-15T08:25:00+01:00",
    canceled: true,
  };
  assert.equal(statusFor(entry, [changed, report]), changed);
  assert.equal(
    statusFor(entry, [
      report,
      canceled,
      changed,
      { ...report, reportedAt: "unknown" },
    ]),
    canceled,
  );
  assert.match(alertText(report), /09:35/);
  assert.match(alertText(changed, report), /A12 to B04/);
  assert.match(alertText(canceled, changed), /Flight canceled/);
  assert.deepEqual(entry, before);
  assert.deepEqual(recap([entry]).flown, [before]);
});

test("the status exercise identifies the fictional return trip", () => {
  const html = statusCard();
  for (const text of [
    "Fictional updates",
    "LIS → LHR",
    "Lisbon time",
    "Next update",
    "09:00",
    "A12",
  ])
    assert.ok(html.includes(text));
});
