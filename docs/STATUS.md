# Try flight updates

In the Lisbon sample, open **Overview**. The return flight JT210 is a
fictional exercise for 15 June 2025. Times on the board are local to Lisbon.
Choose **Next update** to move through a delay from 09:00 to 09:35, a gate
change from A12 to B04 and a cancellation. **Replay updates** returns to
the first report. Reopening Overview also restarts the example.

Only the sample uses these reports. The board makes no network requests,
sends no device notifications and saves no data. Neither the return flight
nor its cancellation changes the travel log or proves which flight someone
boarded.

## Matching reports

A provider supplies reports for a scheduled departure. Each report carries
the original airport pair, local departure date and time, flight number,
an ISO timestamp with offset in `reportedAt`, a local `estimate`, a `gate`
and a `canceled` flag. `statusFor(entry, updates)` selects the latest match
by timestamp. It ignores incomplete matches and excluded bookings.
Use the original scheduled time for matching even when an estimate changes.
Keep the observation separate from the traveler's confirmation.

A live service would need an approved source, coverage and freshness checks,
clear handling of time zones and consent before sending flight details.
