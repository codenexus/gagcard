CREATE TABLE cards (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0,
  gift TEXT,
  CHECK (active = 0 OR gift IS NOT NULL)
);
