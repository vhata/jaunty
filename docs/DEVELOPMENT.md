# Run Jaunty

Use Node.js 24 or newer with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Choose **Try the sample** for fictional
data. Check the afternoon departure, enter “Lisbon weekend” and confirm.
**Reimport sample** should leave one flight. **Recap** should show Gate 2.
**Exit sample** discards the example. See [the design note](DESIGN.md)
for the full scenario.

To exercise persistence, use **Import CSV** and select all three files in
`examples/` in a fresh browser profile. Reload and import them again.
The log lives in local storage for this browser profile and site address,
including its port. Clearing browser data removes it. Export CSV saves
confirmed flights and trip names only. Keep original files separately.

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

Run `npm test` for the Node suite and `npm run build` to generate the static
site in `dist/`. Both commands generate the local airport directory.

Jaunty's code is [MIT licensed](../LICENSE). The airport directory uses
names, codes and coordinates from [Airport Data JS](https://airportdata.dev/)
by Aashish Vivekanand under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
It omits other fields and may lack historical airports. The map uses
World Atlas country outlines. Vite emits dependency notices with the build.
