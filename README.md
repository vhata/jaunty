# ![Jaunty](docs/brand/banner.png)

A free website for keeping your trips in one place and working out which
flights you actually took. Bring what you have from Flighty or TripIt,
confirm what you flew, and get a route map, your reach across airports
and countries, an estimated carbon footprint and a recap worth sharing.

Use it without an account and your log lives in your browser. Nothing
leaves the device unless you make an encrypted backup or share a trip.
Or sign in, on a site set up for [accounts](docs/ACCOUNTS.md), and keep
your trips on Jaunty's server so they open on any device. Each account
chooses once how they are kept. Standard is readable by the service.
Private is encrypted in your browser with a recovery key that only you
hold, so the service stores your trips and cannot read them.

## What it does

- Shows each trip day by day, with flights, stays, cars, trains and
  activities in one timeline.
- Imports a Flighty CSV, a TripIt calendar file, a TripIt export made
  with TripWaffle's exporter, a saved booking email, pasted flight lines
  or a plain CSV. [The import guide](docs/IMPORTS.md) has the details.
- Asks which flights you boarded before anything counts, so a missed
  flight and its rebooking are not both in your totals. A long history
  can be confirmed in one list.
- Maps your routes and counts airports, countries and continents, with a
  [CO₂ estimate](docs/FOOTPRINT.md) for each flight.
- Keeps your trips in an account you sign in to, readable by the service
  or encrypted with your own recovery key as you choose, with your data
  available to download and the account yours to delete.
- Or, with no account, backs up your log encrypted with a key only you
  hold, so you can open it on another device.
- Shares one trip as a read-only page and a calendar feed that show only
  the items you choose, and that you can switch off.

## What it does not do yet

There is no live flight status, no automatic import from your inbox and
no offline mode. [The coverage guide](docs/COVERAGE.md) compares Jaunty
with TripIt, Flighty and TripWaffle feature by feature, and
[TODO.md](TODO.md) lists the work that is planned.

## Try it

You need Node.js 24.11 or newer.

```sh
npm ci
npm run dev
```

Open the address it prints and choose **Explore a sample log**. Backup
and sharing need the Worker as well, which
[the Cloudflare guide](docs/CLOUDFLARE.md) shows how to run locally and
how to deploy.

- [Running and testing it](docs/DEVELOPMENT.md)
- [How flights are counted](docs/DESIGN.md)
- [Working on Jaunty with coding agents](AGENTS.md)

## Credits and licence

Jaunty's code is [MIT licensed](LICENSE). Airport names, codes and
coordinates come from [Airport Data JS](https://airportdata.dev/) by
Aashish Vivekanand under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map uses
country outlines from [World Atlas](https://github.com/topojson/world-atlas).
The typefaces are DM Sans and Fraunces, both under the SIL Open Font
License. Examples, tests and screenshots use fictional travel records.

Jaunty is an independent project. It is not affiliated with or endorsed
by Flighty, TripIt or TripWaffle, whose names appear here only to
describe the files Jaunty can read.
