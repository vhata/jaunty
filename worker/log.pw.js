import { test, expect } from "@playwright/test";
import { manual } from "../src/history.js";
import { manualPlan } from "../src/plans.js";

test("a saved trip follows its owner across devices and stays separate on a shared device", async ({
  request,
  playwright,
  baseURL,
}) => {
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  const phone = await playwright.request.newContext({ baseURL });
  const empty = { revision: 0, history: [], plans: [] };
  const headers = (id) => ({ "X-Jaunty-User": id, Origin: baseURL });
  async function login(client, name) {
    await client.get("/auth/test/start?user=" + name);
    const { user } = await (await client.get("/api/session")).json();
    expect(user.provider).toBe("test");
    return user.id;
  }
  async function reset(name) {
    // Each local smoke run can reuse the two fictional identities.
    const id = await login(request, name);
    const deleted = await request.delete("/api/account", {
      headers: headers(id),
      data: {},
    });
    expect(deleted.status()).toBe(204);
    return login(request, name);
  }
  async function read(client, id) {
    const response = await client.get("/api/log", { headers: headers(id) });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    return response.json();
  }
  try {
    const alex = await reset("alex");
    expect(await read(request, alex)).toEqual(empty);
    expect(await login(phone, "alex")).toBe(alex);
    const trip = {
      revision: 0,
      history: [
        manual({ from: "LHR", to: "LIS", date: "2025-06-12", number: "JT207" }),
      ],
      plans: [
        manualPlan({
          kind: "stay",
          title: "Casa",
          start: "2025-06-12",
          reference: "private",
        }),
      ],
    };
    const save = (client, data) =>
      client.put("/api/log", { headers: headers(alex), data });
    const first = await save(request, trip);
    expect(first.status()).toBe(200);
    const saved = { ...trip, ...(await first.json()) };
    expect(await read(phone, alex)).toEqual(saved);
    const edited = { ...saved, plans: [] };
    const update = await save(phone, edited);
    expect(update.status()).toBe(200);
    const revision = await update.json();
    const stale = await save(request, saved);
    expect(stale.status()).toBe(409);
    expect(await stale.json()).toEqual(revision);
    expect((await save(request, { ...saved, history: null })).status()).toBe(
      400,
    );
    expect(
      (await save(request, { ...saved, extra: "x".repeat(1400000) })).status(),
    ).toBe(413);
    const sam = await reset("sam");
    expect(sam).not.toBe(alex);
    expect((await save(request, trip)).status()).toBe(403);
    expect(await read(request, sam)).toEqual(empty);
    expect(await read(phone, alex)).toEqual({ ...edited, ...revision });
    expect(
      (
        await phone.delete("/api/account", { headers: headers(alex), data: {} })
      ).status(),
    ).toBe(204);
    expect((await save(phone, trip)).status()).toBe(401);
    const fresh = await login(phone, "alex");
    expect(fresh).not.toBe(alex);
    expect(await read(phone, fresh)).toEqual(empty);
  } finally {
    await phone.dispose();
  }
});
