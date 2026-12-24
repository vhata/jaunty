import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./style.css";
import {
  createIcons,
  Plus,
  Upload,
  Plane,
  ArrowRight,
  LockKeyhole,
  CircleHelp,
  X,
  Pencil,
  Download,
  Printer,
  Check,
  FileText,
  RotateCcw,
  ChevronRight,
  Earth,
} from "lucide";
import {
  airports,
  flight,
  manual,
  parseFile,
  importRecords,
  reviewGroups,
  decide,
  recap,
  csv,
} from "./history.js";
import { escape, count, dateLabel } from "./format.js";
import { explore, initialFilters } from "./explore.js";
import "./explore.css";
import { sampleHistory } from "./sample.js";
import { routeMap } from "./map.js";

const samples = import.meta.glob(
  [
    "../examples/original.csv",
    "../examples/replacement.csv",
    "../examples/copy.csv",
  ],
  {
    eager: true,
    query: "?raw",
    import: "default",
  },
);
const app = document.querySelector("#app");
const dialog = document.querySelector("dialog");
const notice = document.querySelector("#notice");
const storageKey = "jaunty.v1";
let saved;
let history = [];
let demo = null;
let view = "log";
let selection = initialFilters();
let timer;
const icons = () =>
  createIcons({
    icons: {
      Plus,
      Upload,
      Plane,
      ArrowRight,
      LockKeyhole,
      CircleHelp,
      X,
      Pencil,
      Download,
      Printer,
      Check,
      FileText,
      RotateCcw,
      ChevronRight,
      Earth,
    },
  });
const icon = (name) => `<i data-lucide="${name}"></i>`;
const route = (f) => `${f.from} ${icon("arrow-right")} ${f.to}`;
const sources = (e) =>
  e.sources
    .map(
      (s) =>
        `${escape(s.name)} · record ${s.record}${s.trip ? " · " + escape(s.trip) : ""}`,
    )
    .join("<br>") || "Entered by hand";
const pending = (group) => group.some((e) => e.status === "pending");

function notify(message) {
  clearTimeout(timer);
  notice.textContent = message;
  timer = setTimeout(() => (notice.textContent = ""), 4800);
}

function save(next, message, tab = "log") {
  if (!demo) {
    if (localStorage.getItem(storageKey) !== saved)
      throw Error("Your log changed in another tab. Reload before editing.");
    const json = JSON.stringify(next);
    localStorage.setItem(storageKey, json);
    saved = json;
  }
  history = next;
  selection = { ...initialFilters(), unit: selection.unit };
  view = tab;
  dialog.close();
  render();
  notify(message);
}

function modal(title, body, onSubmit) {
  dialog.innerHTML = `<div class="row"><h2 id="heading">${title}</h2><button class="quiet square" data-action="close" aria-label="Close">${icon("x")}</button></div>
  <form>${body}<p class="error" role="alert"></p></form>`;
  icons();
  const form = dialog.querySelector("form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = event.submitter;
    const fields = new FormData(form);
    if (submit) submit.disabled = true;
    try {
      await onSubmit(fields, submit);
    } catch (error) {
      form.querySelector(".error").textContent = error.message;
    } finally {
      if (submit) submit.disabled = false;
    }
  };
  dialog.showModal();
}

function actions() {
  return `<div class="buttons"><button class="primary" data-action="add">${icon("plus")} Add a flight</button>
  <button data-action="import">${icon("upload")} Import CSV</button></div>`;
}

function welcome() {
  return `<section class="hero">
  <div class="intro">
    <h1>Where have<br>you <em>flown?</em></h1>
    <p>Map the flights you took, explore your reach and see your estimated carbon footprint.</p>
    ${actions()}
  </div>
  <img class="art" src="/lisbon.svg" alt="An airliner over the rooftops of Lisbon and the Tagus at sunset">
  </section>
  <section class="diary">
    ${icon("earth")}
    <div><h2>Two years in the air</h2><p>Explore 15 fictional flights across five continents, from the busiest airport to the carbon cost of each leg.</p></div>
    <button data-action="diary">Explore a sample log ${icon("arrow-right")}</button>
  </section>
  <section class="ticket">
    <div class="stub"><span class="eyebrow">Sample trip</span><strong>LHR ${icon("plane")} LIS</strong><small>12 JUN 2025</small></div>
    <div class="ticketCopy"><h2>A weekend in Lisbon</h2><p>A missed flight, a rebooking and a duplicate. Try sorting them out with sample records.</p></div>
    <button data-action="demo">Try the sample ${icon("arrow-right")}</button>
  </section>`;
}

function log(summary, groups) {
  const { flown, trips, codes } = summary;
  const open = groups.filter(pending);
  return `${open.length ? `<button class="banner" data-action="review" data-id="${open[0][0].id}"><span>${icon("file-text")} ${count(open.length, "route")} to review</span> Review now ${icon("arrow-right")}</button>` : ""}
  <section class="dashboard"><div><h2>Trips</h2>
  ${!flown.length ? "<p>Confirmed flights will appear here. Only flights you mark as flown count toward your recap.</p>" : ""}
  ${[...trips]
    .map(
      ([
        name,
        entries,
      ]) => `<article><h3>${escape(name) || "Ungrouped"} <small>${count(entries.length, "flight")}</small></h3>
    ${entries.map(({ id, flight: f }) => `<button class="leg" data-action="edit" data-id="${id}"><span><strong>${route(f)}</strong><small>${[dateLabel(f.date), f.time, f.number].filter(Boolean).join(" · ")}</small></span>${icon("pencil")}</button>`).join("")}</article>`,
    )
    .join("")}
  </div><aside><div class="row"><h2>Route map</h2><small>${count(flown.length, "flight")} · ${count(codes.size, "airport")}</small></div>${routeMap(summary)}</aside></section>
  <div class="buttons">${flown.length ? `<button data-action="csv">${icon("download")} Export CSV</button>` : ""}<button data-action="records">Review records ${icon("chevron-right")}</button></div>`;
}

function records(groups) {
  return `<section><h2>Source records</h2><p>Revisit a choice at any time. Excluded flights stay out of your recap.</p>
  ${groups
    .map(
      (
        group,
      ) => `<article><div class="row"><strong>${route(group[0].original)} · ${dateLabel(group[0].original.date)}</strong>
  <button data-action="review" data-id="${group[0].id}">${pending(group) ? "Review" : "View decision"}</button></div>
  ${group.map((e) => `<div class="record"><span>${[e.original.number, e.original.time].filter(Boolean).join(" · ") || "No flight details"}<small>${sources(e)}</small></span><b>${e.canceled ? "Canceled" : e.status}</b></div>`).join("")}</article>`,
    )
    .join("")}</section>`;
}

function poster(summary) {
  const { codes, flown } = summary;
  return `<section class="poster"><span class="eyebrow">Jaunty &nbsp; / &nbsp; My flight recap</span><h1>Gate <em>${codes.size}</em></h1>
  <p>${count(flown.length, "flight")} &nbsp; · &nbsp; ${count(codes.size, "airport")}</p>
  ${routeMap(summary)}<strong>${[...codes].join(" · ")}</strong></section>
  <p class="caption">Your gate number counts every airport once, including connections.</p>
  ${flown.length ? `<button class="primary print" data-action="print">${icon("printer")} Print or save PDF</button>` : ""}`;
}

function render() {
  const groups = reviewGroups(history);
  const summary = recap(history);
  app.innerHTML = history.length
    ? `
  ${demo ? `<div class="sample row"><b>${demo === "diary" ? "Sample log" : "Sample trip"} · Unsaved</b><div class="buttons">${demo === "lisbon" ? `<button data-action="replay">${icon("rotate-ccw")} Reimport sample</button>` : ""}<button data-action="exit">Exit sample</button></div></div>` : ""}
  <div class="row title"><h1>Flight log</h1>${demo ? "" : actions()}</div>
  <nav>${[
    ["log", "Overview"],
    ["footprint", "Footprint"],
    ["records", "Records"],
    ["recap", "Recap"],
  ]
    .map(
      ([id, name]) =>
        `<button data-action="${id}" ${id === view ? 'aria-current="page"' : ""}>${name}</button>`,
    )
    .join("")}</nav>
  ${view === "log" ? log(summary, groups) : view === "records" ? records(groups) : view === "footprint" ? explore(summary, selection) : poster(summary)}
  `
    : welcome();
  icons();
}

function edit(entry) {
  const f = entry?.flight || {};
  const field = (name, label, type = "text", extra = "") =>
    `<label>${label}<input name="${name}" type="${type}" value="${escape(f[name] || "")}" ${extra}></label>`;
  modal(
    entry ? "Edit flight" : "Add a flight",
    `
    <p>${entry ? "Update your log. Your original record stays available." : "Enter a route you flew. Only the two airport codes are required."}</p>
    <div class="pair">${field("from", "From", "text", 'required placeholder="LHR" list="airports" maxlength="3"')}${field("to", "To", "text", 'required placeholder="LIS" list="airports" maxlength="3"')}</div>
    <datalist id="airports"></datalist>
    <div class="pair">${field("date", "Departure date", "date")}${field("time", "Local time", "time")}</div>
    ${field("number", "Flight number", "text", 'placeholder="JT207" maxlength="12"')}
    ${field("trip", "Trip name", "text", 'placeholder="Lisbon weekend" maxlength="80" list="trips"')}${tripOptions()}
    <div class="buttons"><button class="primary" type="submit">${icon("check")} ${entry ? "Save changes" : "Add as flown"}</button>
    ${entry ? `<button type="button" data-action="review" data-id="${entry.id}">Review decision</button>` : ""}</div>`,
    (fields) => {
      const input = Object.fromEntries(fields);
      const next = entry
        ? history.map((e) =>
            e === entry ? { ...e, flight: flight(input) } : e,
          )
        : [...history, manual(input)];
      save(next, entry ? "Flight updated." : "Flight added.");
    },
  );
  for (const input of dialog.querySelectorAll('input[list="airports"]')) {
    input.oninput = () => {
      const q = input.value.toUpperCase();
      const matches = [...airports]
        .filter(([code]) => code.startsWith(q))
        .slice(0, 10);
      dialog
        .querySelector("#airports")
        .replaceChildren(
          ...matches.map(([code, a]) => new Option(a.name, code)),
        );
    };
  }
}

function tripOptions() {
  return `<datalist id="trips">${[...recap(history).trips.keys()]
    .filter(Boolean)
    .map((t) => `<option value="${escape(t)}"></option>`)
    .join("")}</datalist>`;
}

function review(group) {
  const first = group[0].original;
  const selectable = group.some((e) => !e.canceled);
  modal(
    "Which flights did you take?",
    `
    <strong class="routeLabel">${route(first)} · ${dateLabel(first.date)}</strong>
    <p>${group.length > 1 ? "These records share a route and " + (first.date ? "date." : "have no date.") + " " : ""}Select every flight you took. Unchecked flights will be excluded.</p>
    ${group
      .map(
        (
          e,
        ) => `<label class="option"><input type="checkbox" name="flown" value="${e.id}" ${e.status === "flown" ? "checked" : ""} ${e.canceled ? "disabled" : ""}>
      <span><b>${[e.original.time, e.original.number].filter(Boolean).join(" · ") || "Time and number unknown"}${e.canceled ? " · Canceled" : ""}</b>
      ${e.sources.length > 1 ? `<span class="copies">${e.sources.length} matching records</span>` : ""}
      <small>${sources(e)}</small>
      ${new Set(e.sources.map((s) => s.trip)).size > 1 ? `<small>Different trip names. Using ${escape(e.flight.trip) || "Ungrouped"} unless you enter another name.</small>` : ""}
      ${JSON.stringify(e.original) !== JSON.stringify(e.flight) ? `<small>In log · ${route(e.flight)} · ${[dateLabel(e.flight.date), e.flight.time, e.flight.number, escape(e.flight.trip)].filter(Boolean).join(" · ")}</small>` : ""}
      </span></label>`,
      )
      .join("")}
    ${
      selectable
        ? `<label>Trip name for selected flights<input name="trip" list="trips" maxlength="80" placeholder="Leave blank to keep existing names"></label>${tripOptions()}
    <div class="buttons"><button class="primary" type="submit">Confirm flights</button><button type="button" data-action="close">Decide later</button></div>`
        : '<button type="button" data-action="close">Close</button>'
    }`,
    (fields) =>
      save(
        decide(
          history,
          group.map((e) => e.id),
          fields.getAll("flown"),
          fields.get("trip"),
        ),
        "Decision saved.",
      ),
  );
  const button = dialog.querySelector('[type="submit"]');
  if (button) {
    const update = () => {
      const n = dialog.querySelectorAll(":checked").length;
      button.textContent = n ? "Confirm " + count(n, "flight") : "Exclude all";
    };
    dialog.querySelector("form").onchange = update;
    update();
  }
}

function addRecords(rows) {
  const next = importRecords(history, rows);
  const added = next.slice(history.length);
  const newSources = next.reduce(
    (n, e, i) => n + e.sources.length - (history[i]?.sources.length || 0),
    0,
  );
  save(
    next,
    newSources
      ? `${count(newSources, "source record")} added.`
      : "Already imported. Your choices are unchanged.",
  );
  const group = reviewGroups(history).find((group) =>
    group.some((e) => added.includes(e) && e.status === "pending"),
  );
  if (group) review(group);
}

function importFiles() {
  modal(
    "Import bookings",
    `
    <p>Choose one or more CSV files. Review your bookings before they count as flights.</p>
    <p>Include <b>from,to</b> airport codes. Optional columns are date (YYYY-MM-DD), time (HH:MM), number, trip and status.</p>
    <label>CSV files<input required type="file" accept=".csv,text/csv" name="files" multiple></label>
    <button class="primary" type="submit">Import for review</button>`,
    async (fields) => {
      const files = fields.getAll("files");
      const rows = await Promise.all(
        files.map(async (file) => parseFile(file.name, await file.text())),
      );
      if (
        dialog.open &&
        dialog.querySelector("input[type=file]")?.files[0] === files[0]
      )
        addRecords(rows.flat());
    },
  );
}

function download() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv(history)], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "jaunty-flights.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function help() {
  modal(
    "On this device",
    `<p>Jaunty saves your flights, decisions and source filenames in this browser on this device. Anyone using this browser profile can see them. Clearing site data removes them.</p>
  <p>The sample runs separately and disappears when you exit. No accounts or passwords are needed.</p>
  <p>Export CSV saves your confirmed flights and trip names. It leaves out source records and decisions. Print your recap to share just the map, airports and counts.</p>
  <small>Airport names, coordinates and regions adapted from <a href="https://airportdata.dev/" rel="noreferrer">Airport Data JS by Aashish Vivekanand</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a>).</small>
  ${history.length && !demo ? '<button data-action="clear" type="button">Clear local history…</button>' : ""}`,
  );
}

app.addEventListener("change", (event) => {
  const key = event.target.dataset.filter;
  if (!key) return;
  selection[key] = event.target.value;
  render();
  app.querySelector(`[data-filter="${key}"]`).focus({ preventScroll: true });
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  switch (action) {
    case "add":
      return edit();
    case "edit":
      return edit(history.find((e) => e.id === id));
    case "review":
      return review(
        reviewGroups(history).find((g) => g.some((e) => e.id === id)),
      );
    case "close":
      return dialog.close();
    case "help":
      return help();
    case "clear":
      dialog.close();
      return modal(
        "Clear local history?",
        `<p>This removes all flights, bookings and decisions from this browser. This cannot be undone.</p><button type="submit">Clear everything</button>`,
        () => save([], "Local history cleared."),
      );
    case "import":
      return importFiles();
    case "diary":
      demo = "diary";
      history = sampleHistory();
      view = "footprint";
      render();
      app.querySelector("nav [aria-current]").focus();
      window.scrollTo(0, 0);
      return;
    case "demo":
    case "replay":
      demo = "lisbon";
      return addRecords(
        Object.entries(samples).flatMap(([path, text]) =>
          parseFile(path.split("/").pop(), text),
        ),
      );
    case "exit":
      return location.reload();
    case "csv":
      return download();
    case "print":
      return window.print();
    case "reset-filters":
      selection = { ...initialFilters(), unit: selection.unit };
      render();
      return app.querySelector("select")?.focus();
    case "footprint":
    case "recap":
    case "log":
    case "records":
      notice.textContent = "";
      view = action;
      render();
      app.querySelector("nav [aria-current]")?.focus({ preventScroll: true });
  }
});

try {
  saved = localStorage.getItem(storageKey);
  history = JSON.parse(saved ?? "[]");
  render();
} catch (error) {
  app.textContent =
    "Could not open your local log. Check browser storage access and reload. No data has been changed.";
  console.error(error);
}
