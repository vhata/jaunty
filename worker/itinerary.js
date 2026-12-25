import { escape, dateLabel } from "../src/format.js";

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
  const stops = items.map(
    ({ title, date, time }) =>
      `<li><time>${dateLabel(date)}<b>${escape(time || "All day")}</b></time><span>${escape(title)}</span></li>`,
  );
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shared itinerary · Jaunty</title>
<link rel="icon" href="/mark.svg">
<style>
body{margin:0;background:#faf8ef;color:#153946;font:1rem/1.5 system-ui,sans-serif}
main{max-width:42rem;margin:auto;padding:2rem 1rem;overflow-wrap:anywhere}
header{display:flex;align-items:center;gap:.6rem;font:italic bold 2rem Georgia,serif;letter-spacing:-.05em}
section{margin:2rem 0 1rem;border-radius:1.25rem;overflow:hidden;background:#fffef8;border:1px solid #d6d7c9}
div{background:#153946;color:#fffef8;padding:1.5rem}
h1{font:normal clamp(2rem,7vw,3.5rem) Georgia,serif;letter-spacing:-.045em;margin:0}
p{margin:.4rem 0 0;color:#4d656b;font-size:.95rem}
div p{color:#a8e6d5}
ol{list-style:none;padding:0 1rem;margin:0}
li{display:grid;grid-template-columns:7rem 1fr;align-items:center;padding:1.2rem 0;gap:1rem}
li+li{border-top:1px dashed #c9c6be}
span{font-weight:650}
time{font-size:.8rem;color:#4d656b;border-right:1px solid #d6d7c9}
b{display:block;font-size:1.2rem;font-variant-numeric:tabular-nums;color:#b63c1d}
@media(max-width:420px){li{grid-template-columns:5.8rem 1fr;gap:.75rem}div{padding:1rem}}
</style></head><body><main>
<header><img src="/mark.svg" width="36" height="36" alt="">Jaunty</header>
<section><div><h1>Shared itinerary</h1><p>Times are local to each stop.</p></div>
<ol>${stops.join("")}</ol></section>
<p>Anyone with this link can see these plans.</p></main></body></html>`;
}
