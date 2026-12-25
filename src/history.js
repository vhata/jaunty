import Papa from "papaparse";
const { default: data } = await import("./airports.generated.js");
export const airports = new Map(
  data.map(([code, name, lon, lat, country, continent, timeZone]) => [
    code,
    { name, point: [lon, lat], country, continent, timeZone },
  ]),
);

export function flight(input) {
  const from = input.from.trim().toUpperCase();
  const to = input.to.trim().toUpperCase();
  const date = input.date?.trim() || "";
  const time = input.time?.trim() || "";
  const number = (input.number || "").toUpperCase().replace(/\s/g, "");
  const trip = input.trip?.trim() || "";
  for (const code of [from, to]) {
    if (!airports.has(code))
      throw Error(
        `Unknown airport “${code}”. Use a three-letter airport code.`,
      );
  }
  if (
    from === to ||
    airports.get(from).point.join() === airports.get(to).point.join()
  )
    throw Error("Choose two different airports.");
  if (
    date &&
    (!/^\d{4}-\d\d-\d\d$/.test(date) ||
      isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date)
  )
    throw Error("Use a valid date in YYYY-MM-DD format.");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw Error("Use a 24-hour time in HH:MM format.");
  if (number && !/^[A-Z0-9]{1,12}$/.test(number))
    throw Error("Use up to 12 letters or digits for the flight number.");
  if (trip.length > 80)
    throw Error("Use up to 80 characters for the trip name.");
  return { from, to, date, time, number, trip };
}

export function parseFile(name, text) {
  const { data, errors, meta } = Papa.parse(text, {
    header: true,
    delimiter: ",",
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  if (
    errors.length ||
    meta.renamedHeaders ||
    !data.length ||
    !["from", "to"].every((h) => meta.fields?.includes(h))
  ) {
    throw Error(
      `${name} needs a CSV header with from,to and data rows of the same width.`,
    );
  }
  // Undo the spreadsheet escape on exported trip names.
  // Number the rows here. A column named record is an extra to ignore.
  data.forEach((row, i) => {
    if (/^'[=+@-]/.test(row.trip)) row.trip = row.trip.slice(1);
    row.record = i + 1;
  });
  return flightRecords(name, data);
}

// Turn rows from any source into reviewable records. A row may carry its
// own record number when the source file numbers items differently.
export function flightRecords(name, rows) {
  const occurrences = new Map();
  return rows.map((row, i) => {
    const record = row.record ?? i + 1;
    if (!Number.isSafeInteger(record) || record < 1)
      throw Error(`${name} — Use a positive whole number for each record.`);
    try {
      const original = flight(row);
      const canceled = ["cancelled", "canceled"].includes(
        row.status?.trim().toLowerCase(),
      );
      const { from, to, date, time, number } = original;
      // Only group matching scheduled departures. Keep ambiguous rows individually reviewable.
      const signature = JSON.stringify([
        from,
        to,
        date,
        time,
        number,
        canceled,
      ]);
      const partial = JSON.stringify([signature, name, original.trip]);
      const ordinal = (occurrences.get(partial) || 0) + 1;
      occurrences.set(partial, ordinal);
      const key =
        date && number && time ? signature : JSON.stringify([partial, ordinal]);
      return {
        key,
        original,
        canceled,
        source: { name, record, trip: original.trip },
      };
    } catch (error) {
      throw Error(`${name}, record ${record} — ${error.message}`);
    }
  });
}

export function importRecords(history, records) {
  const next = structuredClone(history);
  const byKey = new Map(next.map((entry) => [entry.key, entry]));
  for (const { key, original, canceled, source } of records) {
    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        id: crypto.randomUUID(),
        key,
        original,
        flight: original,
        sources: [],
        status: canceled ? "excluded" : "pending",
        canceled,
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
    // One service may know the trip and another only the flight. Until
    // the traveler decides, the first name offered fills an empty one.
    if (entry.status === "pending" && !entry.flight.trip && original.trip)
      entry.flight = { ...entry.flight, trip: original.trip };
  }
  return next;
}

export function manual(input) {
  const details = flight(input);
  return {
    id: crypto.randomUUID(),
    original: details,
    flight: details,
    status: "flown",
    sources: [],
  };
}

export function groupBy(items, getKey) {
  const groups = new Map();
  for (const item of items) {
    const key = getKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

export function reviewGroups(history) {
  return [
    ...groupBy(history, ({ original: f }) =>
      [f.from, f.to, f.date].join("/"),
    ).values(),
  ];
}

export function decide(history, ids, chosen, trip) {
  return history.map((entry) => {
    if (entry.canceled || !ids.includes(entry.id)) return entry;
    const flown = chosen.includes(entry.id);
    return {
      ...entry,
      status: flown ? "flown" : "excluded",
      flight:
        flown && trip.trim() ? flight({ ...entry.flight, trip }) : entry.flight,
    };
  });
}

export function recap(history) {
  const flown = history
    .filter((entry) => entry.status === "flown")
    .sort((a, b) =>
      (b.flight.date + b.flight.time).localeCompare(
        a.flight.date + a.flight.time,
      ),
    );
  const codes = new Set(flown.flatMap(({ flight: f }) => [f.from, f.to]));
  const trips = groupBy(flown, (entry) => entry.flight.trip);
  return { flown, codes, trips };
}

export function csv(history) {
  return Papa.unparse(
    recap(history).flown.map((entry) => entry.flight),
    {
      columns: ["from", "to", "date", "time", "number", "trip"],
      escapeFormulae: true,
    },
  );
}
