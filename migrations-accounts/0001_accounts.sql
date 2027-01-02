-- Accounts of renters, in a database of their own: personal data stays out of the public dataset (ADR 0005).

-- The first four tables belong to Better Auth, which reads these names. Its days and times are ISO text.
CREATE TABLE IF NOT EXISTS "user" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL,
  "image" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expiresAt" DATE NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "account" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" DATE,
  "refreshTokenExpiresAt" DATE,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" DATE NOT NULL,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" ("userId");
CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" ("userId");
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");

CREATE TABLE IF NOT EXISTS saved_buildings (
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  bbl TEXT NOT NULL,
  -- Milliseconds since 1970. The later change wins.
  changed_at INTEGER NOT NULL,
  -- A `SavedBuilding` as JSON. NULL once the person took it out, so that their other devices drop it too.
  building_json TEXT,
  PRIMARY KEY (user_id, bbl)
);

-- How to email a person about their alerts, and how far the daily job got. A person gets a row with the first alert.
CREATE TABLE IF NOT EXISTS alert_settings (
  user_id TEXT PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  -- frequency: daily | weekly
  frequency TEXT NOT NULL DEFAULT 'daily',
  is_stopped INTEGER NOT NULL DEFAULT 0,
  -- Stands in the links that stop the emails, so that they work without signing in.
  stop_token TEXT NOT NULL UNIQUE,
  last_checked_on TEXT,
  last_sent_on TEXT
);

CREATE TABLE IF NOT EXISTS alerts (
  alert_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  -- kind: search | affordable | saved
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  -- The filters as the API reads them. Empty for `saved`.
  query TEXT NOT NULL DEFAULT '',
  -- The page of the app that shows the same homes.
  page TEXT NOT NULL,
  tells_drops INTEGER NOT NULL DEFAULT 1,
  is_on INTEGER NOT NULL DEFAULT 1,
  created_on TEXT NOT NULL,
  last_checked_on TEXT,
  -- Set by "Remove". The daily job deletes the row a day later, so "Undo" can bring it back.
  removed_on TEXT
);

CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts (user_id);

-- The homes that an alert has found. One that is not here is new, and a lower rent is a drop.
CREATE TABLE IF NOT EXISTS alert_homes (
  alert_id TEXT NOT NULL REFERENCES alerts (alert_id) ON DELETE CASCADE,
  home_key TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  href TEXT NOT NULL,
  rent INTEGER,
  -- The rent before a drop.
  previous_rent INTEGER,
  -- news: new | drop, or NULL for a home that was there when the alert began
  news TEXT,
  news_on TEXT,
  -- NULL while the news waits for the next email.
  told_on TEXT,
  last_matched_on TEXT NOT NULL,
  PRIMARY KEY (alert_id, home_key)
);

-- Counts for the owner, with no person attached. name: emails-sent | emails-stopped
CREATE TABLE IF NOT EXISTS daily_totals (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (day, name)
);
