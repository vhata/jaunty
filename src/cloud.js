import { newKey, save, load, erase, share, revoke } from "./sync.js";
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
const copyField = (label, value) =>
  `<label>${label}<span class="copy"><input readonly value="${escape(value)}"><button type="button" data-action="copy" data-value="${escape(value)}">Copy</button></span></label>`;

export async function copy(button, notify) {
  try {
    await navigator.clipboard.writeText(button.dataset.value);
    notify("Copied.");
  } catch {
    notify("Select the text and copy it by hand.");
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

async function restore(app, key) {
  const { history, plans, version } = await load(key);
  const apply = () => {
    app.replace(history, plans, "Backup loaded on this device.");
    write({ ...read(), key, version, at: new Date().toISOString() });
  };
  const local = app.log();
  if (!local.history.length && !local.plans.length) return apply();
  app.modal(
    "Replace what is on this device?",
    `<p>The backup holds <b>${count(history.length, "flight record")}</b> and <b>${count(plans.length, "plan")}</b>. This device holds ${count(local.history.length, "flight record")} and ${count(local.plans.length, "plan")}, which will be replaced.</p>
    <div class="buttons"><button class="primary" type="submit">Replace with the backup</button><button type="button" data-action="close">Keep this device as it is</button></div>`,
    apply,
  );
}

export function backup(app) {
  const state = read();
  if (!state.at)
    return app.modal(
      "Back up and move",
      `<p>Keep a copy you can open on another phone or computer. Jaunty encrypts your log in this browser with an access key that only you hold, so the copy cannot be read without it.</p>
      <p>No account, email or password is involved.</p>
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
        const key = state.key || newKey();
        const version = await save(key, app.log(), 0);
        write({ ...read(), key, version, at: new Date().toISOString() });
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
      const { key, version } = read();
      switch (submit.value) {
        case "save": {
          const next = await save(key, app.log(), version);
          write({ ...read(), version: next, at: new Date().toISOString() });
          app.close();
          return app.notify("Backed up.");
        }
        case "load":
          return restore(app, key);
        case "show":
          return showKey(app, key, "Enter this key on another device.");
        case "erase":
          return app.modal(
            "Delete the backup?",
            `<p>This removes the encrypted copy from Jaunty's server. Your log on this device stays. A shared itinerary link keeps working until you stop sharing it.</p>
            <div class="buttons"><button type="submit">Delete backup</button><button type="button" data-action="close">Keep it</button></div>`,
            async () => {
              await erase(key, version);
              const { at, version: gone, ...rest } = read();
              write(rest.shared ? rest : {});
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
    `<p>Anyone with these links can see the items you chose for <b>${escape(state.shared.trip) || "this trip"}</b>, and nothing else from your log.</p>
    ${copyField("Page", state.shared.url)}
    ${copyField("Calendar feed", state.shared.calendar)}
    <div class="buttons"><button class="primary" type="button" data-action="close">Done</button><button type="submit">Stop sharing</button></div>`,
    async () => {
      await revoke(state.key);
      const { shared, ...rest } = read();
      write(rest.at ? rest : {});
      app.close();
      app.notify("Sharing stopped. The old links no longer work.");
    },
  );
}

export function shareTrip(app, trip) {
  const state = read();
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
    ${other ? `<p class="caution">You already share <b>${escape(state.shared.trip) || "another trip"}</b>. Its links will show this trip instead.</p>` : ""}
    <div class="buttons">${items.length ? `<button class="primary" type="submit" value="share">${state.shared ? "Update shared link" : "Create link"}</button>` : ""}
    ${state.shared ? '<button type="submit" value="links">Show current links</button>' : ""}</div>`,
    async (fields, submit) => {
      if (submit.value === "links") return links(app, state);
      const chosen = publicItems(trip, fields.getAll("item")).map(
        ({ booked, ...item }) => item,
      );
      if (!chosen.length) throw Error("Choose at least one item to share.");
      const key = state.key || newKey();
      const made = await share(key, chosen);
      const next = { ...read(), key, shared: { trip: trip.name, ...made } };
      write(next);
      links(app, next);
    },
  );
}
