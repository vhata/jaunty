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
  BedDouble,
  Car,
  TrainFront,
  Ticket,
  MapPin,
  CalendarPlus,
  Trash2,
  Share2,
  CloudUpload,
  CloudDownload,
  KeyRound,
  CircleUser,
  LogIn,
  LogOut,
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
import {
  escape,
  count,
  dateLabel,
  dayLabel,
  rangeLabel,
  today,
} from "./format.js";
import { kinds, plan, manualPlan, importPlans, itinerary } from "./plans.js";
import { parseImport } from "./import/index.js";
import { statusCard, advanceStatus } from "./status.js";
import "./status.css";
import { eligibleFlights, bulkView, bindBulk, confirmFlights } from "./bulk.js";
import "./bulk.css";
import { backup, shareTrip, sharedLinks, hasKey, copy } from "./cloud.js";
import {
  session,
  current,
  readLog,
  writeLog,
  signIn,
  manage,
  bring,
  shareFromAccount,
  accountLinks,
  unlock,
  choiceScreen,
  lockedScreen,
  choosePrivate,
  showKey,
} from "./account.js";
import { explore, initialFilters, results } from "./explore.js";
import "./explore.css";
import { sampleHistory, samplePlans } from "./sample.js";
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
const who = document.querySelector("#who");
const storageKey = "jaunty.v1";
const plansKey = "jaunty.plans.v1";
let saved;
let savedPlans;
let history = [];
let plans = [];
let demo = null;
// The signed-in traveler and the revision of their log this tab last saw.
// A guest's log lives in this browser. An account's log lives on the
// server and is only ever held in memory here.
let account = null;
let providers = [];
let saving = false;
// Shown beside the name. Empty until the account's trips have been read.
let stored = "";
// What stands in for the trips: "choose" until an account has picked how
// to keep them, "locked" until a private one is opened with its key.
let gate = null;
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
      BedDouble,
      Car,
      TrainFront,
      Ticket,
      MapPin,
      CalendarPlus,
      Trash2,
      Share2,
      CloudUpload,
      CloudDownload,
      KeyRound,
      CircleUser,
      LogIn,
      LogOut,
    },
  });
const icon = (name) => `<i data-lucide="${name}"></i>`;
const route = (f) => `${f.from} ${icon("arrow-right")} ${f.to}`;
const sources = (e) =>
  e.sources
    .map(
      (s) =>
        `${escape(s.name)} · record ${escape(s.record)}${s.trip ? " · " + escape(s.trip) : ""}`,
    )
    .join("<br>") || "Entered by hand";
const pending = (group) => group.some((e) => e.status === "pending");

function notify(message) {
  clearTimeout(timer);
  notice.textContent = message;
  timer = setTimeout(() => (notice.textContent = ""), 4800);
}

// Another tab may have saved since this one loaded.
function unchanged() {
  if (
    localStorage.getItem(storageKey) !== saved ||
    localStorage.getItem(plansKey) !== savedPlans
  )
    throw Error("Your log changed in another tab. Reload before editing.");
}

// What this browser holds for a guest, read fresh each time.
function localLog() {
  try {
    return {
      history: JSON.parse(localStorage.getItem(storageKey) ?? "[]"),
      plans: JSON.parse(localStorage.getItem(plansKey) ?? "[]"),
    };
  } catch {
    return { history: [], plans: [] };
  }
}

function tools() {
  document.querySelector('[data-action="help"]').hidden = Boolean(account);
  who.innerHTML = account
    ? `<button class="quiet" data-action="account">${icon("circle-user")} <span>${escape((account.user.name || "Account").split(" ")[0])}</span> <small>${saving ? "Saving…" : gate === "locked" ? "Locked" : stored}</small></button>`
    : providers.length
      ? `<button data-action="signin">${icon("log-in")} Sign in</button>`
      : "";
  icons();
}

async function save(next, message, tab = "log", nextPlans = plans) {
  if (demo) {
    // A sample is never stored anywhere.
  } else if (account) {
    if (saving)
      throw Error("Still saving your last change. Try again in a moment.");
    saving = true;
    tools();
    try {
      account.revision = await writeLog(account, {
        history: next,
        plans: nextPlans,
      });
      stored = "Saved";
    } catch (error) {
      stored = "Not saved";
      throw error;
    } finally {
      saving = false;
      tools();
    }
  } else {
    unchanged();
    const json = JSON.stringify(next);
    // Leave no empty key behind once the last plan is cleared.
    const plansJson = nextPlans.length ? JSON.stringify(nextPlans) : null;
    const put = (key, value) =>
      value === null
        ? localStorage.removeItem(key)
        : localStorage.setItem(key, value);
    // Flights and plans change together or not at all. Put back the
    // old values if either write fails, such as when storage is full.
    try {
      put(storageKey, json);
      put(plansKey, plansJson);
    } catch {
      try {
        put(storageKey, saved);
        put(plansKey, savedPlans);
      } catch {
        throw Error(
          "Your change could not be saved and the earlier copy could not be restored. Reload and check your log before editing.",
        );
      }
      throw Error(
        "Your change could not be saved. Browser storage may be full. Nothing was changed.",
      );
    }
    saved = json;
    savedPlans = plansJson;
  }
  history = next;
  plans = nextPlans;
  selection = { ...initialFilters(), unit: selection.unit };
  view = tab;
  dialog.close();
  render();
  notify(message);
}

// What the backup and share dialogs may do to the page.
const cloud = {
  modal: (...args) => modal(...args),
  icon: (name) => icon(name),
  notify: (message) => notify(message),
  close: () => dialog.close(),
  log: () => ({ history, plans }),
  fresh: () => unchanged(),
  replace: (nextHistory, nextPlans, message) =>
    save(nextHistory, message, "log", nextPlans),
};

// What the sign-in and account dialogs may do to the page.
const member = {
  modal: (...args) => modal(...args),
  icon: (name) => icon(name),
  log: () => ({ history, plans }),
  local: () => localLog(),
  trips: (log) =>
    itinerary(log.history, log.plans, today())
      .map((trip) => trip.name)
      .filter(Boolean)
      .slice(0, 4),
  notify: (message) => notify(message),
  close: () => dialog.close(),
  service: (id) => providers.find((p) => p.id === id)?.name || id,
  mode: () => account.mode ?? null,
  state: () =>
    demo
      ? "sample"
      : account.revision === undefined
        ? "unread"
        : gate || "ready",
  // The first save fixes how the account keeps its trips. It is made at
  // once, with an empty log, so a reload cannot ask the question again.
  async choose(mode, key) {
    if (gate !== "choose") return;
    const chosen = { ...account, mode, key, revision: 0 };
    const revision = await writeLog(chosen, { history: [], plans: [] });
    account = { ...chosen, revision };
    gate = null;
    stored = "Saved";
    dialog.close();
    render();
    notify(
      mode === "private"
        ? "Your account is private. Keep the recovery key safe."
        : "Your account is ready.",
    );
  },
  // The preview showed one guest log. Upload that one or nothing, and
  // remove from the browser only what was uploaded.
  async adopt(next, shown, remove) {
    const same = () => JSON.stringify(localLog()) === JSON.stringify(shown);
    if (member.state() !== "ready")
      throw Error("Exit the sample before adding trips to your account.");
    if (!same())
      throw Error(
        "This browser's trips changed in another tab. Close this and open it again.",
      );
    await save(next.history, "Added to your account.", "log", next.plans);
    if (!remove) return;
    if (same()) {
      localStorage.removeItem(storageKey);
      localStorage.removeItem(plansKey);
    } else
      notify(
        "Added to your account. This browser's trips changed in another tab meanwhile, so they were left here.",
      );
    render();
  },
  // Other tabs in this browser still show the account. Tell them.
  leave() {
    tabs?.postMessage("left");
    location.replace("/");
  },
};

// A change that was refused is dropped when its form closes. What the
// page shows then matches what the account holds.
dialog.addEventListener("close", () => {
  if (stored !== "Not saved") return;
  stored = "Saved";
  tools();
});

// A tab learns that its account is gone from another tab at once, and
// from the server when it is brought back to the front or restored from
// history. A guest tab has nothing private to drop and is left alone.
const tabs = window.BroadcastChannel
  ? new BroadcastChannel("jaunty.account")
  : null;
if (tabs) tabs.onmessage = () => account && location.replace("/");
async function recheck() {
  if (!account || saving || document.visibilityState !== "visible") return;
  let now;
  try {
    now = await current();
  } catch {
    return;
  }
  if (account && now.user?.id !== account.user.id) location.replace("/");
}
document.addEventListener("visibilitychange", recheck);
window.addEventListener("pageshow", (event) => event.persisted && recheck());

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
  <button data-action="add-plan">${icon("calendar-plus")} Add a plan</button>
  <button data-action="import">${icon("upload")} Import trips</button></div>`;
}

function welcome() {
  return `${waiting()}<section class="hero">
  <div class="intro">
    <h1>Where have<br>you <em>flown?</em></h1>
    <p>Keep each trip in one place, map the flights you took and see your reach and estimated carbon footprint.</p>
    ${actions()}
  </div>
  <img class="art" src="/lisbon.svg" alt="An airliner over the rooftops of Lisbon and the Tagus at sunset">
  </section>
  <section class="switch">
    ${icon("upload")}
    <div><h2>Already keep a log elsewhere?</h2><p>Bring a Flighty export, a TripIt export or a plain CSV. Jaunty reads the file in this browser, asks which flights you took and leaves the original untouched.</p></div>
    <div class="buttons"><button data-action="import">Choose a file ${icon("arrow-right")}</button>${account ? "" : `<button class="quiet" data-action="backup">${icon("key-round")} Open a backup</button>`}</div>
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

// Trips a guest saved in this browser before signing in.
function waiting() {
  if (!account || demo) return "";
  const local = localLog();
  return local.history.length || local.plans.length
    ? `<button class="banner" data-action="bring"><span>${icon("cloud-upload")} This browser holds trips from before you signed in</span> Add to my account ${icon("arrow-right")}</button>`
    : "";
}

const planIcons = {
  stay: "bed-double",
  car: "car",
  rail: "train-front",
  activity: "ticket",
  other: "map-pin",
};
const moments = {
  stay: ["Check in", "Check out"],
  car: ["Pick up", "Return"],
};
function item(i) {
  if (i.type === "flight") {
    const f = i.flight;
    return `<button class="leg" data-action="${i.booked ? "review" : "edit"}" data-id="${i.id}"><span><strong>${route(f)}</strong><small>${[i.booked ? "Booked, not yet confirmed" : "", f.time, f.number].filter(Boolean).join(" · ") || "Flight"}</small></span>${icon("pencil")}</button>`;
  }
  const p = i.plan;
  const label = moments[p.kind]?.[i.moment === "end" ? 1 : 0];
  const ends =
    i.moment === "start" && p.end === p.start && p.endTime
      ? "until " + p.endTime
      : "";
  return `<button class="leg plan" data-action="plan" data-id="${i.id}"><span><strong>${icon(planIcons[p.kind])} ${escape(p.title)}</strong><small>${[label || (i.moment === "end" ? "Ends" : kinds[p.kind]), i.time, ends, escape(p.place)].filter(Boolean).join(" · ")}</small></span>${icon("pencil")}</button>`;
}

function log(summary, groups) {
  const { flown, codes } = summary;
  const open = groups.filter(pending);
  const trips = itinerary(history, plans, today());
  const together = eligibleFlights(history, today()).length;
  const badge = { now: "Now", upcoming: "Upcoming" };
  return `${waiting()}${open.length ? `<button class="banner" data-action="review" data-id="${open[0][0].id}"><span>${icon("file-text")} ${count(open.length, "route")} to review</span> Review now ${icon("arrow-right")}</button>` : ""}
  ${together > 1 ? `<button class="banner" data-action="bulk"><span>${icon("check")} ${count(together, "past flight")} can be confirmed together</span> Review together ${icon("arrow-right")}</button>` : ""}
  <section class="dashboard"><div><h2>Trips</h2>
  ${!trips.length ? "<p>Confirmed flights and your plans will appear here. Only flights you mark as flown count toward your recap.</p>" : ""}
  ${trips
    .map(
      (
        trip,
      ) => `<article class="trip">${demo || account?.mode === "private" ? "" : `<button class="quiet square share" data-action="share" data-trip="${escape(trip.name)}" aria-label="Share ${escape(trip.name) || "ungrouped items"}">${icon("share-2")}</button>`}<h3><span>${escape(trip.name) || "Ungrouped"}${badge[trip.when] ? ` <b class="when ${trip.when}">${badge[trip.when]}</b>` : ""}</span> <small>${[rangeLabel(trip.start, trip.end), trip.flights ? count(trip.flights, "flight") : "", trip.plans ? count(trip.plans, "plan") : ""].filter(Boolean).join(" · ")}</small></h3>
    ${trip.days.map((day) => `<h4>${dayLabel(day.date)}</h4>${day.items.map(item).join("")}`).join("")}</article>`,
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
  if (account && gate && !demo) {
    app.innerHTML =
      gate === "choose" ? choiceScreen(icon) : lockedScreen(icon, account.user);
    return tools();
  }
  const groups = reviewGroups(history);
  const summary = recap(history);
  app.innerHTML =
    history.length || plans.length
      ? `
  ${demo ? `<div class="sample row"><b>${demo === "diary" ? "Sample log" : "Sample trip"} · Unsaved</b><div class="buttons">${demo === "lisbon" ? `<button data-action="replay">${icon("rotate-ccw")} Reimport sample</button>` : ""}<button data-action="exit">Exit sample</button></div></div>` : ""}
  <div class="row title"><h1>Trips and flights</h1>${demo ? "" : actions()}</div>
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
  ${demo === "lisbon" && view === "log" ? statusCard() : ""}
  ${view === "log" ? log(summary, groups) : view === "records" ? records(groups) : view === "footprint" ? explore(summary, selection) : poster(summary)}
  `
      : welcome();
  tools();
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
      return save(next, entry ? "Flight updated." : "Flight added.");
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

function editPlan(entry) {
  const p = entry?.plan || {};
  const field = (name, label, type = "text", extra = "") =>
    `<label>${label}<input name="${name}" type="${type}" value="${escape(p[name] || "")}" ${extra}></label>`;
  modal(
    entry ? "Edit plan" : "Add a plan",
    `
    <p>${entry ? "Update this plan or take it off the trip." : "Add a stay, a car, a train or anything else on the trip. Only a name and start date are required."}</p>
    <div class="pair"><label>Type<select name="kind">${Object.entries(kinds)
      .map(
        ([id, name]) =>
          `<option value="${id}" ${id === p.kind ? "selected" : ""}>${name}</option>`,
      )
      .join(
        "",
      )}</select></label>${field("title", "Name", "text", 'required maxlength="120" placeholder="Casa do Miradouro"')}</div>
    ${field("place", "Place or address", "text", 'maxlength="160" placeholder="Alfama, Lisbon"')}
    <div class="pair">${field("start", "Starts", "date", "required")}${field("startTime", "Local time", "time")}</div>
    <div class="pair">${field("end", "Ends", "date")}${field("endTime", "Local time", "time")}</div>
    ${field("reference", "Booking reference", "text", 'maxlength="40" autocomplete="off"')}
    ${field("trip", "Trip name", "text", 'placeholder="Lisbon weekend" maxlength="80" list="trips"')}${tripOptions()}
    <label>Notes<textarea name="notes" maxlength="2000" rows="3">${escape(p.notes || "")}</textarea></label>
    <div class="buttons"><button class="primary" type="submit">${icon("check")} ${entry ? "Save changes" : "Add to trip"}</button>
    ${entry ? `<button type="button" data-action="remove-plan" data-id="${entry.id}">${icon("trash-2")} Remove</button>` : ""}</div>`,
    (fields) => {
      const input = Object.fromEntries(fields);
      const next = entry
        ? plans.map((e) => (e === entry ? { ...e, plan: plan(input) } : e))
        : [...plans, manualPlan(input)];
      return save(
        history,
        entry ? "Plan updated." : "Plan added.",
        "log",
        next,
      );
    },
  );
}

// A plan that came from a file stays as removed evidence so a reimport
// cannot bring it back. One entered by hand has nothing to keep.
function removePlan(entry) {
  return save(
    history,
    "Plan removed.",
    "log",
    entry.sources.length
      ? plans.map((e) => (e === entry ? { ...e, status: "removed" } : e))
      : plans.filter((e) => e !== entry),
  );
}

function tripOptions() {
  return `<datalist id="trips">${[
    ...new Set([
      ...recap(history).trips.keys(),
      ...plans.filter((e) => e.status === "kept").map((e) => e.plan.trip),
    ]),
  ]
    .filter(Boolean)
    .map((t) => `<option value="${escape(t)}"></option>`)
    .join("")}</datalist>`;
}

// A long history arrives as hundreds of bookings. Offer the plain past
// ones in one list and leave anything ambiguous to its own review.
function bulk() {
  modal("Review past flights", bulkView(history, today()), (fields) =>
    save(
      confirmFlights(history, fields.getAll("flown"), today()),
      "Flights confirmed.",
    ),
  );
  bindBulk(dialog.querySelector("form"));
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

async function addRecords(rows, planRows = []) {
  const next = importRecords(history, rows);
  const nextPlans = planRows.length ? importPlans(plans, planRows) : plans;
  const added = next.slice(history.length);
  const tally = (after, before) =>
    after.reduce(
      (n, e, i) => n + e.sources.length - (before[i]?.sources.length || 0),
      0,
    );
  const newSources = tally(next, history);
  const newPlans = tally(nextPlans, plans);
  await save(
    next,
    newSources || newPlans
      ? [
          newSources ? count(newSources, "source record") : "",
          newPlans ? count(newPlans, "plan") : "",
        ]
          .filter(Boolean)
          .join(" and ") + " added."
      : "Already imported. Your choices are unchanged.",
    "log",
    nextPlans,
  );
  const eligible = eligibleFlights(history, today());
  if (eligible.length > 1 && eligible.some((e) => added.includes(e)))
    return bulk();
  const group = reviewGroups(history).find((group) =>
    group.some((e) => added.includes(e) && e.status === "pending"),
  );
  if (group) review(group);
}

function importFiles() {
  modal(
    "Import trips",
    `
    <p>Choose one or more files. Jaunty reads them in this browser and asks which flights you took before any count.</p>
    <ul class="formats"><li><b>Flighty</b> CSV export, as downloaded</li><li><b>TripIt</b> calendar file (.ics), or an export made with TripWaffle's exporter</li><li><b>Booking emails</b> saved as .eml or .txt</li><li><b>Any CSV</b> with <b>from,to</b> airport codes and optional date, time, number, trip and status columns</li></ul>
    <label>Files<input type="file" accept=".csv,.json,.ics,.eml,.txt,text/csv,application/json,text/calendar,message/rfc822,text/plain" name="files" multiple></label>
    <label>Or paste flight lines from a booking message<textarea name="text" rows="3" placeholder="JT207 LHR to LIS 2025-06-12 13:45"></textarea></label>
    <button class="primary" type="submit">Import for review</button>`,
    async (fields) => {
      // An empty file input still submits one nameless, empty file.
      const files = fields.getAll("files").filter((file) => file.name);
      const pasted = fields.get("text").trim();
      if (!files.length && !pasted)
        throw Error("Choose a file or paste a flight line.");
      const parsed = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          ...parseImport(file.name, await file.text()),
        })),
      );
      if (pasted)
        parsed.push({
          name: "Pasted text",
          ...parseImport("confirmation.txt", pasted),
        });
      if (
        !dialog.open ||
        dialog.querySelector("input[type=file]")?.files[0] !== files[0]
      )
        return;
      const accept = () =>
        addRecords(
          parsed.flatMap((p) => p.records),
          parsed.flatMap((p) => p.plans),
        );
      if (!parsed.some((p) => p.warnings.length)) return accept();
      // Nothing is saved until the traveler has read what was left out.
      modal(
        "Check before importing",
        `<p>Some items need a look. Nothing has been imported yet.</p>
        ${parsed
          .map(
            (
              p,
            ) => `<div class="found"><b>${escape(p.name)}</b><small>${escape(p.format)} · ${count(p.records.length, "flight")} · ${count(p.plans.length, "plan")}</small>
        ${p.warnings.length ? `<ul>${p.warnings.map((w) => `<li>${escape(w)}</li>`).join("")}</ul>` : ""}</div>`,
          )
          .join("")}
        <div class="buttons"><button class="primary" type="submit">Import anyway</button><button type="button" data-action="close">Cancel</button></div>`,
        accept,
      );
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
    `<p>Jaunty saves your flights, plans, decisions and source filenames in this browser on this device. Anyone using this browser profile can see them. Clearing site data removes them.</p>
  <p>Nothing leaves this device unless you make a backup, which is encrypted before it is sent, share a trip, which sends only the items you choose, or sign in and add your trips to an account.</p>
  <p>The sample runs separately and disappears when you exit. No account is needed.</p>
  <p>Export CSV saves your confirmed flights and trip names. It leaves out source records and decisions. Print your recap to share just the map, airports and counts.</p>
  <small>Airport names, coordinates and regions adapted from <a href="https://airportdata.dev/" rel="noreferrer">Airport Data JS by Aashish Vivekanand</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a>).</small>
  ${demo || !providers.length ? "" : `<button data-action="signin" type="button">${icon("log-in")} Sign in to open your trips anywhere</button>`}
  ${demo ? "" : `<button data-action="backup" type="button">${icon("cloud-upload")} Back up or move to another device</button>${hasKey() ? `<button data-action="shared" type="button">${icon("share-2")} Shared links</button>` : ""}`}
  ${(history.length || plans.length) && !demo ? '<button data-action="clear" type="button">Clear local history…</button>' : ""}`,
  );
}

// The recovery key opens what the server sent, here and nowhere else.
app.addEventListener("submit", async (event) => {
  const form = event.target.closest('[data-form="unlock"]');
  if (!form || gate !== "locked") return;
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const key = new FormData(form).get("key").trim().toLowerCase();
    ({ history, plans } = await unlock(account.user, key, account.sealed));
    account.key = key;
    gate = null;
    stored = "Saved";
    render();
  } catch (error) {
    form.querySelector(".error").textContent = error.message;
    button.disabled = false;
  }
});

app.addEventListener("change", (event) => {
  const key = event.target.dataset.filter;
  if (!key) return;
  selection[key] = event.target.value;
  app.querySelector(".results").innerHTML = results(recap(history), selection);
});

// Saving to an account can fail after the click has returned.
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  try {
    await act(button);
  } catch (error) {
    const slot = dialog.open && dialog.querySelector(".error");
    if (slot) slot.textContent = error.message;
    else notify(error.message);
  }
});

function act(button) {
  const { action, id } = button.dataset;
  switch (action) {
    case "add":
      return edit();
    case "signin":
      return signIn(member, providers);
    case "account":
      return manage(member, account.user);
    case "mode":
      return button.dataset.mode === "private"
        ? choosePrivate(member, account.user)
        : member.choose("standard");
    case "show-key":
      return showKey(member, account.key);
    case "bring":
      if (member.state() !== "ready") return;
      return bring(member, account.user);
    case "backup":
      return backup(cloud);
    case "shared":
      return account ? accountLinks(member, account.user) : sharedLinks(cloud);
    case "copy":
      return copy(button, notify);
    case "share": {
      const trip = itinerary(history, plans, today()).find(
        (trip) => trip.name === button.dataset.trip,
      );
      return account
        ? shareFromAccount(member, account.user, trip)
        : shareTrip(cloud, trip);
    }
    case "bulk":
      return bulk();
    case "next-status":
      return advanceStatus(button);
    case "add-plan":
      return editPlan();
    case "plan":
      return editPlan(plans.find((e) => e.id === id));
    case "remove-plan":
      return removePlan(plans.find((e) => e.id === id));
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
        `<p>This removes all flights, plans, bookings and decisions from this browser. This cannot be undone.</p><button type="submit">Clear everything</button>`,
        () => save([], "Local history cleared.", "log", []),
      );
    case "import":
      return importFiles();
    case "diary":
      demo = "diary";
      history = sampleHistory();
      plans = samplePlans();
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
}

// The header is in the page before this module runs, and the airport
// directory can hold the module back. A click in that gap had no
// listener and was lost, so the button starts disabled.
document.querySelector('[data-action="help"]').disabled = false;

// Sign-in sends the traveler back here, with a mark if it did not finish.
const failed = new URLSearchParams(location.search).get("auth") === "failed";
if (failed) window.history.replaceState(null, "", location.pathname);

let opened = { user: null, providers: [] };
let busy = "";
try {
  opened = await session();
} catch (error) {
  busy = error.message;
  opened.status = error.status;
}
providers = opened.providers;
if (busy) {
  // Showing a guest page here would tell a signed-in traveler that
  // their trips are gone.
  app.textContent =
    "Jaunty could not check whether you are signed in. " +
    (opened.status === 429 ? "There were too many requests. " : "") +
    "Wait a moment and reload. Nothing has changed.";
} else if (opened.user) {
  // An account never falls back to the guest log, which may be another
  // person's on a shared computer.
  account = { user: opened.user };
  tools();
  try {
    const { mode, revision, sealed, ...log } = await readLog(opened.user);
    account = { ...account, mode, revision, sealed };
    if (mode === "private") gate = "locked";
    else if (mode === null) gate = "choose";
    else {
      stored = "Saved";
      ({ history, plans } = log);
    }
    render();
  } catch (error) {
    app.textContent =
      "Could not open the trips in your account. Reload to try again. " +
      error.message;
  }
} else {
  try {
    saved = localStorage.getItem(storageKey);
    history = JSON.parse(saved ?? "[]");
    savedPlans = localStorage.getItem(plansKey);
    plans = JSON.parse(savedPlans ?? "[]");
    render();
  } catch (error) {
    app.textContent =
      "Could not open your local log. Check browser storage access and reload. No data has been changed.";
    console.error(error);
  }
}
if (failed) notify("Sign-in did not finish. Nothing has changed. Try again.");
