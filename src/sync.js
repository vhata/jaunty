import { flight } from "./history.js";
import { plan } from "./plans.js";

const encoder = new TextEncoder();
const hex = (bytes) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(32)));

// Separate the credential the Worker receives from the browser-only
// encryption key. The input is 32 random bytes, never a user password.
async function credentials(key, userId) {
  const text = key.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(text))
    throw Error(
      userId
        ? "Paste the full 64-character recovery key."
        : "Paste the full 64-character access key.",
    );
  if (!crypto.subtle) throw Error("Open Jaunty over HTTPS to use sync.");
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(text),
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );
  const params = (label) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: encoder.encode(userId ? "jaunty.account.v1:" + userId : "jaunty.v1"),
    info: encoder.encode(label),
  });
  const token = await crypto.subtle.deriveBits(
    params("authorization"),
    material,
    256,
  );
  const secret = await crypto.subtle.deriveKey(
    params("backup"),
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { token: hex(new Uint8Array(token)), secret };
}

async function api(token, path, method, data) {
  const unavailable =
    "Sync is unavailable. Check your connection and use the Cloudflare site.";
  let response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  } catch {
    throw Error(unavailable);
  }
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw Error(unavailable);
  if (!response.ok) {
    const messages = {
      400: "Check your itinerary dates, times and titles before trying again.",
      404: "No backup found for this access key.",
      409:
        path === "share"
          ? "The shared link changed on another device. Check the current link before trying again."
          : "The backup changed. Load the latest copy before saving or deleting.",
      413: "This copy is too large. Keep the original files on this device.",
      429: "Too many requests. Wait a minute and try again.",
    };
    throw Object.assign(Error(messages[response.status] || unavailable), {
      status: response.status,
    });
  }
  return response.json();
}

// A shared key can come from another person. Treat the decrypted document
// like a fresh import, including display ids and original source ordinals.
export function snapshot({ history, plans }) {
  const ids = new Set();
  function entries(list, field, parse, statuses) {
    if (!Array.isArray(list)) throw Error("Missing " + field + " list.");
    return list.map((entry, index) => {
      try {
        const { id, key, canceled, status, sources, original } = entry;
        if (
          typeof id !== "string" ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
          ids.has(id) ||
          !statuses.includes(status) ||
          (canceled !== undefined && typeof canceled !== "boolean") ||
          (canceled && status !== statuses.at(-1)) ||
          !Array.isArray(sources) ||
          (sources.length && (typeof key !== "string" || !key)) ||
          (!sources.length && key !== undefined)
        )
          throw Error();
        ids.add(id);
        return {
          id,
          status,
          ...(sources.length ? { key, canceled } : {}),
          original: parse(original),
          [field]: parse(entry[field]),
          sources: sources.map(({ name, record, trip }) => {
            if (
              typeof name !== "string" ||
              typeof trip !== "string" ||
              !Number.isSafeInteger(record) ||
              record < 1
            )
              throw Error();
            return { name, record, trip };
          }),
        };
      } catch (cause) {
        const kind = field === "flight" ? "Flight" : "Plan";
        const detail =
          cause instanceof TypeError || !cause.message
            ? "The record could not be validated."
            : cause.message;
        throw Error(kind + " " + (index + 1) + " — " + detail);
      }
    });
  }
  return {
    history: entries(history, "flight", flight, [
      "pending",
      "flown",
      "excluded",
    ]),
    plans: entries(plans, "plan", plan, ["kept", "removed"]),
  };
}

function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

async function encrypt(secret, log) {
  const plaintext = encoder.encode(JSON.stringify(snapshot(log)));
  if (plaintext.length > 1400000)
    throw Error("This backup exceeds the 1.4 MB limit.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    secret,
    plaintext,
  );
  const bytes = new Uint8Array(iv.length + encrypted.byteLength);
  bytes.set(iv);
  bytes.set(new Uint8Array(encrypted), iv.length);
  return toBase64(bytes);
}

async function decrypt(secret, ciphertext) {
  const bytes = Uint8Array.from(atob(ciphertext), (ch) => ch.charCodeAt(0));
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.subarray(0, 12) },
    secret,
    bytes.subarray(12),
  );
  return snapshot(JSON.parse(new TextDecoder().decode(plaintext)));
}

// Bind private logs to this account and keep their keys separate from
// the guest backup, even if a traveler supplies the same recovery key.
function accountCredentials(key, userId) {
  if (typeof userId !== "string" || !userId) throw Error("Missing account ID.");
  return credentials(key, userId);
}

export async function sealLog(key, userId, log) {
  const { secret, token } = await accountCredentials(key, userId);
  return { ciphertext: await encrypt(secret, log), writeToken: token };
}

export async function openLog(key, userId, ciphertext) {
  const { secret } = await accountCredentials(key, userId);
  try {
    return await decrypt(secret, ciphertext);
  } catch {
    throw Error(
      "Could not unlock these trips. Check your recovery key and try again.",
    );
  }
}

export async function save(key, log, baseVersion = 0) {
  const { secret, token } = await credentials(key);
  const { version } = await api(token, "backup", "PUT", {
    version: baseVersion,
    ciphertext: await encrypt(secret, log),
  });
  return version;
}

export async function load(key) {
  const { secret, token } = await credentials(key);
  const { ciphertext, version } = await api(token, "backup", "GET");
  try {
    return {
      ...(await decrypt(secret, ciphertext)),
      version,
    };
  } catch {
    throw Error(
      "Could not verify this backup. Your local data has not changed.",
    );
  }
}

export async function erase(key, version) {
  const { token } = await credentials(key);
  await api(token, "backup", "DELETE", { version });
}

function links({ token }) {
  if (!token) return null;
  const url = new URL("/trip/" + token, location.origin).href;
  return { url, calendar: url + ".ics" };
}

function linkId(url) {
  const prefix = location.origin + "/trip/";
  if (typeof url !== "string" || !url.startsWith(prefix))
    throw Error("Check the current shared link.");
  return url.slice(prefix.length);
}

export async function currentShare(key) {
  const { token } = await credentials(key);
  return links(await api(token, "share", "GET"));
}

export async function share(key, items, currentUrl = null) {
  const { token } = await credentials(key);
  return links(
    await api(token, "share", "PUT", {
      current: currentUrl === null ? null : linkId(currentUrl),
      items: items.map(({ id, title, date, time }) => ({
        id,
        title,
        date,
        time,
      })),
    }),
  );
}

export async function revoke(key, currentUrl) {
  const { token } = await credentials(key);
  await api(token, "share", "DELETE", { current: linkId(currentUrl) });
}
