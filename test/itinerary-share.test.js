import assert from "node:assert/strict";
import test from "node:test";
import { publicItems, calendar, page } from "../worker/itinerary.js";

const item = {
  id: crypto.randomUUID(),
  title: "LHR → LIS, Gate 1; JT207",
  date: "2025-06-12",
  time: "13:45",
};

test("only dated, unique public itinerary fields can be shared", () => {
  assert.deepEqual(publicItems([item]), [item]);
  for (const update of [
    { reference: "private" },
    { notes: "private" },
    { trip: "private" },
    { title: "First\r\nSecond" },
    { title: " " },
    { id: null },
    { date: "2025-02-29" },
    { time: "24:00" },
  ])
    assert.equal(publicItems([{ ...item, ...update }]), null);
  for (const input of [undefined, {}, [], [item, item], Array(501).fill(item)])
    assert.equal(publicItems(input), null);
});

test("the read-only page renders titles as text", () => {
  assert.match(
    page([{ ...item, title: "<London> & Lisbon" }]),
    /&lt;London&gt; &amp; Lisbon/,
  );
});

test("calendar handles floating times, all-day events, text escaping and UTF-8 folds", () => {
  const title = "飛".repeat(50);
  const result = calendar(
    [item, { ...item, id: crypto.randomUUID() + "-start", title, time: "" }],
    "2025-05-31T11:30:04.200Z",
    2,
  );
  assert.ok(result.endsWith("END:VCALENDAR\r\n"));
  assert.ok(result.includes("DTSTAMP:20250531T113004Z\r\nSEQUENCE:2"));
  assert.ok(result.includes("DTSTART:20250612T134500"));
  assert.ok(result.includes("DTSTART;VALUE=DATE:20250612"));
  assert.ok(result.includes("SUMMARY:LHR → LIS\\, Gate 1\\; JT207"));
  assert.ok(result.replaceAll("\r\n ", "").includes("SUMMARY:" + title));
  for (const line of result.split("\r\n"))
    assert.ok(Buffer.byteLength(line) <= 75);
});
