import { escape, count, dayLabel } from "./format.js";
import { publicItems, copyField } from "./cloud.js";
import { newKey, sealLog, openLog } from "./sync.js";

const unreachable =
  "Jaunty could not reach its server. Check your connection and try again.";
const messages = {
  400: "Jaunty's server did not accept these trips. Nothing was saved.",
  401: "You are signed out. Reload the page and sign in again. Nothing was saved.",
  403: "This tab belongs to a different account. Reload the page before editing.",
  409: "Your trips changed on another device or tab. Reload to see the latest before editing. Nothing was saved.",
  413: "Your log is larger than an account can hold. Nothing was saved.",
  429: "Too many requests. Wait a minute and try again.",
};

// Every request after the first names the account this tab opened. The
// server refuses it once another tab has signed in as somebody else, so
// one person's trips are never saved into another's account.
async function request(
  path,
  { method = "GET", user, data, refusals, write } = {},
) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(user ? { "X-Jaunty-User": user.id } : {}),
        ...(write ? { "X-Jaunty-Write": write } : {}),
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
    });
  } catch {
    throw Error(unreachable);
  }
  if (!response.ok)
    throw Object.assign(
      Error(
        refusals?.[response.status] || messages[response.status] || unreachable,
      ),
      { status: response.status },
    );
  if (response.status === 204) return null;
  // A static host answers any path with the page itself.
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw Object.assign(Error(unreachable), { absent: true });
  return response.json();
}

const lists = ({ history, plans }) => {
  if (!Array.isArray(history) || !Array.isArray(plans))
    throw Error("Your saved trips could not be read. Nothing has changed.");
  return { history, plans };
};

// Who is signed in and which sign-in services this site offers. A site
// with no account service has guests only. A service that fails or
// refuses is not the same as signed out, so that is an error.
export async function session() {
  try {
    return await current();
  } catch (error) {
    if (error.absent || error.status === 404)
      return { user: null, providers: [] };
    throw error;
  }
}

// The same question for a page that is already open. No answer is not
// the same as signed out, so this one fails instead of guessing.
export async function current() {
  const { user, providers } = await request("/api/session");
  return {
    user: user && typeof user.id === "string" ? user : null,
    providers: Array.isArray(providers) ? providers : [],
  };
}

// An account keeps its trips one of two ways, chosen once. Standard is
// readable by the service. Private is sealed in this browser with a
// recovery key the server never receives, and arrives here still sealed.
// An account that has not chosen has mode null and nothing saved.
export async function readLog(user) {
  const { mode, revision, ...log } = await request("/api/log", { user });
  if (mode === "private") {
    if (typeof log.ciphertext !== "string") lists({});
    return { mode, revision, sealed: log.ciphertext };
  }
  // Readable trips are only ever accepted from, or sent to, an account
  // that says it is Standard or has yet to choose. Anything else, such
  // as an older server that states no mode, is refused.
  if (mode !== "standard" && mode !== null) lists({});
  return { mode, revision, ...lists(log) };
}

// A wrong key and a tab that changed accounts are both refused with 403.
const privateRefusals = {
  403: "Jaunty refused this save. The recovery key may not match this account, or this tab may belong to a different one. Reload the page before editing. Nothing was saved.",
};

// Sealing happens here so nothing readable is ever handed to a request
// for a private account.
export async function writeLog({ user, revision, mode, key }, log) {
  if (mode !== "standard" && mode !== "private")
    throw Error("Choose how Jaunty keeps your trips first. Nothing was saved.");
  let data = { mode, revision, ...lists(log) };
  let write;
  if (mode === "private") {
    const sealed = await sealLog(key, user.id, lists(log));
    data = { mode, revision, ciphertext: sealed.ciphertext };
    write = sealed.writeToken;
  }
  const saved = await request("/api/log", {
    method: "PUT",
    user,
    data,
    write,
    refusals: write && privateRefusals,
  });
  return saved.revision;
}

export const unlock = (user, key, sealed) => openLog(key, user.id, sealed);

// The two screens that stand in for the trips until an account has
// chosen how to keep them, or until a private one is unlocked.
export function choiceScreen(icon) {
  return `<section class="gate">
  <h1>How should Jaunty keep your trips?</h1>
  <p>Choose once for this account. Trips already in this browser stay here until you add them, whichever you pick.</p>
  <div class="modes">
    <div class="mode"><h2>${icon("cloud-upload")} Standard</h2>
      <p>Sign in on any device and your trips are there.</p>
      <ul><li>Jaunty's service can read your trips, including notes and booking references.</li><li>Nothing to remember beyond your sign-in.</li><li>You can share a trip as a page and a calendar feed.</li></ul>
      <button data-action="mode" data-mode="standard">Use Standard</button></div>
    <div class="mode"><h2>${icon("lock-keyhole")} Private</h2>
      <p>Your trips are encrypted in your browser before they are saved. Jaunty stores them and cannot read them.</p>
      <ul><li>You enter a recovery key on each device, and again each time you reload.</li><li>Lose the key and the trips are gone. Nobody can reset it, and signing in again does not unlock them.</li><li>No shared trip links from a private account for now.</li></ul>
      <button data-action="mode" data-mode="private">Use Private</button></div>
  </div>
  <p>Either way Jaunty knows who you are, when you save and how much you store. The choice stays with the account. To change it you delete the account and start again.</p>
  <p>Private relies on this site sending your browser the code it claims to. It protects your trips from anyone reading Jaunty's database. It cannot protect them from a site that has been tampered with.</p>
  </section>`;
}

const who = (user) =>
  `<input class="aside" name="username" autocomplete="username" readonly tabindex="-1" aria-hidden="true" value="${escape(user.email || user.name || "Jaunty")}">`;

export function lockedScreen(icon, user) {
  return `<section class="gate">
  <h1>${icon("lock-keyhole")} Your trips are locked</h1>
  <p>This account is private. Enter your recovery key to unlock your trips in this browser. It is asked for again after each reload.</p>
  <form data-form="unlock">${who(user)}
    <label>Recovery key<input type="password" name="key" required autocomplete="current-password" spellcheck="false" autocapitalize="off"></label>
    <button class="primary" type="submit">Unlock</button>
    <p class="error" role="alert"></p>
  </form>
  <p>Lost the key? Jaunty cannot read these trips or recover the key. You can delete the account from the account page and start again.</p>
  </section>`;
}

// Nothing is saved as private until the traveler has shown they kept
// the key, since no one can give it back to them.
export function choosePrivate(app, user) {
  const key = newKey();
  app.modal(
    "Save your recovery key",
    `<p>This key is the only way to unlock a private account. Keep it in a password manager. Jaunty never receives it and cannot show it to you again once you close this page.</p>
    ${copyField("Recovery key", key)}
    ${who(user)}
    <label>Paste the key here to confirm you have saved it<input type="password" name="key" required autocomplete="new-password" spellcheck="false" autocapitalize="off"></label>
    <div class="buttons"><button class="primary" type="submit">Keep my trips private</button><button type="button" data-action="close">Go back</button></div>`,
    async (fields) => {
      if (fields.get("key").trim().toLowerCase() !== key)
        throw Error(
          "That does not match the key above. Copy it and paste it here.",
        );
      await app.choose("private", key);
    },
  );
}

export function showKey(app, key) {
  app.modal(
    "Your recovery key",
    `<p>Enter this key to unlock your trips on another device. Anyone who has it and can sign in as you can read them.</p>
    ${copyField("Recovery key", key)}
    <button class="primary" type="button" data-action="close">Done</button>`,
  );
}

// Add what a browser holds to what an account holds. A booking both know
// keeps the account's decision and gains any source only the browser saw.
// Nothing in the account is removed or reordered.
export function combine(account, local) {
  const merge = (kept, extra) => {
    const next = structuredClone(kept);
    const ids = new Set(next.map((entry) => entry.id));
    const byKey = new Map(
      next.filter((entry) => entry.key).map((entry) => [entry.key, entry]),
    );
    for (const entry of extra) {
      const match = entry.key && byKey.get(entry.key);
      if (match) {
        for (const source of entry.sources)
          if (
            !match.sources.some(
              (s) =>
                s.name === source.name &&
                s.record === source.record &&
                s.trip === source.trip,
            )
          )
            match.sources.push(structuredClone(source));
      } else if (!ids.has(entry.id)) {
        const copy = structuredClone(entry);
        next.push(copy);
        ids.add(copy.id);
        if (copy.key) byKey.set(copy.key, copy);
      }
    }
    return next;
  };
  return {
    history: merge(account.history, local.history),
    plans: merge(account.plans, local.plans),
  };
}

// An account shares one trip at a time, as a page and a calendar feed.
// The server keeps only the chosen items, so which trip they came from
// is remembered here for as long as the page stays open.
let sharedTrip = null;
const linksTo = ({ token }) => {
  if (!token) return null;
  const url = new URL("/trip/" + token, location.origin).href;
  return { url, calendar: url + ".ics" };
};
const tokenOf = (links) => links.url.slice(links.url.lastIndexOf("/") + 1);
const shareRefusals = {
  400: "Check your itinerary dates, times and titles before trying again.",
  409: "What your account shares changed on another device. Close this and open it again.",
};
const shareRequest = (user, method, data) =>
  request("/api/account/share", {
    user,
    method,
    data,
    refusals: shareRefusals,
  });
const sharedNow = async (user) => linksTo(await shareRequest(user));
const sharedName = (links) =>
  sharedTrip?.url === links.url
    ? escape(sharedTrip.name) || "ungrouped items"
    : "another trip";

function showLinks(app, user, links) {
  app.modal(
    "Shared itinerary",
    `<p>Anyone with these links can see the items chosen for <b>${sharedName(links)}</b>, and nothing else from your account.</p>
    ${copyField("Page", links.url)}
    ${copyField("Calendar feed", links.calendar)}
    <div class="buttons"><button class="primary" type="button" data-action="close">Done</button><button type="submit">Stop sharing</button></div>`,
    async () => {
      await shareRequest(user, "DELETE", { current: tokenOf(links) });
      app.close();
      app.notify("Sharing stopped. The old links no longer work.");
    },
  );
}

export async function accountLinks(app, user) {
  const links = await sharedNow(user);
  if (!links) return app.notify("Nothing is shared from your account.");
  showLinks(app, user, links);
}

export async function shareFromAccount(app, user, trip) {
  const live = await sharedNow(user);
  const items = publicItems(trip);
  const other =
    live && sharedTrip?.url === live.url && sharedTrip.name !== trip.name;
  const unknown = live && sharedTrip?.url !== live.url;
  app.modal(
    "Share this trip",
    `<p>Choose what a person with the link will see. Your trip name, places, booking references, notes and source files stay private.</p>
    ${
      items.length
        ? items
            .map(
              (item) =>
                `<label class="option"><input type="checkbox" name="item" value="${escape(item.id)}" ${item.booked ? "" : "checked"}>
      <span><b>${escape(item.title)}</b><small>${[dayLabel(item.date), item.time, item.booked ? "Not yet confirmed" : ""].filter(Boolean).join(" · ")}</small></span></label>`,
            )
            .join("")
        : "<p><b>Nothing here has a date yet.</b> Add dates to share this trip.</p>"
    }
    ${other || unknown ? `<p class="caution">Your account already shares <b>${sharedName(live)}</b>. People who have its links will see ${unknown ? "what you choose here" : "this trip"} instead.</p>` : ""}
    <div class="buttons">${items.length ? `<button class="primary" type="submit" value="share">${!live ? "Create link" : other || unknown ? "Replace shared trip" : "Update shared link"}</button>` : ""}
    ${live ? '<button type="submit" value="links">Show current links</button>' : ""}</div>`,
    async (fields, submit) => {
      if (submit.value === "links") return showLinks(app, user, live);
      const chosen = publicItems(trip, fields.getAll("item")).map(
        ({ id, title, date, time }) => ({ id, title, date, time }),
      );
      if (!chosen.length) throw Error("Choose at least one item to share.");
      const made = linksTo(
        await shareRequest(user, "PUT", {
          current: live ? tokenOf(live) : null,
          items: chosen,
        }),
      );
      sharedTrip = { url: made.url, name: trip.name };
      showLinks(app, user, made);
    },
  );
}

const label = (user) => escape(user.name || user.email || "Your account");
const size = (log) =>
  `${count(log.history.length, "flight record")} and ${count(log.plans.length, "plan")}`;

export function signIn(app, providers) {
  app.modal(
    "Sign in to Jaunty",
    `<p>Sign in to keep your trips in an account and open them on any phone or computer.</p>
    <div class="providers">${providers
      .map(
        (p) =>
          `<a class="provider" href="/auth/${encodeURIComponent(p.id)}/start">Continue with ${escape(p.name)}</a>`,
      )
      .join("")}</div>
    <p>After signing in you choose once how the account keeps its trips. <b>Standard</b> stores them on Jaunty's server where the service can read them. <b>Private</b> encrypts them in your browser with a recovery key that only you hold, so Jaunty stores them and cannot read them, and nobody can recover a lost key.</p>
    <p>The sign-in service tells Jaunty an account identifier and your name, and Google adds your email address. Jaunty never asks for your mail, contacts, servers or messages.</p>
    <p>Signing in leaves the trips already in this browser where they are until you choose to add them to your account.</p>
    <button type="button" data-action="close">Not now</button>`,
  );
}

// Offered only to someone signed in whose browser still holds a guest log.
export function bring(app, user) {
  const local = app.local();
  const mine = app.log();
  const empty = !mine.history.length && !mine.plans.length;
  const names = app.trips(local);
  app.modal(
    "Add this browser's trips to your account?",
    `<p>This browser holds <b>${size(local)}</b> from before you signed in${names.length ? ", including " + names.map((n) => `<b>${escape(n)}</b>`).join(", ") : ""}.</p>
    <p>${empty ? "Your account has no trips yet." : `Your account already holds ${size(mine)}. Nothing there is removed. Where both hold the same booking, the account's decision stays.`} They will be stored on Jaunty's server as part of <b>${label(user)}</b>.</p>
    <label class="option"><input type="checkbox" name="remove" checked><span><b>Remove them from this browser afterwards</b><small>Leave this ticked on a shared computer.</small></span></label>
    <div class="buttons"><button class="primary" type="submit">Add to my account</button><button type="button" data-action="close">Leave them here</button></div>`,
    (fields) =>
      app.adopt(combine(mine, local), local, fields.get("remove") === "on"),
  );
}

export function manage(app, user) {
  const local = app.local();
  const held = local.history.length || local.plans.length;
  // What the page shows may be a sample, or nothing if the account's
  // trips could not be read. Neither may be downloaded as the account's
  // data, and nothing may be added or deleted from there.
  const state = app.state();
  const mode = app.mode();
  // A locked or undecided account can still be deleted, since a lost
  // key leaves no other way out.
  const removable = ["ready", "locked", "choose"].includes(state);
  app.modal(
    "Your account",
    `<p>Signed in as <b>${label(user)}</b>${user.name && user.email ? " · " + escape(user.email) : ""}${user.provider ? " with " + escape(app.service(user.provider)) : ""}.</p>
    ${
      mode === "private"
        ? "<p><b>Private account.</b> Your flights, plans, decisions and source filenames are encrypted in this browser with your recovery key before each save. Jaunty stores them and cannot read them, and cannot recover the key. Sharing a trip is not available.</p>"
        : mode === "standard"
          ? "<p><b>Standard account.</b> Your flights, plans, decisions and source filenames are stored on Jaunty's server, where the service can read them, and each change is saved as you make it.</p>"
          : state === "choose"
            ? "<p>You have not yet chosen how Jaunty keeps your trips, and nothing is stored.</p>"
            : ""
    }
    <p>${
      mode === "private"
        ? "When you sign out, Jaunty clears your trips and the recovery key from this page and keeps neither in this browser. A password manager that saved the key still has it, and a file from Download my data is readable and stays where you saved it."
        : "After you sign out, this browser keeps nothing from your account."
    }</p>
    ${state === "sample" ? '<p class="caution">Exit the sample to download your data, add trips from this browser or delete your account.</p>' : ""}
    ${state === "unread" ? '<p class="caution">Your trips could not be read, so there is nothing to download yet. Reload to try again.</p>' : ""}
    ${state === "locked" ? '<p class="caution">Your trips are locked. Unlock them with your recovery key to download or add to them.</p>' : ""}
    ${held && state === "ready" ? `<p class="caution">This browser also holds ${size(local)} from before you signed in.</p><button type="button" data-action="bring">${app.icon("cloud-upload")} Add them to my account…</button>` : ""}
    ${state === "ready" && mode === "standard" ? `<button type="button" data-action="shared">${app.icon("share-2")} Shared links</button>` : ""}
    ${state === "ready" && mode === "private" ? `<button type="button" data-action="show-key">${app.icon("key-round")} Show recovery key</button>` : ""}
    <div class="buttons"><button type="submit" value="out">${app.icon("log-out")} Sign out</button>
    <button type="submit" value="everywhere">Sign out on every device</button></div>
    <div class="buttons">${state === "ready" ? `<button type="submit" value="download">${app.icon("download")} Download my data</button>` : ""}
    ${removable ? '<button type="submit" value="delete">Delete account…</button>' : ""}</div>
    <small>Airport names, coordinates and regions adapted from <a href="https://airportdata.dev/" rel="noreferrer">Airport Data JS by Aashish Vivekanand</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a>).</small>`,
    async (fields, submit) => {
      switch (submit.value) {
        case "out":
        case "everywhere":
          await request(
            submit.value === "out" ? "/auth/signout" : "/auth/signout-all",
            { method: "POST", user, data: {} },
          );
          return app.leave();
        case "download": {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob(
              [
                JSON.stringify(
                  { exported: new Date().toISOString(), ...app.log() },
                  null,
                  2,
                ),
              ],
              { type: "application/json" },
            ),
          );
          a.download = "jaunty-account.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          return;
        }
        case "delete":
          return app.modal(
            "Delete your account?",
            `<p>This removes your account's trips, the links shared from your account and your sign-in from Jaunty's server. It cannot be undone. Download your data first if you want to keep a copy.</p>
            <p>A backup made with an access key, and a link shared before you signed in, are separate. They stay until you delete them with that key.</p>
            <div class="buttons"><button type="submit">Delete account and trips</button><button type="button" data-action="close">Keep my account</button></div>`,
            async () => {
              await request("/api/account", {
                method: "DELETE",
                user,
                data: {},
              });
              app.leave();
            },
          );
      }
    },
  );
}
