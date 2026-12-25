import { groupBy } from "./history.js";

// Everything on a trip that is not a flight. Plans need no boarding
// decision, so they join the itinerary as soon as they are saved.
export const kinds = {
  stay: "Stay",
  car: "Car",
  rail: "Rail",
  activity: "Activity",
  other: "Other",
};

const limits = { title: 120, place: 160, reference: 40, trip: 80, notes: 2000 };
const validDate = (date) =>
  /^\d{4}-\d\d-\d\d$/.test(date) &&
  !isNaN(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;
const validTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

export function plan(input) {
  const text = (name) => String(input[name] ?? "").trim();
  const kind = text("kind").toLowerCase();
  const details = { kind };
  for (const name of [
    "title",
    "place",
    "start",
    "startTime",
    "end",
    "endTime",
    "reference",
    "trip",
    "notes",
  ])
    details[name] = text(name);
  const { title, start, startTime, end, endTime } = details;
  if (!Object.hasOwn(kinds, kind))
    throw Error("Choose a stay, car, rail, activity or other plan.");
  if (!title) throw Error("Give the plan a name.");
  for (const [name, max] of Object.entries(limits))
    if (details[name].length > max)
      throw Error(`Use up to ${max} characters for the ${name}.`);
  if (!validDate(start)) throw Error("Use a valid start date in YYYY-MM-DD.");
  if (end && !validDate(end))
    throw Error("Use a valid end date in YYYY-MM-DD.");
  for (const time of [startTime, endTime])
    if (time && !validTime(time))
      throw Error("Use a 24-hour time in HH:MM format.");
  if (endTime && !end) details.end = start;
  if (
    details.end &&
    (details.end < start ||
      (details.end === start && startTime && endTime && endTime < startTime))
  )
    throw Error("A plan cannot end before it starts.");
  return details;
}

export function manualPlan(input) {
  const details = plan(input);
  return {
    id: crypto.randomUUID(),
    original: details,
    plan: details,
    status: "kept",
    sources: [],
  };
}

// Mirrors importRecords. A reimport adds a source and never restores a
// plan the traveler removed or overwrites one they corrected.
export function importPlans(plans, records) {
  const next = structuredClone(plans);
  const byKey = new Map(next.map((entry) => [entry.key, entry]));
  for (const { key, original, canceled, source } of records) {
    let entry = byKey.get(key);
    if (!entry) {
      const details = plan(original);
      entry = {
        id: crypto.randomUUID(),
        key,
        original: details,
        plan: details,
        sources: [],
        status: canceled ? "removed" : "kept",
        canceled: Boolean(canceled),
      };
      next.push(entry);
      byKey.set(key, entry);
    }
    if (
      !entry.sources.some(
        (s) =>
          s.name === source.name &&
          s.record === source.record &&
          s.trip === source.trip,
      )
    )
      entry.sources.push(source);
  }
  return next;
}

// One list of dated moments for each trip. Flown flights always appear.
// A booking still awaiting a decision appears from its departure day
// onward so an upcoming trip is complete, and never counts in the recap.
export function itinerary(history, plans, today) {
  const items = [];
  for (const entry of history) {
    const f = entry.flight;
    const booked = entry.status === "pending" && f.date >= today;
    if (entry.status !== "flown" && !booked) continue;
    items.push({
      type: "flight",
      id: entry.id,
      trip: f.trip,
      date: f.date,
      time: f.time,
      booked,
      flight: f,
    });
  }
  for (const entry of plans) {
    if (entry.status !== "kept") continue;
    const p = entry.plan;
    const item = { type: "plan", id: entry.id, trip: p.trip, plan: p };
    items.push({ ...item, date: p.start, time: p.startTime, moment: "start" });
    if (p.end && p.end !== p.start)
      items.push({ ...item, date: p.end, time: p.endTime, moment: "end" });
  }
  const order = (item) =>
    (item.date || "9999") +
    (item.time || (item.moment === "end" ? "00" : "24"));
  const trips = [...groupBy(items, (item) => item.trip)].map(([name, list]) => {
    list.sort((a, b) => order(a).localeCompare(order(b)));
    const dates = list.map((item) => item.date).filter(Boolean);
    const start = dates[0] || "";
    const end = dates.at(-1) || "";
    return {
      name,
      start,
      end,
      when: !start
        ? "undated"
        : end < today
          ? "past"
          : start > today
            ? "upcoming"
            : "now",
      flights: list.filter((item) => item.type === "flight").length,
      plans: new Set(list.filter((i) => i.type === "plan").map((i) => i.id))
        .size,
      days: [...groupBy(list, (item) => item.date)].map(([date, items]) => ({
        date,
        items,
      })),
    };
  });
  // Current and upcoming trips first, soonest at the top. Then the past,
  // most recent first. Loose items without a trip name go last.
  const rank = { now: 0, upcoming: 1, past: 2, undated: 3 };
  return trips.sort(
    (a, b) =>
      !a.name - !b.name ||
      rank[a.when] - rank[b.when] ||
      (a.when === "past"
        ? b.start.localeCompare(a.start)
        : a.start.localeCompare(b.start)),
  );
}
