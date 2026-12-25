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
