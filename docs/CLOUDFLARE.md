# Run Jaunty on Cloudflare Workers

Use the project’s pinned [Wrangler](https://developers.cloudflare.com/workers/wrangler/)
for both local checks and release commands. Running `npm ci` installs it.
The CLI may recommend Cloudflare’s newer `cf` tool. These commands use
the version of Wrangler tested with this configuration and require no
global CLI installation.

## Local checks

Use the [development prerequisites](DEVELOPMENT.md), including Chrome
or Playwright Chromium. From the reviewed checkout, run

```sh
npm ci
npm run check
npm run e2e
npm run test:cloudflare
```

These checks need no Cloudflare login and publish nothing. For Playwright
Chromium set `export PLAYWRIGHT_CHANNEL=chromium` before the browser tests.
The Workers suite builds the site, applies migrations to a local D1 database
under `.wrangler/smoke` and starts Wrangler on 127.0.0.1 port 8787. It checks
the browser policy, export and print layout, encrypted backups, account
sessions, conflicting saves and link revocation with fictional data. Set `JAUNTY_WORKER_PORT`
to an unused port for concurrent worktrees. The local-only `smoke`
environment allows the suite's burst of requests. The default Worker
keeps its limit of 60 API requests per minute per IP and location.

For a manual trial run `npm run cloudflare` and open http://127.0.0.1:8787/.
This applies migrations to a separate local database in `.wrangler/state`.
This manual server supports guest backups and sharing. The fictional
provider runs only in the separate Playwright harness.
Stop it with Control-C before running the suite again. Vite alone serves
the local flight log without the Worker API or Cloudflare response headers.

[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)
serves the contents of `dist/` first. The [header rules](https://developers.cloudflare.com/workers/static-assets/headers/)
in `public/_headers` allow bundled scripts and fonts, plus inline style
attributes for the footprint bars. Unmatched URLs reach the Worker, which
handles the API and shared links and returns 404 for anything else.

## What leaves the browser

- [Signing in](ACCOUNTS.md) creates an account with Google or Discord.
  Standard accounts send readable trips, including decisions, original
  records, source labels, references and notes. Private accounts send
  an encrypted log and a separate write credential. A revision check
  prevents a stale save from replacing another device’s changes. Account
  deletion removes the live account, its log, sessions and shared links.
- Saving a guest backup uploads an encrypted copy of both flights and plans,
  including decisions, source labels, references and notes. The limit is
  1.4 MB before encryption to fit [D1's row limit](https://developers.cloudflare.com/d1/platform/limits/)
  after encoding. Each access key controls one copy. Saving checks the
  last loaded version to avoid overwriting another device's changes.
- Keep the randomly generated key in a password manager. Anyone with it
  has full control. There is no recovery service. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)
  derives separate credentials for authorization and AES-GCM encryption.
  D1 stores a hash of the authorization credential and the encrypted copy.
  Browser storage and an unlocked device still need protection.
- Sharing from a guest or Standard account sends up to 500 dated entries in readable form. Check titles for
  personal details. Anyone with either link can read the itinerary and
  derive the other link. Updating an existing link keeps its audience.
  Check the current link on a new device before updating or revoking it.
  Revoke before switching audiences. Deleting a backup leaves shared links active.
  Revocation stops future reads, though calendar services and recipients
  can retain copies. Treat request logs containing link paths as private.
- The calendar uses [floating local times](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.5)
  and all-day entries for missing times. It cannot adjust reminders between
  time zones. Subscribe to the calendar URL to pick up later shares.

## Owner release commands

For Google and Discord, follow the [account setup guide](ACCOUNTS.md)
for provider registration, credentials and sign-in verification.
Use a stable HTTPS hostname from the first public release. Browser storage
is specific to the protocol, host and port. Moving from a preview address
to a custom domain leaves local logs on the preview origin.

**Check costs and access before provisioning.** Cloudflare lists
[static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
as free. API calls, shared links and missing paths invoke the Worker.
[Worker execution](https://developers.cloudflare.com/workers/platform/pricing/)
and [D1 reads, writes and storage](https://developers.cloudflare.com/d1/platform/pricing/)
have free allowances and can incur charges on paid plans. Verify the
account plan in the dashboard. The API accepts new keys without enrollment.
Its [rate limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
is approximate per IP and location. It cannot cap total storage or spend.
Review abuse controls, retention, logs and usage alerts before public use.

### 1. Sign in and check names

These commands sign in locally and inspect existing resources. They create
no Worker or database. Check the account ID and stop if either name belongs
to an unrelated service. An absent Worker may report a missing script.
Confirm in the dashboard if there is any doubt.

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 list
npx wrangler deployments list --name jaunty
```

If several accounts appear, set `CLOUDFLARE_ACCOUNT_ID` to the chosen ID
in this shell and rerun the two listing commands. Check that rate limit
namespace 1471 is available for Jaunty in that account.

### 2. Create or select the D1 database

Compare the top-level `database_id` in `wrangler.jsonc` with the ID of the
intended database in the chosen account. If they match, keep the binding
and skip creation. Stop if you cannot establish who owns the database.

**Potentially billable.** Run this once only if the Jaunty database does
not already exist. It creates the remote database without publishing a site.

```sh
npx wrangler d1 create jaunty --no-update-config
```

For a separate deployment set the top-level `database_id` to its database
UUID in the release checkout. Leave the test binding under `env.smoke` unchanged.
Keep the binding named `DB`. Never paste an API token or travel access key there.
Wrangler's build check refuses deployment, including a dry run, while the
all-zero placeholder is present. It cannot verify account ownership.
Check that the dry run lists the intended D1 binding and rate limiter.

```sh
npx wrangler deploy --dry-run
npx wrangler d1 migrations list DB --remote
```

### 3. Apply the schema

**Remote change, potentially billable.** Review pending SQL in
`worker/migrations/`. The first migration creates the backups and itineraries
tables. The account migrations add identities, sessions, login attempts,
users, versioned logs and their storage modes. Confirm only after checking the database name.

```sh
npx wrangler d1 migrations apply DB --remote
```

### 4. Publish the reviewed build

**Public and potentially billable.** This creates or updates the Worker,
publishes the assets and enables the API. Run only after the checks above
pass on the chosen revision and publishing has been approved.

```sh
npm run build
npx wrangler deploy
```

Verify the printed HTTPS URL, headers and sample in a fresh profile.
With fictional records, save on one device and load on a second, change
one copy and check the stale save is refused. Check both shared links
in a signed-out browser and again after revocation. Delete the test backup.
