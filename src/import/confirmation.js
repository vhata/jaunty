import { flightSummary, localDeparture } from "./calendar.js";
import { itineraryFile } from "./trips.js";

// Read inline text only. Never render a message or follow its URLs.
function bodies(message, depth = 0) {
  if (depth > 5) throw Error("Too many nested message parts.");
  const split = message.indexOf("\n\n");
  if (split < 0) return [message];
  const headers = message.slice(0, split).replace(/\n[ \t]+/g, " ");
  const body = message.slice(split + 2);
  if (/^Content-Disposition:\s*attachment/im.test(headers)) return [];
  const type = /^Content-Type:[ \t]*(.*)$/im.exec(headers)?.[1] || "text/plain";
  if (/^multipart\//i.test(type)) {
    const boundary = /\bboundary=(?:"([^"]+)"|([^;\s]+))/i.exec(type);
    if (!boundary) throw Error("Missing message boundary.");
    const parts = body.split("--" + (boundary[1] || boundary[2]));
    return parts
      .slice(1, -1)
      .flatMap((part) => bodies(part.trimStart(), depth + 1));
  }
  if (!/^text\/(plain|html)\b/i.test(type)) return [];
  if (/^Content-Transfer-Encoding:\s*base64/im.test(headers))
    return [
      new TextDecoder().decode(
        Uint8Array.from(atob(body), (c) => c.charCodeAt(0)),
      ),
    ];
  if (/^Content-Transfer-Encoding:\s*quoted-printable/im.test(headers))
    return [
      body
        .replace(/=\n/g, "")
        .replace(/=([0-9a-f]{2})/gi, (_, hex) =>
          String.fromCharCode(parseInt(hex, 16)),
        ),
    ];
  return [body];
}

function reservation(item) {
  const f = item.reservationFor;
  const from = f?.departureAirport?.iataCode?.toUpperCase();
  const to = f?.arrivalAirport?.iataCode;
  const dt =
    /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::([0-5]\d)(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.exec(
      f?.departureTime,
    );
  if (!from || !to || !dt) throw Error("Missing airports or flight departure.");
  const [, date, time, seconds = "00", zone] = dt;
  const departure = zone
    ? localDeparture(from, date, time, seconds, zone)
    : { date, time };
  const code = f.airline?.iataCode || f.provider?.iataCode || "";
  const number = String(f.flightNumber ?? "");
  return {
    from,
    to,
    ...departure,
    number:
      number &&
      /^\d/.test(number) &&
      !number.toUpperCase().startsWith(code.toUpperCase())
        ? code + number
        : number,
    status: /cancell?ed$/i.test(item.reservationStatus) ? "canceled" : "",
  };
}

function structured(body, warnings) {
  const rows = [];
  for (const match of body.matchAll(
    /<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi,
  )) {
    let data;
    try {
      data = JSON.parse(match[1]);
    } catch {
      warnings.push("Could not read some structured message data.");
      continue;
    }
    for (const item of [data?.["@graph"] ?? data].flat()) {
      if (item?.["@type"] === "FlightReservation") rows.push(reservation(item));
    }
  }
  return rows;
}

function plain(body) {
  const rows = [];
  for (const line of body.split("\n")) {
    const match =
      /^(?:>\s*)?(?:(cancell?ed)[: ]+)?(.{1,60}?)\s+(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)$/i.exec(
        line.trim(),
      );
    if (!match) continue;
    const flight = flightSummary(match[2]);
    if (flight)
      rows.push({
        ...flight,
        date: match[3],
        time: match[4],
        status: match[1] || "",
      });
  }
  return rows;
}

export function confirmation(name, text) {
  const warnings = [
    "Only recognized flights are included. Check the route, date and cancellations against your confirmation.",
  ];
  let rows;
  try {
    const source = text.replace(/\r\n?/g, "\n");
    const parts = /\.eml$/i.test(name) ? bodies(source) : [source];
    rows = parts.flatMap((part) => structured(part, warnings));
    // Multipart alternatives repeat the same content. Prefer structured
    // bookings, which can carry the cancellation status.
    if (!rows.length) rows = parts.flatMap(plain);
  } catch {
    throw Error(
      name + " has an unreadable message. Paste a flight line instead.",
    );
  }
  if (!rows.length)
    throw Error(
      name + " needs flight lines like JT207 LHR to LIS 2025-06-12 13:45.",
    );
  return itineraryFile(
    name,
    "Confirmation",
    rows.map((row, i) => ({ ...row, record: i + 1 })),
    warnings,
  );
}
