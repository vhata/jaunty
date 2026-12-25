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
  revocation.
  - Source: the mission and the owner's offer to run Cloudflare commands,
    24 December 2026.
  - Blocked by the owner's choice of account, budget, retention and
    access policy, and approval to release.
