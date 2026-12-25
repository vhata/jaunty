import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/index.js";

test("a denied API request returns 429 before accessing any travel records", async () => {
  let checked;
  const request = new Request("https://example.invalid/api/backup", {
    headers: {
      Authorization: "Bearer " + "a".repeat(64),
      "CF-Connecting-IP": "192.0.2.1",
    },
  });
  const response = await worker.fetch(request, {
    LIMIT: {
      async limit({ key }) {
        checked = key;
        return { success: false };
      },
    },
  });
  assert.equal(checked, "192.0.2.1");
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { status: 429 });
  assert.match(response.headers.get("Cache-Control"), /no-store/);
});
