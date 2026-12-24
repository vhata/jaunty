import { airports, groupBy } from "./history.js";
import { footprint, KM_PER_MILE, EPA_URL } from "./footprint.js";
import { dateLabel, count, escape } from "./format.js";
import { routeMap } from "./map.js";

const countryName = new Intl.DisplayNames("en", { type: "region" });
const continents = {
  AF: "Africa",
  AN: "Antarctica",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
};
const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const number = (value) =>
  value > 0 && value < 0.5 ? "&lt;1" : whole.format(value);
const distance = (km, unit) =>
  number(unit === "mi" ? km / KM_PER_MILE : km) + " " + unit;
const yearOf = (e) => e.flight.date.slice(0, 4) || "Undated";

export function initialFilters() {
  return { year: "", trip: "", unit: "km" };
}

function selector(label, key, selected, items) {
  return `<label>${label}<select data-filter="${key}">${items.map(([value, name]) => `<option value="${escape(value)}" ${value === selected ? "selected" : ""}>${escape(name)}</option>`).join("")}</select></label>`;
}

function filters({ flown, trips }, { year, trip, unit }) {
  const years = [...new Set(flown.map(yearOf))];
  return `<div class="filters">
  ${selector("Year", "year", year, [["", "All years"], ...years.map((y) => [y, y])])}
  ${selector("Trip", "trip", trip, [["", "All trips"], ...[...trips.keys()].map((t) => ["t" + t, t || "Ungrouped flights"])])}
  ${selector("Distance", "unit", unit, [
    ["km", "km"],
    ["mi", "mi"],
  ])}
  </div>`;
}

function metric(label, value) {
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
}

function places(stats) {
  const grouped = groupBy(
    [...stats.codes].filter((code) => airports.has(code)),
    (code) => airports.get(code).continent,
  );
  return `<section class="places"><h2>Your airport coverage</h2>
  <p>Departures and arrivals count, including connections. Airport Data JS assigns each airport a country or territory and a continent. A stop doesn’t imply a border crossing.</p>
  <div class="regions">${[...grouped]
    .map(([continent, codes]) => {
      const byCountry = groupBy(codes, (code) => airports.get(code).country);
      return `<details><summary>${continents[continent]} <span>${count(codes.length, "airport")}</span></summary>
    ${[...byCountry].map(([country, list]) => `<div><b>${escape(countryName.of(country))}</b><small>${list.join(" · ")}</small></div>`).join("")}
    </details>`;
    })
    .join("")}</div></section>`;
}

function highlights({ legs, hubs, routes }, unit) {
  const measured = legs
    .filter((l) => l.km !== null)
    .sort((a, b) => b.km - a.km);
  const longest = measured[0];
  const top = hubs[0];
  const frequent = routes[0];
  const leaders = (items) =>
    items.filter((item) => item.count === items[0].count);
  function record(label, title, detail) {
    return `<div><small>${label}</small><b>${title}</b><small>${detail}</small></div>`;
  }
  const ties = (items) =>
    leaders(items).length > 1 ? ` · ${leaders(items).length} tied` : "";
  return `<section class="highlights"><h2>Flight notes</h2>
 <div>${longest ? record("Longest flight", longest.entry.flight.from + " → " + longest.entry.flight.to, distance(longest.km, unit) + " · " + dateLabel(longest.entry.flight.date)) : ""}
 ${top.count === 1 ? record("Airport stops", number(hubs.length), "Each airport appears once") : record("Busiest airport", top.code, top.count + " arrivals + departures" + ties(hubs))}
 ${record(frequent.count === 1 ? "Distinct routes" : "Most flown route", frequent.count === 1 ? number(routes.length) : frequent.from + " ↔ " + frequent.to, frequent.count === 1 ? "Both directions combined" : count(frequent.count, "flight") + ties(routes))}
 </div></section>`;
}

function carbon(stats, unit) {
  const { legs, km, kg, missing } = stats;
  const measured = legs.length - missing;
  const bands = ["Short", "Medium", "Long"]
    .map((band) => {
      const rows = legs.filter((leg) => leg.band === band);
      return {
        band,
        flights: rows.length,
        kg: rows.reduce((sum, leg) => sum + leg.kg, 0),
      };
    })
    .filter((b) => b.flights);
  return `<section class="carbon">
 <div class="carbon-copy"><span class="eyebrow">Carbon footprint</span><h2>${measured ? number(kg) + ' kg CO<span class="subscript">₂</span>' : "Unavailable"}</h2>
 <p>${missing ? "Partial estimate · " + missing + " of " + legs.length + " flights omitted. " : ""}Estimated direct CO₂ for one passenger${measured ? " over " + distance(km, unit) : ""}. Excludes fuel production, other gases and high-altitude effects such as contrails.</p>
 <small>EPA 2025 · Defra 2022 factors based on 2018 activity</small></div>
 <div class="bands"><h3>Estimated CO₂ by flight length</h3>
 ${bands
   .map(
     ({
       band,
       flights,
       kg: mass,
     }) => `<div class="band"><div class="row"><span>${band} haul · ${count(flights, "flight")}</span><b>${number(mass)} kg</b></div>
 <div class="track"><div style="width:${(mass / kg) * 100}%"></div></div></div>`,
   )
   .join("")}
 <details><summary>How we estimate emissions</summary>
 <p>Each flight uses the great-circle distance between airports, without a routing adjustment. We multiply the unrounded miles by the <a href="${EPA_URL}" target="_blank" rel="noreferrer">EPA’s 2025 Table 10</a> factor for that leg.</p>
 <ul><li>Under 300 mi · 0.207 kg CO₂ per passenger-mile</li><li>300 to under 2,300 mi · 0.129 kg</li><li>2,300 mi and up · 0.163 kg</li></ul>
 <p>These averages apply to every year. Aircraft, seating, occupancy and the actual path vary. Estimates can jump between bands. We round only for display.</p>
 </details></div>
 </section>`;
}

function breakdown({ legs }, unit) {
  return `<details class="by-flight"><summary>Flight breakdown <span>${count(legs.length, "flight")}</span></summary>
 <small>Distance and estimated direct CO₂ per passenger</small>
 <table><thead><tr><th>Flight</th><th>Distance</th><th>Est. CO₂</th></tr></thead><tbody>
 ${legs
   .map(
     ({
       entry: { flight: f },
       km,
       kg,
       band,
     }) => `<tr><th scope="row">${f.from} → ${f.to}<small>${dateLabel(f.date)} ${f.number}</small></th>
 <td>${km === null ? "Unavailable" : distance(km, unit)}${band ? `<small>${band} haul</small>` : ""}</td>
 <td>${kg === null ? "—" : number(kg) + " kg"}</td></tr>`,
   )
   .join("")}
 </tbody></table></details>`;
}

export function explore(summary, selection) {
  if (!summary.flown.length)
    return `<section><h2>Your footprint</h2><p>Confirm a flight to see your map, coverage and estimated CO₂.</p><button data-action="records">Review records</button></section>`;
  return `<div class="explore">${filters(summary, selection)}<div class="results">${results(summary, selection)}</div></div>`;
}

export function results(summary, { year, trip, unit }) {
  const stats = footprint(
    summary.flown.filter(
      (e) =>
        (!year || yearOf(e) === year) &&
        (!trip || "t" + e.flight.trip === trip),
    ),
  );
  const { flown, codes, countries, continents, missing, km } = stats;

  if (!flown.length)
    return `<section><h2>No flights match</h2><p>Try a different trip or year.</p><button data-action="reset-filters">Show all flights</button></section>`;
  return `
 ${missing ? `<p class="incomplete">Incomplete footprint. ${count(missing, "flight")} omitted from distance, emissions and route lines because airport coordinates are missing or identical. Coverage uses known locations.</p>` : ""}
 <div class="atlas">
 <div class="atlas-copy"><span class="eyebrow">${count(flown.length, "flight")} · ${year || "All years"}${trip ? " · Selected trip" : ""}</span>
 <h2>${flown.length > missing ? distance(km, unit) : "Distance unavailable"}</h2>
 <dl>${metric("Airports", codes.size)}${metric("Countries & territories", countries.size)}${metric("Continents", continents.size)}</dl><small>Connections count toward coverage.</small></div>
 ${routeMap(stats)}</div>
 ${carbon(stats, unit)}
 ${breakdown(stats, unit)}
 ${places(stats)}
 ${highlights(stats, unit)}`;
}
