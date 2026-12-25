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
