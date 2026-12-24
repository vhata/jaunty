import { geoDistance } from "d3-geo";
import { airports, recap } from "./history.js";

const EARTH_RADIUS_KM = 6371.0088;
export const KM_PER_MILE = 1.609344;
export const EPA_URL =
  "https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf#page=5";

// EPA Table 10 gives kilograms of CO₂ per passenger-mile, by flight segment.
export function emissions(miles) {
  if (miles < 300) return { kg: miles * 0.207, band: "Short" };
  if (miles < 2300) return { kg: miles * 0.129, band: "Medium" };
  return { kg: miles * 0.163, band: "Long" };
}

export function measure({ from, to }) {
  const start = airports.get(from);
  const end = airports.get(to);
  const km =
    start && end && geoDistance(start.point, end.point) * EARTH_RADIUS_KM;
  if (!km) return { km: null, kg: null, band: null };
  return { km, ...emissions(km / KM_PER_MILE) };
}

export function footprint(history) {
  const summary = recap(history);
  const countries = new Set();
  const continents = new Set();
  const movements = new Map();
  const pairs = new Map();
  let km = 0;
  let kg = 0;
  let missing = 0;

  const legs = summary.flown.map((entry) => {
    const { from, to } = entry.flight;
    for (const code of [from, to]) {
      const airport = airports.get(code);
      if (airport) {
        countries.add(airport.country);
        continents.add(airport.continent);
      }
      movements.set(code, (movements.get(code) || 0) + 1);
    }

    const pair = [from, to].sort().join("/");
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
    const leg = measure(entry.flight);
    if (leg.km === null) {
      missing++;
    } else {
      km += leg.km;
      kg += leg.kg;
    }
    return { entry, ...leg };
  });

  const hubs = Array.from(movements, ([code, count]) => ({ code, count })).sort(
    (a, b) => b.count - a.count || a.code.localeCompare(b.code),
  );
  const routes = Array.from(pairs, ([pair, count]) => {
    const [from, to] = pair.split("/");
    return { from, to, count };
  }).sort(
    (a, b) =>
      b.count - a.count ||
      a.from.localeCompare(b.from) ||
      a.to.localeCompare(b.to),
  );

  return {
    ...summary,
    km,
    kg,
    missing,
    countries,
    continents,
    legs,
    routes,
    hubs,
  };
}
