# Run Jaunty

Use Node.js 24.11 or newer with npm. The airport data package also supports
Node.js 22 from 22.18 onward. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Choose **Explore a sample log** to see
15 fictional flights. Filter by year or trip, open a continent and inspect
the [CO₂ estimates](FOOTPRINT.md) in **Flight breakdown**. Exit the sample
to get back to the start.

Choose **Try the sample** for the Lisbon rebooking exercise. Check the afternoon departure, enter “Lisbon weekend” and confirm.
**Reimport sample** should leave one flight. **Recap** should show Gate 2.
**Exit sample** discards the example. See [the design note](DESIGN.md)
for the full scenario.

Choose **Add a plan** to put a stay, a car, a train or an activity on a
trip. Give it the same trip name as the flights it belongs with. The
sample log's **Overview** shows two trips with plans.

To exercise persistence, use **Import trips** and select `original.csv`,
`replacement.csv` and `copy.csv` from `examples/` in a fresh browser profile. Reload and import them again.
Flights and plans live in local storage for this browser profile and site address,
including its port. Clearing browser data removes it. Export CSV saves
confirmed flights and trip names only. Keep original files separately.

Backup and sharing need the Worker, which `npm run dev` does not start.
Follow [the Cloudflare guide](CLOUDFLARE.md) to run it locally, then use
**On this device** and the share button on a trip.

## CSV

Use UTF-8, commas, a header and one departure per row. Only `from` and
`to` are required. Supply three-letter airport codes, the local departure
date and 24-hour time when known. Use the same trip name to group legs.

```csv
from,to,date,time,number,trip,status
LHR,LIS,2025-06-12,13:45,JT207,Lisbon weekend,
LIS,LHR,2025-06-15,09:00,JT210,Lisbon weekend,canceled
```

Blank lines and extra columns are ignored. Both `canceled` and `cancelled`
are excluded. Other statuses need a decision. A malformed row or unknown
airport keeps the entire batch out of the log. Check the reported file
and record number, correct it and try again. No provider-specific file
format or account connection is assumed.

## Checks

- `npm run check` checks formatting, runs the Node tests and builds the
  static site in `dist/`. The scripts generate a compact local airport
  directory automatically before development, testing and building.
- `npm run e2e` requires Google Chrome. Playwright builds and serves the
  site on 127.0.0.1 port 4178 and runs headless desktop and phone layouts.
  Set `JAUNTY_E2E_PORT` to another port to run it from a second worktree.
  Screenshots in `.evidence/` are replaced on each run. For a local
  Playwright Chromium installation use `PLAYWRIGHT_CHANNEL=chromium npm run e2e`.
- Inspect the screenshots and walk through the decision with a traveler
  before drawing conclusions about clarity. Phone emulation and print CSS
  checks do not exercise a physical Android device or a print dialog.

Jaunty's code is [MIT licensed](../LICENSE). The airport directory uses
names, codes and coordinates from [Airport Data JS](https://airportdata.dev/)
by Aashish Vivekanand under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
It omits other fields and may lack historical airports. The map uses
World Atlas country outlines. Vite emits dependency notices with the build.
