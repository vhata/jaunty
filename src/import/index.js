import { confirmation } from "./confirmation.js";
import { calendar } from "./calendar.js";
import { tripFile } from "./trips.js";
import Papa from "papaparse";
import { flightRecords, parseFile } from "../history.js";

// Scheduled local time is part of the match. A delay past midnight must
// not turn one booking into two different flights.
function flighty(row, record, warnings) {
  const scheduled = row["gate departure (scheduled)"]?.trim();
  const canceled = row.canceled.trim().toLowerCase();
  if (!["true", "false", ""].includes(canceled))
    throw Error("Expected true or false in Canceled.");
  if (scheduled && !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:[0-5]\d)?$/.test(scheduled))
    throw Error("Use the original Flighty file with local scheduled times.");
  const [date, time] = scheduled ? scheduled.split("T") : [row.date];
  if (row["diverted to"]?.trim())
    warnings.push(
      "Record " +
        record +
        " was diverted. Check the booked destination before counting it.",
    );
  return {
    from: row.from,
    to: row.to,
    date,
    time: time?.slice(0, 5),
    number: row.flight.trim() ? row.airline + row.flight : "",
    status: canceled === "true" ? "canceled" : "",
    record,
  };
}

export function parseImport(name, text) {
  text = text.replace(/^\uFEFF/, "");
  if (/\.(txt|eml)$/i.test(name)) return confirmation(name, text);
  if (/^\s*BEGIN:VCALENDAR/i.test(text) || /\.ics$/i.test(name))
    return calendar(name, text);
  if (/^\s*[\[{]/.test(text) || /\.json$/i.test(name)) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw Error(name + " is not valid JSON.");
    }
    return tripFile(name, data?.trips, data?._skipped);
  }
  const warnings = [];
  const options = {
    header: true,
    delimiter: ",",
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  };
  const fields = Papa.parse(text, { ...options, preview: 1 }).meta.fields || [];
  const has = (...keys) => keys.every((k) => fields.includes(k));
  if (
    has("trip_name", "type", "title", "start", "location_start", "location_end")
  ) {
    const { data, errors, meta } = Papa.parse(text, options);
    if (errors.length || meta.renamedHeaders)
      throw Error(name + " needs consistent TripIt CSV columns.");
    return tripFile(
      name,
      data.map((row) => ({
        name: row.trip_name,
        not_traveling: row.not_traveling,
        events: [row],
      })),
    );
  }
  if (
    (!has("airline", "flight") ||
      (!has("canceled") && (has("number") || has("status")))) &&
    !has("gate departure (scheduled)") &&
    !has("flight flighty id")
  )
    return {
      format: "Jaunty CSV",
      records: parseFile(name, text),
      plans: [],
      warnings,
    };
  const { data, errors, meta } = Papa.parse(text, options);
  if (
    errors.length ||
    meta.renamedHeaders ||
    !data.length ||
    !has("from", "to", "date", "flight", "airline", "canceled")
  )
    throw Error(
      name + " needs a complete Flighty CSV with one row per flight.",
    );
  const rows = data.map((row, i) => {
    try {
      return flighty(row, i + 1, warnings);
    } catch (error) {
      throw Error(name + ", record " + (i + 1) + " — " + error.message);
    }
  });
  return {
    format: "Flighty CSV",
    records: flightRecords(name, rows),
    plans: [],
    warnings,
  };
}
