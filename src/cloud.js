import {
  newKey,
  save,
  load,
  erase,
  share,
  revoke,
  currentShare,
} from "./sync.js";
import { escape, count, dayLabel } from "./format.js";

// The access key, the version of the last backup made with it and the
// trip being shared. Kept apart from the log so clearing one leaves the
// other usable.
const stateKey = "jaunty.sync.v1";
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(stateKey)) || {};
  } catch {
    return {};
  }
};
const write = (state) =>
  Object.keys(state).length
    ? localStorage.setItem(stateKey, JSON.stringify(state))
    : localStorage.removeItem(stateKey);
const when = (iso) =>
  new Date(iso).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const copyField = (label, value) =>
  `<label>${label}<span class="copy"><input readonly value="${escape(value)}"><button type="button" data-action="copy" data-value="${escape(value)}">Copy</button></span></label>`;

export const hasKey = () => Boolean(read().key);

export async function copy(button, notify) {
  try {
    await navigator.clipboard.writeText(button.dataset.value);
    notify("Copied.");
  } catch {
    notify("Select the text and copy it by hand.");
  }
}

// A dialog may sit open while another tab edits the log, makes a backup
// or shares a trip. Refuse to act on what this tab only remembers.
function guard(app, shown) {
  app.fresh();
  if (JSON.stringify(read()) !== JSON.stringify(shown))
    throw Error(
      "Backup or sharing changed in another tab. Close this and open it again.",
    );
}

// A request takes time, and storage may have moved on when it returns.
// Apply only what the request settled to whatever is stored now, and only
// while the same key is in use. The key is never removed here. It may be
// the one handle on a link or a backup that another tab is creating.
function merge(key, change) {
  const now = read();
  if (now.key !== key)
    throw Error(
      "The access key on this device changed in another tab. Close this and open it again.",
    );
  const next = change(now);
  write(next);
  return next;
}

// The server is the authority on what is shared. A device that opened a
// backup, or a tab that fell behind, learns of live links here.
async function reconcile(state) {
  if (!state.key) return state;
  const live = await currentShare(state.key);
  const now = read();
  // Another tab changed the key or recorded a share while this waited.
  // Its record is newer than the answer, so leave it.
  if (
    now.key !== state.key ||
    JSON.stringify(now.shared) !== JSON.stringify(state.shared)
  )
    return now;
  const { shared, ...rest } = now;
  const next = !live
    ? rest
    : shared?.url === live.url
      ? now
      : { ...rest, shared: { trip: null, ...live } };
  if (next !== now) write(next);
  return next;
}
const sharedName = (shared) =>
  shared.trip === null
    ? "another trip"
    : escape(shared.trip) || "ungrouped items";

// Dialogs that must ask the server before they can draw themselves.
async function opening(app, open) {
  try {
    await open();
  } catch (error) {
    app.notify(error.message);
  }
}

function showKey(app, key, lead) {
  app.modal(
    "Your access key",
    `<p>${lead}</p>
    ${copyField("Access key", key)}
    <p>Keep it in a password manager. Anyone who has it can read, replace or delete your backup, and nobody can recover it for you.</p>
    <button class="primary" type="button" data-action="close">I have saved it</button>`,
  );
}

async function restore(app, entered) {
  const key = entered.trim().toLowerCase();
  const { history, plans, version } = await load(key);
  const before = read();
  // Switching keys abandons whatever the old key shares. If the server
  // cannot say what that is, refuse instead of assuming nothing.
  const live =
    before.key && before.key !== key ? await currentShare(before.key) : null;
  const apply = async () => {
    guard(app, before);
    if (before.key && before.key !== key) {
      // Look once more. A share begun since the dialog opened would
      // otherwise be left live with no key here to stop it.
      const current = await currentShare(before.key);
      if ((current?.url ?? null) !== (live?.url ?? null))
        throw Error(
          "What this device shares changed. Close this and open it again.",
        );
      if (live) await revoke(before.key, live.url);
      guard(app, before);
    }
    await app.replace(history, plans, "Backup loaded on this device.");
    write({ key, version, at: new Date().toISOString() });
    await reconcile(read()).catch(() => {});
  };
  const local = app.log();
  const switching = before.key && before.key !== key;
  if (!local.history.length && !local.plans.length && !switching)
    return apply();
  app.modal(
    "Replace what is on this device?",
    `<p>The backup holds <b>${count(history.length, "flight record")}</b> and <b>${count(plans.length, "plan")}</b>. This device holds ${count(local.history.length, "flight record")} and ${count(local.plans.length, "plan")}, which will be replaced.</p>
    ${switching ? `<p class="caution">This device uses a different access key. ${before.at ? "Its backup stays on the server, so keep that key if you want it. " : ""}${live ? "The trip it shares will stop being shared, because its links could no longer be managed from here." : ""}</p>` : ""}
    <div class="buttons"><button class="primary" type="submit">${live ? "Stop sharing and replace" : "Replace with the backup"}</button><button type="button" data-action="close">Keep this device as it is</button></div>`,
    apply,
  );
}

export function backup(app, lead = "") {
  const state = read();
  if (!state.at)
    return app.modal(
      "Back up and move",
      `${lead ? `<p class="caution">${lead}</p>` : ""}<p>Keep a copy you can open on another phone or computer. Jaunty encrypts your log in this browser with an access key that only you hold, so the copy cannot be read without it.</p>
      <p>No account, email or password is involved.${state.key ? " This device already has an access key from earlier, and a new backup will use it." : ""}</p>
      <div class="buttons"><button class="primary" type="submit" value="create">${app.icon("cloud-upload")} Create a backup</button>
      <button type="submit" value="restore">${app.icon("key-round")} I have an access key</button></div>`,
      async (fields, submit) => {
        if (submit.value === "restore")
          return app.modal(
            "Open a backup",
            `<p>Paste the access key from your other device.</p>
            <label>Access key<input name="key" required autocomplete="off" spellcheck="false" maxlength="80"></label>
            <button class="primary" type="submit">Load backup</button>`,
            (fields) => restore(app, fields.get("key")),
          );
        guard(app, state);
        const key = state.key || newKey();
        // Store the key first. A backup nobody holds the key to could
        // never be opened or deleted.
        const held = { ...state, key };
        write(held);
        let version;
        try {
          version = await save(key, app.log(), 0);
        } catch (error) {
          // A copy already exists under this key. Offer it.
          if (error.status === 409 && state.key) return restore(app, key);
          throw error;
        }
        merge(key, (now) => ({
          ...now,
          version,
          at: new Date().toISOString(),
        }));
        showKey(
          app,
          key,
          "Your log is backed up. This key is the only way to open the copy.",
        );
      },
    );
  app.modal(
    "Back up and move",
    `<p>Last backed up <b>${escape(when(state.at))}</b> from this device. Changes since then are only here until you back up again.</p>
    <div class="buttons"><button class="primary" type="submit" value="save">${app.icon("cloud-upload")} Back up now</button>
    <button type="submit" value="load">${app.icon("cloud-download")} Load latest copy</button></div>
    <div class="buttons"><button type="submit" value="show">${app.icon("key-round")} Show access key</button>
    <button type="submit" value="erase">Delete backup…</button></div>`,
    async (fields, submit) => {
      const { key, version } = state;
      switch (submit.value) {
        case "save": {
          guard(app, state);
          const next = await save(key, app.log(), version);
          merge(key, (now) => ({
            ...now,
            version: next,
            at: new Date().toISOString(),
          }));
          app.close();
          return app.notify("Backed up.");
        }
        case "load":
          guard(app, state);
          try {
            return await restore(app, key);
          } catch (error) {
            if (error.status !== 404) throw error;
            // The copy was deleted elsewhere. Keep the log and the key,
            // which may still control shared links, and upload nothing.
            merge(key, ({ at, version: gone, ...rest }) => rest);
            return backup(
              app,
              "That backup was deleted on another device. Your log here is unchanged, and nothing has been uploaded.",
            );
          }
        case "show":
          return showKey(app, key, "Enter this key on another device.");
        case "erase":
          return app.modal(
            "Delete the backup?",
            `<p>This removes the encrypted copy from Jaunty's server. Your log on this device stays. A shared itinerary link keeps working until you stop sharing it. This device keeps the access key, and a new backup made here will use the same one.</p>
            <div class="buttons"><button type="submit">Delete backup</button><button type="button" data-action="close">Keep it</button></div>`,
            async () => {
              guard(app, state);
              // Learn first whether this key still controls shared links.
              // If that cannot be known, delete nothing and keep the key.
              await reconcile(state);
              await erase(key, version);
              merge(key, ({ at, version: gone, ...rest }) => rest);
              app.close();
              app.notify("Backup deleted.");
            },
          );
      }
    },
  );
}

const moments = {
  stay: ["Check in", "Check out"],
  car: ["Pick up", "Return"],
};
// What a stranger with the link would read. Trip names, places,
// references, notes and source files are never part of it.
export function publicItems(trip, chosen) {
  const twice = new Set();
  const seen = new Set();
  for (const day of trip.days)
    for (const i of day.items)
      if (i.type === "plan") (seen.has(i.id) ? twice : seen).add(i.id);
  return trip.days
    .flatMap((day) => day.items)
    .filter((i) => i.date)
    .map((i) => {
      if (i.type === "flight") {
        const f = i.flight;
        return {
          id: i.id,
          title: `Flight ${f.from} to ${f.to}${f.number ? " · " + f.number : ""}`,
          date: i.date,
          time: i.time,
          booked: i.booked,
        };
      }
      const label =
        moments[i.plan.kind]?.[i.moment === "end" ? 1 : 0] ||
        (i.moment === "end" ? "Ends" : "");
      return {
        id: i.id + (twice.has(i.id) ? "-" + i.moment : ""),
        title: ((label ? label + ": " : "") + i.plan.title)
          .replace(/[\x00-\x1f\x7f]/g, " ")
          .slice(0, 200),
        date: i.date,
        time: i.time,
      };
    })
    .filter((item) => !chosen || chosen.includes(item.id));
}

function links(app, state) {
  app.modal(
    "Shared itinerary",
    `<p>Anyone with these links can see the items chosen for <b>${sharedName(state.shared)}</b>, and nothing else from your log.</p>
    ${copyField("Page", state.shared.url)}
    ${copyField("Calendar feed", state.shared.calendar)}
    <div class="buttons"><button class="primary" type="button" data-action="close">Done</button><button type="submit">Stop sharing</button></div>`,
    async () => {
      guard(app, state);
      try {
        await revoke(state.key, state.shared.url);
      } catch (error) {
        if (error.status !== 409) throw error;
        await reconcile(read());
        throw Error(
          "These links were replaced on another device. Close this and open it again.",
        );
      }
      // Forget only the links that were stopped, not newer ones.
      merge(state.key, (now) => {
        const { shared, ...rest } = now;
        return shared?.url === state.shared.url ? rest : now;
      });
      app.close();
      app.notify("Sharing stopped. The old links no longer work.");
    },
  );
}

// Reachable with an empty log, so links made before a clear can be stopped.
export const sharedLinks = (app) =>
  opening(app, async () => {
    const state = await reconcile(read());
    if (!state.shared) return app.notify("Nothing is shared from this device.");
    links(app, state);
  });

export const shareTrip = (app, trip) =>
  opening(app, async () => {
    const state = await reconcile(read());
    const items = publicItems(trip);
    const other = state.shared && state.shared.trip !== trip.name;
    app.modal(
      "Share this trip",
      `<p>Choose what a person with the link will see. Your trip name, places, booking references, notes and source files stay private.</p>
      ${
        items.length
          ? items
              .map(
                (
                  item,
                ) => `<label class="option"><input type="checkbox" name="item" value="${escape(item.id)}" ${item.booked ? "" : "checked"}>
        <span><b>${escape(item.title)}</b><small>${[dayLabel(item.date), item.time, item.booked ? "Not yet confirmed" : ""].filter(Boolean).join(" · ")}</small></span></label>`,
              )
              .join("")
          : "<p><b>Nothing here has a date yet.</b> Add dates to share this trip.</p>"
      }
      ${other ? `<p class="caution">You already share <b>${sharedName(state.shared)}</b>. People who have its links will see this trip instead.</p>` : ""}
      <div class="buttons">${items.length ? `<button class="primary" type="submit" value="share">${!state.shared ? "Create link" : other ? "Replace shared trip" : "Update shared link"}</button>` : ""}
      ${state.shared ? '<button type="submit" value="links">Show current links</button>' : ""}</div>`,
      async (fields, submit) => {
        if (submit.value === "links") return links(app, state);
        const chosen = publicItems(trip, fields.getAll("item")).map(
          ({ booked, ...item }) => item,
        );
        if (!chosen.length) throw Error("Choose at least one item to share.");
        guard(app, state);
        const held = { ...state, key: state.key || newKey() };
        write(held);
        let made;
        try {
          made = await share(held.key, chosen, state.shared?.url ?? null);
        } catch (error) {
          if (error.status !== 409) throw error;
          await reconcile(read());
          throw Error(
            "What this key shares changed on another device. Close this and open it again.",
          );
        }
        links(
          app,
          merge(held.key, (now) => ({
            ...now,
            shared: { trip: trip.name, ...made },
          })),
        );
      },
    );
  });
