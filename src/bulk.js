import { decide } from "./history.js";
import { count, dateLabel, escape } from "./format.js";

const route = (f) => f.from + "/" + f.to;
const day = (f) => route(f) + "/" + f.date;

// Index both the imported and current details before filtering. A missed,
// canceled or manually corrected sibling still makes this a decision to
// take separately. An undated entry could be any day on that route.
export function eligibleFlights(history, today) {
  const days = new Map();
  const undated = new Set();
  for (const entry of history) {
    for (const f of [entry.original, entry.flight]) {
      if (!f.date) undated.add(route(f));
      const key = day(f);
      if (!days.has(key)) days.set(key, entry);
      else if (days.get(key) !== entry) days.set(key, null);
    }
  }
  return history
    .filter((entry) => {
      const f = entry.flight;
      const before = entry.original;
      return (
        entry.status === "pending" &&
        !entry.canceled &&
        entry.sources.length &&
        f.date &&
        f.date < today &&
        f.number &&
        f.time &&
        day(before) === day(f) &&
        before.time === f.time &&
        before.number === f.number &&
        !undated.has(route(f)) &&
        days.get(day(f)) === entry
      );
    })
    .sort((a, b) =>
      (b.flight.date + b.flight.time).localeCompare(
        a.flight.date + a.flight.time,
      ),
    );
}

export function confirmFlights(history, ids, today) {
  if (!ids.length) throw Error("Select the flights you took.");
  const allowed = new Set(
    eligibleFlights(history, today).map((entry) => entry.id),
  );
  if (ids.some((id) => !allowed.has(id)))
    throw Error("Your bookings changed. Reopen the list before confirming.");
  // Only the checked rows participate. Passing the entire list to decide
  // would silently exclude every unchecked booking.
  return decide(history, ids, ids, "");
}

export function bulkView(history, today) {
  const rows = eligibleFlights(history, today);
  return `<p>Mark only flights you took. Unchecked flights stay open for review. Check conflicting and incomplete bookings separately.</p>
    <label class="option bulk-all"><input type="checkbox" data-select-all>Select all ${count(rows.length, "flight")}</label>
    <div class="bulk-list" role="group" aria-label="Past bookings">
      ${rows
        .map(
          ({ id, flight: f, sources }) => `<label class="option">
        <input type="checkbox" name="flown" value="${escape(id)}">
        <span><b>${escape(f.from)} → ${escape(f.to)} · ${escape(f.number)}</b>
        <small>${dateLabel(f.date)} · ${escape(f.time)}${f.trip ? " · " + escape(f.trip) : ""}</small>
        <small>${sources.map((s) => escape(s.name) + " · record " + escape(s.record)).join("<br>")}</small></span>
      </label>`,
        )
        .join("")}
    </div>
    <button class="primary bulk-confirm" type="submit" disabled>Confirm 0 flights</button>`;
}

export function bindBulk(form) {
  const all = form.querySelector("[data-select-all]");
  const fields = [...form.querySelectorAll('input[name="flown"]')];
  const submit = form.querySelector(".bulk-confirm");
  form.addEventListener("change", (event) => {
    if (event.target === all)
      for (const box of fields) box.checked = all.checked;
    const n = fields.filter((box) => box.checked).length;
    all.indeterminate = n > 0 && n < fields.length;
    all.checked = n === fields.length;
    submit.disabled = n === 0;
    submit.textContent = "Confirm " + count(n, "flight");
  });
}
