import { newKey, sealLog } from "../src/sync.js";
import { test, expect } from "@playwright/test";

test("sessions revoke on one device or all devices, and account deletion revokes both links", async ({
  request,
  playwright,
  baseURL,
}) => {
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  const second = await playwright.request.newContext({ baseURL });
  const who = async (client) =>
    (await (await client.get("/api/session")).json()).user;
  const login = async (client) => {
    const response = await client.get("/auth/test/start?user=alex", {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    return (await who(client)).id;
  };
  try {
    const previous = await login(request);
    expect(
      (
        await request.delete("/api/account", {
          headers: { Origin: baseURL, "X-Jaunty-User": previous },
          data: {},
        })
      ).status(),
    ).toBe(204);
    const id = await login(request);
    expect(await login(second)).toBe(id);
    const headers = { "X-Jaunty-User": id, Origin: baseURL };
    const write = { headers, data: {} };
    const remove = async () => request.delete("/api/account", write);
    const denied = async (headers) =>
      expect(
        (await request.delete("/api/account", { headers, data: {} })).status(),
      ).toBe(403);
    await denied({ ...headers, Origin: "https://elsewhere.invalid" });
    await denied({ "X-Jaunty-User": id });
    await denied({ ...headers, "X-Jaunty-User": "another" });
    await denied({ ...headers, "Content-Type": "text/plain" });
    const state = await request.storageState();
    expect(
      state.cookies.some(
        (cookie) => cookie.httpOnly && cookie.sameSite === "Lax",
      ),
    ).toBeTruthy();
    expect((await request.post("/auth/signout", write)).status()).toBe(204);
    expect(await who(request)).toBeNull();
    const old = await playwright.request.newContext({
      baseURL,
      storageState: state,
    });
    try {
      expect(await who(old)).toBeNull();
    } finally {
      await old.dispose();
    }
    expect((await who(second)).id).toBe(id);
    expect(await login(request)).toBe(id);
    expect((await request.post("/auth/signout-all", write)).status()).toBe(204);
    expect(await who(request)).toBeNull();
    expect(await who(second)).toBeNull();

    expect(await login(request)).toBe(id);
    expect(await login(second)).toBe(id);
    const created = await request.put("/api/log", {
      headers,
      data: { mode: "standard", revision: 0, history: [], plans: [] },
    });
    expect(created.status()).toBe(200);
    const share = "/api/account/share";
    const current = (await (await request.get(share, { headers })).json())
      .token;
    const items = [
      {
        id: crypto.randomUUID(),
        title: "LHR to LIS",
        date: "2025-06-12",
        time: "13:45",
      },
    ];
    const response = await request.put(share, {
      headers,
      data: { current, items },
    });
    expect(response.status()).toBe(200);
    const { token } = await response.json();
    expect(token).toBeTruthy();
    const page = "/trip/" + token;
    for (const path of [page, page + ".ics"])
      expect((await second.get(path)).status()).toBe(200);
    expect((await remove()).status()).toBe(204);
    expect(await who(request)).toBeNull();
    expect(await who(second)).toBeNull();
    for (const path of [page, page + ".ics"])
      expect((await second.get(path)).status()).toBe(404);
    expect(await login(request)).not.toBe(id);
  } finally {
    await second.dispose();
  }
});

test("a private or undecided account cannot publish a page or feed", async ({
  request,
  baseURL,
}) => {
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  async function login() {
    await request.get("/auth/test/start?user=sam");
    return (await (await request.get("/api/session")).json()).user.id;
  }
  const previous = await login();
  expect(
    (
      await request.delete("/api/account", {
        headers: { Origin: baseURL, "X-Jaunty-User": previous },
        data: {},
      })
    ).status(),
  ).toBe(204);
  const id = await login();
  const headers = { Origin: baseURL, "X-Jaunty-User": id };
  const share = "/api/account/share";
  const data = {
    current: null,
    items: [
      {
        id: crypto.randomUUID(),
        title: "Private trip",
        date: "2025-06-12",
        time: "",
      },
    ],
  };
  async function blocked() {
    expect((await request.put(share, { headers, data })).status()).toBe(403);
    expect((await request.get(share, { headers })).status()).toBe(403);
    expect(
      (
        await request.delete(share, { headers, data: { current: null } })
      ).status(),
    ).toBe(403);
  }
  await blocked();
  const { ciphertext, writeToken } = await sealLog(newKey(), id, {
    history: [],
    plans: [],
  });
  const saved = await request.put("/api/log", {
    headers: { ...headers, "X-Jaunty-Write": writeToken },
    data: { mode: "private", revision: 0, ciphertext },
  });
  expect(saved.status()).toBe(200);
  await blocked();
  expect(
    (await request.delete("/api/account", { headers, data: {} })).status(),
  ).toBe(204);
});
