import { airports } from "../history.js";
import { itineraryFile } from "./trips.js";

// Accept explicit travel labels only. Other calendar entries can be private.
const plans = [
  [/^(hotel|stay|lodging|check[- ]in)\b/i, "stay"],
  [/^(rail|train)\b/i, "rail"],
  [/^(rental car|car rental|car hire)\b/i, "car"],
  [/^(activity|tour|restaurant)\b/i, "activity"],
];

export function flightSummary(title) {
  const match =
    /^(?:flight[ :]+)?([a-z0-9]{2,3}\s?\d{1,4}[a-z]?)\s*[:\-]?\s+([a-z]{3})\s*(?:to|→|->|–|-)\s*([a-z]{3})$/i.exec(
      title,
    );
  if (!match) return;
  return {
    number: match[1],
    from: match[2].toUpperCase(),
    to: match[3].toUpperCase(),
  };
}

function stamp(value, from) {
  const match = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)([0-5]\d)(Z?)$/.exec(value);
  if (!match) throw Error("Expected a timed calendar event.");
  const [, y, m, d, h, min, sec, z] = match;
  const date = [y, m, d].join("-");
  const time = h + ":" + min;
  if (!z) return { date, time };
  return localDeparture(from, date, time, sec);
}

export function localDeparture(from, date, time, sec, offset = "Z") {
  if (!from)
    throw Error(
      "UTC plan times need a local time zone. Add this plan by hand.",
    );
  const timeZone = airports.get(from)?.timeZone;
  if (!timeZone)
    throw Error(
      "No time zone for " + from + ". Supply a local departure instead.",
    );
  // Verify wall-clock fields first. Date can otherwise normalize a bad
  // February date into March before applying the supplied offset.
  const wall = date + "T" + time + ":" + sec;
  const check = new Date(wall + "Z");
  if (isNaN(check) || check.toISOString().slice(0, 19) !== wall)
    throw Error("Invalid UTC date or time.");
  if (!/^(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(offset))
    throw Error("Invalid offset.");
  const instant = new Date(wall + offset);
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return {
    date: [p.year, p.month, p.day].join("-"),
    time: p.hour + ":" + p.minute,
  };
}

function booking(fields, record, canceled) {
  if (fields.RRULE || fields.RDATE || fields["RECURRENCE-ID"])
    throw Error("Recurring calendars need individual bookings.");
  const title = fields.SUMMARY || "";
  canceled ||= /^cancell?ed$/i.test(fields.STATUS);
  const flight = flightSummary(title);
  if (
    flight &&
    fields.zone &&
    fields.zone !== airports.get(flight.from)?.timeZone
  )
    throw Error(
      "Calendar time zone differs from the departure airport. Use a UTC or airport-local time.",
    );
  if (flight)
    return {
      ...flight,
      ...stamp(fields.DTSTART, flight.from),
      record,
      status: canceled ? "canceled" : "",
    };
  const kind = plans.find(([pattern]) => pattern.test(title))?.[1];
  if (!kind) throw Error("No recognized travel summary.");
  const start = stamp(fields.DTSTART);
  const end = fields.DTEND ? stamp(fields.DTEND) : {};
  return {
    record,
    kind,
    title,
    canceled,
    place: fields.LOCATION,
    start: start.date,
    startTime: start.time,
    end: end.date,
    endTime: end.time,
  };
}

// Unfold before splitting properties. Nested alarms and descriptions must
// never overwrite travel fields or be retained in a backup.
export function calendar(name, text) {
  const lines = text
    .trim()
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/);
  const stack = [],
    events = [],
    warnings = [];
  let record = 0,
    fields,
    canceled = false;
  if (
    lines[0].toUpperCase() !== "BEGIN:VCALENDAR" ||
    lines.at(-1).toUpperCase() !== "END:VCALENDAR"
  )
    throw Error(name + " needs a complete iCalendar file.");
  for (const line of lines) {
    const split = line.indexOf(":");
    if (split < 1) continue;
    const key = line.slice(0, split).split(";")[0].toUpperCase();
    const value = line.slice(split + 1).trim();
    const component = value.toUpperCase();
    if (key === "BEGIN") {
      stack.push(component);
      if (component === "VEVENT" && stack.length === 2) {
        fields = Object.create(null);
        record++;
      }
    } else if (key === "END") {
      if (stack.pop() !== component)
        throw Error(name + " has mismatched calendar sections.");
      if (component === "VEVENT" && stack.length === 1) {
        try {
          events.push(booking(fields, record, canceled));
        } catch (error) {
          warnings.push("Skipped event " + record + ". " + error.message);
        }
      }
    } else if (stack.length === 1 && key === "METHOD") {
      canceled = component === "CANCEL";
    } else if (
      stack.length === 2 &&
      stack[1] === "VEVENT" &&
      [
        "SUMMARY",
        "LOCATION",
        "DTSTART",
        "DTEND",
        "RRULE",
        "RDATE",
        "RECURRENCE-ID",
        "STATUS",
      ].includes(key)
    ) {
      if (key === "DTSTART")
        fields.zone = /;TZID="?([^";]+)/i.exec(line.slice(0, split))?.[1];
      fields[key] = value.replace(/\\([,;\\nN])/g, (_, c) =>
        /[nN]/.test(c) ? " " : c,
      );
    }
  }
  if (stack.length) throw Error(name + " has an unfinished calendar section.");
  return itineraryFile(name, "iCalendar", events, warnings);
}
