-- Keep private backups independent from the optional public itinerary.
CREATE TABLE backups (
  owner TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL,
  ciphertext TEXT NOT NULL
);

CREATE TABLE itineraries (
  owner TEXT PRIMARY KEY NOT NULL,
  token TEXT UNIQUE NOT NULL,
  items TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated TEXT NOT NULL
);
