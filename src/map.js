import { geoMercator, geoPath, geoGraticule10 } from "d3-geo";
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-110m.json";
import { airports } from "./history.js";

const land = feature(atlas, atlas.objects.countries);
const point = (code) => airports.get(code)?.point;

export function routeMap({ flown }) {
  const codes = new Set();
  const routes = flown
    .filter(({ flight: f }) => {
      const a = point(f.from),
        b = point(f.to);
      if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return false;
      codes.add(f.from);
      codes.add(f.to);
      return true;
    })
    .map(({ flight: f }) => ({
      type: "LineString",
      coordinates: [point(f.from), point(f.to)],
    }));
  const projection = geoMercator();
  if (routes.length) {
    // Place the projection seam in the largest gap between airport longitudes.
    const xs = [...codes].map((code) => point(code)[0]).sort((a, b) => a - b);
    const gaps = xs.map((x, i) => (xs[i + 1] ?? xs[0] + 360) - x);
    const i = gaps.indexOf(Math.max(...gaps));
    projection.rotate([180 - xs[i] - gaps[i] / 2]).fitExtent(
      [
        [65, 46],
        [655, 324],
      ],
      { type: "GeometryCollection", geometries: routes },
    );
    if (projection.scale() > 2500) {
      const [x, y] = projection.translate();
      const factor = 2500 / projection.scale();
      projection
        .scale(2500)
        .translate([360 + (x - 360) * factor, 185 + (y - 185) * factor]);
    }
  } else projection.scale(107).translate([360, 223]);
  projection.clipExtent([
    [0, 0],
    [720, 370],
  ]);
  const path = geoPath(projection);
  return `<svg class="map" viewBox="0 0 720 370" role="img" aria-label="Route map, ${routes.length} flights, ${codes.size} airports">
  <path d="${path(land) || ""}" fill="#f9efd4" stroke="#d7cbb4" stroke-width=".9"/>
  <path d="${path(geoGraticule10()) || ""}" stroke="#174150" stroke-opacity=".09" fill="none"/>
  ${routes.map((route) => `<path class="route" d="${path(route) || ""}" stroke="#dc492a" stroke-width="4" fill="none"/>`).join("")}
  ${[...codes]
    .map((code) => {
      const [x, y] = projection(point(code));
      return `<g transform="translate(${x},${y})"><circle r="7" fill="#173a48" stroke="#fff" stroke-width="3"><title>${code}</title></circle>
    ${codes.size <= 8 ? `<text y="-15" text-anchor="middle" fill="#173a48" stroke="#fff9ed" stroke-width="5" paint-order="stroke" font-size="22" font-weight="800">${code}</text>` : ""}</g>`;
    })
    .join(
      "",
    )}</svg>${routes.length < flown.length ? `<small>Missing or identical coordinates. ${flown.length - routes.length} of ${flown.length} flights omitted from the map.</small>` : ""}`;
}
