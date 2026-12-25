import { writeFile } from "node:fs/promises";
import { findAirports } from "airport-data-js/lite";

// Ship just the fields used by the picker, map and footprint. Never look up a route online.
const rows = (await findAirports({}))
  .filter(
    (a) =>
      /^[A-Z]{3}$/.test(a.iata) &&
      Number.isFinite(a.latitude) &&
      Number.isFinite(a.longitude),
  )
  .map((a) => [
    a.iata,
    a.airport,
    a.longitude,
    a.latitude,
    a.country_code,
    a.continent,
    a.time,
  ]);
await writeFile(
  new URL("../src/airports.generated.js", import.meta.url),
  "export default " + JSON.stringify(rows) + ";\n",
);
