import test from "node:test";
import assert from "node:assert/strict";
import { checkBinding } from "../worker/check-binding.js";

test("only local development accepts a placeholder D1 binding", () => {
  const local = '{"database_id":"00000000-0000-0000-0000-000000000000"}';
  checkBinding(local, "dev");
  for (const config of [local, "{}", '{"database_id":"missing"}']) {
    assert.throws(() => checkBinding(config, "deploy"), /database_id/);
  }
  checkBinding(JSON.stringify({ database_id: crypto.randomUUID() }), "deploy");
});
