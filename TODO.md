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
