# How Jaunty measures a flight

Each confirmed flight contributes one leg using its corrected airports.
Log a connection as two legs. The connecting airport counts once toward
Gate and twice in the airport rankings, for the arrival and departure.
A return flight adds another leg to the same airport pair.

The [airport directory](DEVELOPMENT.md#checks) supplies country or territory
and continent codes. Connections count even if you stayed airside. An old
code missing from the directory still counts toward Gate. Only known
airports contribute to country and continent totals. For example, the
directory puts Honolulu (HNL) in the United States and Oceania. A flight
from San Francisco to Honolulu adds two continents and one country.

Jaunty skips distance
and emissions for legs with a missing airport or two airports at the same
coordinates.

## Distance and emissions

Jaunty estimates the shortest path over a sphere of radius 6,371.0088 km
between airport coordinates. For each leg, it divides that distance by
1.609344 to get miles, then multiplies the unrounded miles by the factor
for one passenger. It adds the results before rounding for display.

| Leg length in miles | Band   | kg CO₂ per passenger-mile |
| ------------------- | ------ | ------------------------: |
| Under 300           | Short  |                     0.207 |
| 300 to under 2,300  | Medium |                     0.129 |
| 2,300 and above     | Long   |                     0.163 |

[Table 10 of the US EPA’s 2025 emission factors](https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf#page=5)
uses UK Defra’s 2022 factors based on 2018 activity data. Jaunty applies
the same averages to all years. Estimates cover direct CO₂ from burning
fuel. They exclude fuel production, other gases and contrail effects.
Actual routing, aircraft, cabin class and occupancy vary. The steps between
bands can make a slightly longer flight look cleaner.
