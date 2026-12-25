import { escape } from "../src/format.js";

const itemId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:-start|-end)?$/;
const fields = ["id", "title", "date", "time"];

// Public data is always a separate, explicit projection. Reject accidental
// extra fields so a new client cannot silently publish private evidence.
export function publicItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 500) return null;
  const seen = new Set();
  for (const item of items) {
    if (
      !item ||
      Object.keys(item).length !== fields.length ||
      !fields.every((name) => typeof item[name] === "string")
    )
      return null;
    const { id, title, date, time } = item;
    if (
      !itemId.test(id) ||
      seen.has(id) ||
      !title.trim() ||
      title.length > 200 ||
      /[\x00-\x1f\x7f]/.test(title) ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    )
      return null;
    seen.add(id);
  }
  return items;
}

// RFC 5545 folds at 75 octets, including the continuation space.
function fold(line) {
  const encoder = new TextEncoder();
  let width = 0;
  let result = "";
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (width + size > 75) {
      result += "\r\n ";
      width = 1;
    }
    result += character;
    width += size;
  }
  return result;
}

export function calendar(items, updated, revision) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Jaunty//Itinerary//EN",
  ];
  const stamp = updated.slice(0, 19).replace(/[-:]/g, "") + "Z";
  for (const { id, title, date, time } of items) {
    const day = date.replaceAll("-", "");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + id + "@jaunty",
      "DTSTAMP:" + stamp,
      "SEQUENCE:" + revision,
      time
        ? "DTSTART:" + day + "T" + time.replace(":", "") + "00"
        : "DTSTART;VALUE=DATE:" + day,
      "SUMMARY:" + title.replace(/[\\,;]/g, "\\$&"),
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

export function page(items) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shared itinerary · Jaunty</title>
<style>
body{margin:0;background:#fbf8ef;color:#133d4c;font:1.1rem/1.5 system-ui,sans-serif}
main{max-width:40rem;margin:auto;padding:2rem 1.25rem;overflow-wrap:anywhere}
h1{font:bold clamp(2rem,8vw,3.2rem) Georgia,serif;margin:.25em 0}
strong{color:#ad361c;font:bold italic 1.5rem Georgia,serif}
ol{list-style:none;padding:0;border-top:3px solid #133d4c}
li{padding:1rem 0;border-bottom:1px solid #c9c6be;display:grid;gap:.25rem}
time{font-size:.875rem;font-weight:bold;letter-spacing:.05em;color:#226855}
</style></head><body><main><strong>Jaunty</strong>
<h1>Shared itinerary</h1><p>Times are local to each stop. Anyone with this link can see these plans.</p>
<ol>${items
    .map(
      ({ title, date, time }) =>
        `<li><time>${escape(date)} ${escape(time)}</time>${escape(title)}</li>`,
    )
    .join("")}</ol></main></body></html>`;
}
