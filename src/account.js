import { escape, count } from "./format.js";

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
async function request(path, { method = "GET", user, data } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(user ? { "X-Jaunty-User": user.id } : {}),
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
    throw Object.assign(Error(messages[response.status] || unreachable), {
      status: response.status,
    });
  if (response.status === 204) return null;
  // A static host answers any path with the page itself.
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw Error(unreachable);
  return response.json();
}

const lists = ({ history, plans }) => {
  if (!Array.isArray(history) || !Array.isArray(plans))
    throw Error("Your saved trips could not be read. Nothing has changed.");
  return { history, plans };
};

// Who is signed in and which sign-in services this site offers. A site
// without the account service, or one that is unreachable, has guests only.
export async function session() {
  try {
    return await current();
  } catch (error) {
    // Refused for now is not the same as signed out.
    if (error.status === 429) throw error;
    return { user: null, providers: [] };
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

export async function readLog(user) {
  const { revision, ...log } = await request("/api/log", { user });
  return { revision, ...lists(log) };
}

export async function writeLog(user, revision, log) {
  const saved = await request("/api/log", {
    method: "PUT",
    user,
    data: { revision, ...lists(log) },
  });
  return saved.revision;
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
    <p>Trips in an account are stored on Jaunty's server, where the service can read them. The sign-in service tells Jaunty an account identifier and your name, and Google adds your email address. Jaunty never asks for your mail, contacts, servers or messages.</p>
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
  app.modal(
    "Your account",
    `<p>Signed in as <b>${label(user)}</b>${user.name && user.email ? " · " + escape(user.email) : ""}${user.provider ? " with " + escape(app.service(user.provider)) : ""}.</p>
    <p>Your flights, plans, decisions and source filenames are stored on Jaunty's server, where the service can read them, and each change is saved as you make it. After you sign out, this browser keeps nothing from your account.</p>
    ${state === "sample" ? '<p class="caution">Exit the sample to download your data, add trips from this browser or delete your account.</p>' : ""}
    ${state === "unread" ? '<p class="caution">Your trips could not be read, so there is nothing to download yet. Reload to try again.</p>' : ""}
    ${held && state === "ready" ? `<p class="caution">This browser also holds ${size(local)} from before you signed in.</p><button type="button" data-action="bring">${app.icon("cloud-upload")} Add them to my account…</button>` : ""}
    <div class="buttons"><button type="submit" value="out">${app.icon("log-out")} Sign out</button>
    <button type="submit" value="everywhere">Sign out on every device</button></div>
    ${
      state === "ready"
        ? `<div class="buttons"><button type="submit" value="download">${app.icon("download")} Download my data</button>
    <button type="submit" value="delete">Delete account…</button></div>`
        : ""
    }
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
