import { escape } from "./format.js";

// A provider supplies a list of reports. Only a complete scheduled
// departure identifies a flight. A report never changes the booking.
export function statusFor(entry, updates) {
  if (!entry || entry.canceled || entry.status === "excluded") return;
  const match = ["from", "to", "date", "time", "number"];
  let latest;
  for (const report of updates) {
    if (
      !match.every(
        (field) => entry.flight[field] && entry.flight[field] === report[field],
      )
    )
      continue;
    if (!Number.isFinite(Date.parse(report.reportedAt))) continue;
    if (
      !latest ||
      Date.parse(report.reportedAt) > Date.parse(latest.reportedAt)
    )
      latest = report;
  }
  return latest;
}

// This return flight exists only in the Lisbon exercise. Source times
// include an offset, while the departure board uses Lisbon wall time.
const flight = {
  from: "LIS",
  to: "LHR",
  number: "JT210",
  date: "2025-06-15",
  time: "09:00",
};
const updates = [
  ["07:15", "A12", "09:00", false],
  ["07:40", "A12", "09:35", false],
  ["08:05", "B04", "09:35", false],
  ["08:25", "", "", true],
].map(([at, gate, estimate, canceled]) => ({
  ...flight,
  reportedAt: flight.date + "T" + at + ":00+01:00",
  gate,
  estimate,
  canceled,
}));

export function alertText(current, previous) {
  if (current.canceled)
    return "Flight canceled. Check with the airline for a replacement.";
  const changes = [];
  if (previous?.gate && current.gate && current.gate !== previous.gate)
    changes.push(
      "Gate changed from " + previous.gate + " to " + current.gate + ".",
    );
  if (current.estimate !== (previous?.estimate || current.time))
    changes.push("Departure moved to " + current.estimate + ".");
  return changes.join(" ") || "Scheduled departure at " + current.time + ".";
}

function board(step) {
  const current = statusFor({ flight }, updates.slice(0, step + 1));
  const { reportedAt, estimate, gate, canceled } = current;
  return `<div class="departure-board">
    <div><span>Departure</span><b>${canceled ? "Canceled" : escape(estimate)}</b></div>
    <div><span>Gate</span><b>${escape(gate || "—")}</b></div>
    <div><span>Updated</span><b>${escape(reportedAt.slice(11, 16))}</b></div>
  </div>
  <p>${escape(alertText(current, updates[step - 1]))}</p>`;
}

export function statusCard() {
  return `<section class="status-card" aria-label="Sample flight updates">
    <div><span class="status-label">Fictional updates · 15 Jun 2025</span>
    <h2>JT210 · LIS → LHR</h2><p>Return flight · Lisbon time</p></div>
    <div role="status" aria-atomic="true">${board(0)}</div>
    <button data-action="next-status" data-step="0">Next update</button>
  </section>`;
}

export function advanceStatus(button) {
  const step = (Number(button.dataset.step) + 1) % updates.length;
  button.dataset.step = String(step);
  button.closest(".status-card").querySelector('[role="status"]').innerHTML =
    board(step);
  button.textContent =
    step === updates.length - 1 ? "Replay updates" : "Next update";
}
