# Which flight did you take?

A booking tells us what someone planned. Only the traveler can tell us
whether they boarded. Keep each imported record as evidence and count a
flight once the traveler confirms it. A flight they enter as flown already
has that confirmation.

## The missed flight test

Imagine a weekend in Lisbon. These fictional records all describe travel
from London Heathrow (LHR) to Lisbon (LIS) on 12 June 2025.

| Source          | Flight | Scheduled departure | What the traveler remembers     |
| --------------- | ------ | ------------------- | ------------------------------- |
| original.csv    | JT101  | 08:10               | Missed the flight               |
| replacement.csv | JT207  | 13:45               | Boarded this one                |
| copy.csv        | JT207  | 13:45               | Another copy of the replacement |

Show the two possible departures together.
Explain the match in plain language. “Same route and date. Two records
agree on the afternoon flight.” Show both filenames under that option.
Leave the choice empty. Two confirmations are no stronger proof of boarding
than one.

1. Import all three. The trip, map and recap start at zero.
2. Confirm just the afternoon flight and put it in “Lisbon weekend”.
   Keep the missed booking and both sources available for inspection.
3. Check the trip for one leg, the map for one route and the recap for
   one flight and **Gate 2**. Gate counts distinct airports, including
   connections. A return to Heathrow adds a flight and leaves Gate at 2.
4. Import the files again in reverse order. Nothing needs deciding again.
   The trip name, counts, sources and decision should all be unchanged.
5. Change the decision. All views should agree immediately. Reimporting
   the files should respect the correction.

## How the prototype remembers

The review screen groups original records by direction and date for
comparison. A complete match on both airports, date, flight number,
local time and cancellation status gives one choice with multiple sources.
When details are missing, include the filename, original trip label and
occurrence within that file in the match. Renaming an incomplete file
can therefore produce a new choice. Filename and record number identify
a source in the interface. Matching cannot distinguish two identical rows
at the same position in different files with the same name.

Store the decision and corrected details separately from the original.
Changing the date or trip leaves the import match intact. A manual entry
counts immediately and stays separate from imported evidence. Review a
matching booking before adding it to avoid counting a manual entry twice.
The trip list, map, recap and export all use the same confirmed entries.

A guest's log uses browser storage, so reloads preserve decisions
without an account and without sending travel records to a server.
The sample lives in memory. An account, described below, is the choice
that trades this privacy for opening the same trips anywhere.

## Where guessing goes wrong

- A repeated route on one day can be real. Allow both flights, neither
  or a decision later. Keep unknowns out of the recap.
- An overnight replacement or a different airport may escape the match.
  Make it possible to exclude a booking even when it stands alone.
- A canceled booking is evidence too. Leave it out of totals. A new or
  conflicting record must never silently undo a traveler's choice.
- Keep trip names, source files and rejected bookings out of a public
  recap by default. Let the traveler see what they will share first.

## Product boundaries

Starting with one route should be free on a phone or computer. Travelers
can keep Flighty, TripIt or TripWaffle. File import and manual entry must
work without an account elsewhere. Never request a travel service password.
Verify official access, eligibility and scopes before offering any connection.

Jaunty is a working name. Availability, inbox access and live tracking
remain open. The question for a first
usability session is whether someone can explain why exactly one flight
appears and undo a mistaken choice without losing the source records.

## Plans around the flights

A trip also holds stays, cars, rail and activities. These plans answer a
different question from a flight. Nobody needs to confirm that they
boarded a hotel, so a plan joins its trip as soon as it is saved and
leaves when the traveler removes it. A removed plan that came from a file
stays in storage as removed, so importing the file again cannot restore
it. Plans live under their own storage key and never reach the map, the
footprint, the recap or the flight export.

The overview lists each trip as one timeline, day by day, in local dates.
A stay or a rental appears on its first and last day. Trips that are under
way or still ahead come first, soonest at the top, then past trips from
the most recent back.

A booking that still awaits a decision appears in its trip, marked as
booked, until its departure day has passed. An upcoming trip therefore
reads complete without anyone claiming a flight they have yet to take.
It counts nowhere until confirmed, and once the day is over it returns
to the review list alone.

## Leaving the device

A guest's log stays in the browser unless the traveler does one of two
things, or signs in and adds it to an account.
A backup encrypts the whole log, evidence and decisions included, with an
access key made on the device, and the server holds only the result. The
key is shown once at creation and on request afterwards. There is no
account and no recovery, and the dialog says so. Backing up and loading
are explicit. A second device that is behind is refused and offered the
latest copy, and loading over a log that is not empty asks first.

Sharing sends a separate list for one trip. The traveler ticks the items,
and each carries a title, a date and a time. The trip name, places,
references, notes and source files are left out, and a booking that is
not yet confirmed starts unticked. One trip is shared at a time. Sharing
another reuses the links and the dialog warns that their audience will
see the new trip. Stopping removes the page and the calendar feed.

## Accounts

Most travelers expect to sign in and find their trips. An account stores
the whole log on the server. A Standard account, described here, stores
it where the service can read it, as TripIt does. That reverses the
guest promise. A Private account, described in the next section, keeps
the promise by sealing the log first. The sign-in dialog explains both
before anyone signs in, and the account page says which one applies. Signing in sends no trips.
Those already in the browser stay there until the traveler adds them. A
sign-in service supplies an account identifier and a name, and Google
adds a verified email address. Two sign-ins with one email address are
two accounts.

An account's log is held in memory and never written to browser storage.
Signing out or deleting the account sends the browser back to the guest
page, and other tabs in that browser follow at once. A tab brought back
to the front asks who is signed in and drops its view if the answer
changed. It keeps its view if the server cannot be reached, so a session
ended from another device is only noticed once the tab is online again.
After sign-out the browser holds nothing from the account, which a
cached copy could not promise. Trips saved there as a guest are a
separate log and stay until they are added to an account or cleared.
The cost is that an account needs a connection, so offline access has to
solve storage for accounts separately.

Each change is saved before the page shows it. The server refuses a save
based on an older revision, one from a tab that belongs to a different
account and one with no session, and the form stays open with the reason.
Nothing is retried on the traveler's behalf.

Trips made as a guest are offered to the account, never taken. The offer
shows what the browser holds and adds it to what the account holds. A
booking both know keeps the account's decision and gains any source only
the browser saw, and nothing in the account is removed. The browser's
copy is removed afterwards only if it still matches what was shown. A
sample is never saved, and from inside one the account page offers only
sign-out.

An account shares one trip the same way a guest does, with the same
ticked items and nothing else, and the links belong to the account. The
server keeps the items and not the trip they came from, so after a
reload the page warns that sharing will replace "another trip". Links
made as a guest stay with their access key and are not adopted.

## Standard or Private

An account chooses once how its trips are kept, before anything is
saved. The page shows only that choice, with two equal buttons and
neither preselected, because either default would be the wrong one for
somebody. The answer is saved at once with an empty log, so a reload
cannot ask again, and it stays with the account. Changing it means
deleting the account. A switch is not offered because recovery copies
of a once-readable log would outlive it, and saying otherwise would be
a promise the service cannot keep.

Standard is the account described above. Private seals the log in the
browser with a recovery key, the same way a guest backup is sealed, and
the server stores text it cannot read. The key is made in the browser
and shown once, and nothing is saved until it has been pasted back,
since nobody can return a lost key. The server never receives it. Each
save carries a separate write token derived from the key, so only a
holder of the key can replace the sealed log.

The key is held in memory and nowhere else. A reload or a new device
shows a locked screen with one password field, which a password manager
can fill. It never shows an empty log in place of a locked one. A wrong
key changes nothing. From the locked screen the account can be signed
out or deleted, the only way out for someone who has lost the key.
Keeping the key in the browser would spare the retyping and is left as
its own decision, because a remembered key cannot be revoked from
another device.

A private account shares no trip links for now. The page says what
Private does not hide: who the account belongs to, when it saves and how
much it stores. It also says that the protection depends on the site
sending honest code, which holds against a leaked database and does not
hold against a tampered site.

Open questions: whether a guest's key backup can be opened straight into
an account, whether a passkey can stand in for the recovery key on
devices that support it, and whether a private account can share a trip
with a separate consent step.

## Two footprints

The Footprint view uses confirmed flights and their corrected local
departure dates. Year and trip filters narrow the view without changing
the flight log. Undated flights have their own filter. Airport Data JS
4.1.2 supplies the country or territory and continent for each endpoint.
Connections count, overflights do not, and airport coverage says nothing
about whether a traveler cleared immigration.

For the [carbon estimate](FOOTPRINT.md), apply the
[EPA 2025 Table 10](https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf#page=5)
air factors to unrounded great-circle statute miles for each leg with no
routing adjustment. The factors come from Defra 2022 and reflect 2018
activity. Show direct combustion CO₂ per passenger and explain the
omissions alongside it. Keep flight-level estimates and private trip
labels out of the printed recap.
