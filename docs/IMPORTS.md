# Bring a flight log to Jaunty

Keep the original files. The local reader needs no login and imports only
the fields used by Jaunty. A booking waits for a boarding decision, even
when a file lists an actual departure. A cancellation stays excluded.
See the [missed flight example](DESIGN.md) for how matching works.

## Flighty

Export your flights as CSV from Flighty settings and keep the file as
downloaded. Try [a fictional export](../examples/flighty.csv). The reader
recognizes the column names even when the file is renamed. It reads the
airport pair, airline and flight number, scheduled gate departure in local
time, and cancellation flag. With a blank scheduled departure it uses Date
and leaves the time empty. A diversion keeps the booked route with a
warning so you can correct the destination. Notes, seats and booking
references stay in the original file.

Field evidence comes from a [published sample](https://www.reddit.com/r/flighty/comments/1m1bgts/)
and an [independent field inventory](https://github.com/SSARCandy/flighty-web-viewer/blob/main/README.md).
Tests use fictional records. Keep the [Jaunty CSV format](DEVELOPMENT.md#csv)
as a fallback if the provider changes its columns.

## TripIt via TripWaffle

If you already have `tripit-export.json` or `tripit-trips.csv` from the
[TripWaffle TripIt exporter](https://tripwaffle.com/tripit-exporter/),
use either file. Compare the [fictional JSON example](../examples/tripit-export.json).
The reader expects trips with nested events in JSON or one event per CSV
row. TripWaffle’s own account backup has no verified field list here.

Trips marked as someone else’s travel are skipped with a warning. Check
any omissions against the original itinerary. Air events need both airport
codes. A train or car with an airport in its name stays a train or car.
Plans include dates, local times, locations, references and notes where
supplied. Check private details before sharing. The file reader ignores
passenger lists, attachments and seat assignments.

## TripIt and calendar files

On [TripIt’s website](https://help.tripit.com/en/support/solutions/articles/103000063293-export-an-individual-trip-to-your-calendar),
open Trips, choose More Options for a trip and export it to your calendar.
Save the .ics file and repeat for each trip. This is a one-time copy.
Avoid pasting a private calendar subscription link.

Use a travel-only calendar. The [sample file](../examples/lisbon.ics)
shows a [TripIt-style flight summary](https://airtrail.johan.ohly.dk/docs/features/import)
and a hotel. Use a flight number followed by two airport codes, such as
`JT207 LHR to LIS`. UTC departures use the origin airport’s time zone
from Airport Data JS and the browser’s date rules. Other times are read
as local wall times as written. A flight with a different explicit time
zone from its origin is skipped. Use a UTC or airport-local departure.

Timed entries beginning with Hotel, Stay, Train, Rail, Car rental, Rental
car, Car hire, Tour, Activity or Restaurant can become plans. Calendar
descriptions are ignored. Review skipped events such as all-day headers,
recurrences and plans with UTC times. Add missing details by hand.

## Forwarded confirmations

Paste flight lines from a booking message or save the message as .eml.
For plain text, use one flight per line in local departure time. Start
a cancellation with Canceled or Cancelled.

```text
JT207 LHR to LIS 2025-06-12 13:45
Canceled: JT210 LIS to LHR 2025-06-15 09:00
```

The [fictional email](../examples/confirmation.eml) includes
[FlightReservation JSON-LD](https://developers.google.com/workspace/gmail/markup/reference/flight-reservation).
When present this takes precedence over plain text. The reader looks for
inline text and structured flight reservations. It never renders email
HTML or connects to an inbox. Attachments, arbitrary prose and other
reservation types are outside its scope. Review each flight and add
anything missing before discarding the message.

A structured flight with an explicit UTC or numeric offset is converted
to the departure airport’s local date and time. Without an offset Jaunty
uses the time as written.
