import { readFileSync } from "node:fs";

// Wrangler exposes the invoking command to custom builds. Keep the
// checked-in local binding usable for dev, never for a release.
export function checkBinding(config, command) {
  if (command === "dev") return;
  const id =
    /"database_id"\s*:\s*"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"/i.exec(
      config,
    )?.[1];
  if (!id || id === "00000000-0000-0000-0000-000000000000") {
    throw Error(
      "Set the Jaunty D1 database_id before deployment. See docs/CLOUDFLARE.md.",
    );
  }
}

if (import.meta.main) {
  if (
    process.argv.includes("--local-only") &&
    process.env.WRANGLER_COMMAND !== "dev"
  )
    throw Error("The smoke environment is for local browser tests only.");
  checkBinding(
    readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"),
    process.env.WRANGLER_COMMAND,
  );
}
