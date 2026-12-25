import { flightRecords } from "../history.js";
import { plan } from "../plans.js";

const kinds = new Map([
  ["lodging", "stay"],
  ["car", "car"],
  ["rail", "rail"],
  ["event", "activity"],
  ["restaurant", "activity"],
]);

function local(value) {
  if (!value) return ["", ""];
  const parts = /^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d)(?::[0-5]\d)?)?$/.exec(
    value,
  );
  if (!parts) throw Error("Expected a local date and optional 24-hour time.");
  return [parts[1], parts[2] || ""];
}

function airport(place) {
  const match = /^(?:([a-z]{3})|.*\(([a-z]{3})\))$/i.exec(place?.trim() || "");
  if (!match)
    throw Error("Expected an airport code at each end of the flight.");
  return match[1] || match[2];
}

export function tripEvent(event, trip, record) {
  const { type, title, location_start: from, location_end: to } = event;
  if (!type) throw Error("Missing event type.");
  const [start, startTime] = local(event.start);
  const canceled = /^cancel(l)?ed$/i.test(event.status);
  if (type === "air") {
    return {
      record,
      from: airport(from),
      to: airport(to),
      date: start,
      time: startTime,
      number: /^[a-z0-9]{2,3}\s*\d{1,4}[a-z]?$/i.test(title) ? title : "",
      trip,
      status: canceled ? "canceled" : "",
    };
  }
  const [end, endTime] = local(event.end);
  return {
    record,
    canceled,
    kind: kinds.get(type) || "other",
    title,
    place: [from, to].filter(Boolean).join(" → "),
    start,
    startTime,
    end,
    endTime,
    reference: event.confirmation,
    trip,
    notes: event.notes,
  };
}

// Keep the original source number even when flights and plans interleave.
export function itineraryFile(name, format, events, warnings = []) {
  const rows = [],
    plans = [];
  const occurrences = new Map();
  for (const event of events) {
    if (!event.kind) {
      rows.push(event);
      continue;
    }
    const { canceled, record } = event;
    try {
      const original = plan(event);
      const { kind, title, start, startTime, reference, trip, place } =
        original;
      const signature = [
        kind,
        title,
        start,
        startTime,
        place,
        canceled,
        reference || name,
        trip,
      ];
      const key = JSON.stringify(signature);
      const ordinal = (occurrences.get(key) || 0) + 1;
      occurrences.set(key, ordinal);
      plans.push({
        key: JSON.stringify([...signature, ordinal]),
        original,
        canceled,
        source: { name, record, trip },
      });
    } catch (error) {
      throw Error(name + ", record " + record + " — " + error.message);
    }
  }
  if (!events.length)
    throw Error(
      name + " has no supported travel bookings. " + (warnings[0] || ""),
    );
  return { format, records: flightRecords(name, rows), plans, warnings };
}

export function tripFile(name, trips, skipped = []) {
  if (!Array.isArray(trips) || !Array.isArray(skipped))
    throw Error(name + " needs a TripIt export with trips and events.");
  const events = [],
    warnings = [];
  let record = 0;
  for (const trip of trips) {
    if (!Array.isArray(trip?.events))
      throw Error(name + " needs an events list for each trip.");
    for (const event of trip.events) {
      record++;
      const flag = String(trip.not_traveling ?? "")
        .trim()
        .toLowerCase();
      if (!["", "true", "false"].includes(flag))
        throw Error(
          name +
            ", record " +
            record +
            " — Expected true or false for not_traveling.",
        );
      if (flag === "true") {
        warnings.push(
          "Skipped record " + record + " marked as someone else’s travel.",
        );
        continue;
      }
      if (!event?.type && event?.export_note) {
        warnings.push("Skipped an empty trip at record " + record + ".");
        continue;
      }
      try {
        events.push(tripEvent(event, trip.name || "", record));
      } catch (error) {
        throw Error(name + ", record " + record + " — " + error.message);
      }
    }
  }
  if (skipped.length)
    warnings.push(
      "The exporter omitted " +
        skipped.length +
        " incomplete flight(s). Check the original itinerary.",
    );
  return itineraryFile(name, "TripIt via TripWaffle", events, warnings);
}
