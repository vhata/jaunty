# Open work

Check for an existing entry first. Give each new follow-up a stable ID,
its source, a starting point and a way to verify the result.
Name what blocks an item and move it to Ready when that clears. Remove
completed entries in the change that resolves them and mention the ID in
the commit message. Git keeps the history.

## Ready

- `overnight-rebooking` — **Test a replacement that departs the next day.**
  [The design note](docs/DESIGN.md#where-guessing-goes-wrong) describes
  how the two bookings can fall into separate review groups. Extend
  [the browser tests](test/site.spec.js) with fictional dates. Exclude
  the original, confirm the replacement and reimport both. Verify that
  only the next day's flight appears in the trip, map and recap.

- `dev-server-smoke` — **Check that the sample opens under `npm run dev`.**
  The first airport directory import worked in the production build but
  failed during development. [Playwright](playwright.config.js) currently
  serves the build. Add a headless check of the
  [local startup path](docs/DEVELOPMENT.md) that fails on a module load
  error and verifies both sample departures appear.

- `offline-itinerary` — **Open the itinerary without a connection.**
  [The coverage guide](docs/COVERAGE.md) lists offline access as absent:
  the log is in browser storage but the page itself needs the network.
  Start from `vite.config.js` and `index.html` with a service worker that
  caches the built assets. Verify in headless Chrome that a reload with
  the network disabled shows a saved trip, and that a new release
  replaces the cached page.

- `planning-tools` — **Keep a packing list and expenses with a trip.**
  The coverage guide lists planning tools as absent. Start from
  `src/plans.js` and the trip article in `src/app.js`. Verify that a
  list and a running total survive reload, backup and restore, and stay
  out of a shared itinerary.

- `document-reminders` — **Remind a traveler before a passport expires.**
  The coverage guide lists document and loyalty tracking as absent.
  Start from `src/cloud.js` for where private data may live. Verify that
  an expiry inside six months of a trip's end shows on that trip and
  that the document number never leaves the device unencrypted.

- `trip-collaboration` — **Let a companion add to a shared trip.**
  A shared itinerary is read-only and has no followers. Start from
  `worker/itinerary.js` and `src/cloud.js`. Verify with two browser
  profiles that a companion's added plan appears on the owner's trip,
  that the companion cannot read the owner's other trips or sources,
  and that removing the companion ends their access.

- `account-recovery-drill` — **Keep deleted accounts and revoked access
  from returning after a database restore.** The owner asked about the
  risks of storing readable trips in `jaunty-prod` #745, 25 December 2026.
  Start from [the Cloudflare guide](docs/CLOUDFLARE.md) and the account
  migrations. Document a recovery procedure and rehearse it with an
  isolated fictional database. Restore a copy from before a deletion,
  sign-out and link revocation. Before allowing traffic, verify the
  deleted account and log are gone, old sessions and revoked links fail,
  and the other traveler's log still opens.

- `account-read-limits` — **Keep returning travelers signed in during
  bursts of normal use.** Review in `jaunty-prod` #779, 25 December 2026,
  found that session reads, tab checks, imports and writes share one
  per-address limit. Start with `worker/index.js` and `wrangler.jsonc`.
  Compare separate limits for account reads and writes using a local
  limiter and several fictional travelers sharing an address. Exercise
  a long import and tab switches. Verify normal reads still work, abuse
  is bounded, and a refused read shows a retry without switching to
  guest data or losing an edit.

## Blocked

- `traveler-walkthrough` — **Find out whether a traveler can explain and
  undo a flight decision.** Use [the Lisbon sample](docs/DESIGN.md#the-missed-flight-test)
  without coaching. Record whether the traveler can explain the count,
  change the selection and find the original records after reimport.
  Capture any confusion as a follow-up without personal travel details.
  - Blocked by a volunteer to try the sample and share feedback.

- `tripwaffle-native-export` — **Import a TripWaffle account export.**
  TripWaffle's FAQ describes a native account JSON, separate from its
  TripIt exporter, and publishes no field list. Start from
  `src/import/` and [the FAQ](https://tripwaffle.com/faq/). Verify with
  a fictional file of that exact shape that a reimport changes nothing,
  a missed flight still needs a decision and a trip with several events
  keeps them together.
  - Blocked by a public schema or a sample export of the native format.

- `hosted-verification` — **Verify sync, sharing and abuse limits on a
  real deployment.** Local D1 and a per-location rate limit cannot show
  how the hosted site behaves. Start from
  [the Cloudflare guide](docs/CLOUDFLARE.md) and `worker/index.js`. On a
  real HTTPS deployment with fictional data, check the effective host,
  billing and usage alerts, traffic controls, a restore and a conflict
  between two browser profiles, a calendar subscription and its
  revocation. Check Google and Discord sign-in on the intended domain,
  saving and returning on a second device, changing accounts, signing
  out everywhere and deleting a fictional account. Keep provider secrets
  and traveler data out of reports.
  - Source: the mission and the owner's offer to run Cloudflare commands,
    24 December 2026.
  - Blocked by provider configuration and owner approval for the
    account release, retention policy and hosted checks.

- `live-flight-status` — **Show real delays, gates and cancellations.**
  `src/status.js` matches reports to a booking and the Lisbon sample
  plays a fictional sequence. Alternate flights, connection help and
  alerts to followers depend on the same feed. Verify against a provider
  sandbox that a report reaches the right booking, a stale one is
  ignored and nothing changes which flights count as flown.
  - Blocked by the owner's choice of a flight data provider, its cost
    and terms, and consent wording for sending flight details to it.

- `inbox-forwarding` — **Import a booking by forwarding its email.**
  `src/import/confirmation.js` already reads a saved message. Start from
  `worker/index.js` with an inbound mail handler. Verify with fictional
  messages that a forwarded booking appears for review under the right
  key and that an unknown sender is dropped.
  - Blocked by the owner's choice of domain and approval of inbound
    mail routing, storage of message contents and its cost.

- `fare-tracking` — **Watch a fare or seat for a planned flight.**
  Listed as absent in the coverage guide. Start from `src/status.js`,
  whose report matching a price feed could share, and `src/plans.js`
  for where a watched flight would live. Verify with a fictional feed
  that a price change on a watched flight shows once on its trip, that
  an unwatched flight shows nothing and that no booking or total
  changes.
  - Blocked by `live-flight-status` and a priced data source.
