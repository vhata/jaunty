export const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const count = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
export const dateLabel = (date) =>
  date
    ? new Date(date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "No date";
export const dayLabel = (date) =>
  date
    ? new Date(date).toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "No date";
// The traveler's own calendar day, which decides what is still ahead.
export const today = () => {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
// "12 to 15 Jun 2025" when the month repeats, the full dates otherwise.
export const rangeLabel = (start, end) =>
  !start
    ? ""
    : start === end
      ? dateLabel(start)
      : (start.slice(0, 7) === end.slice(0, 7)
          ? String(Number(start.slice(8)))
          : dateLabel(start)) +
        " to " +
        dateLabel(end);
