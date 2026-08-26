-- One row per tracked item per minute.
-- WITHOUT ROWID keeps (item, ts) as the clustered key, so a range read for one
-- item is a single index walk and there's no second index to pay writes for.
CREATE TABLE IF NOT EXISTS ticks (
  item TEXT NOT NULL,
  ts INTEGER NOT NULL, -- unix seconds, floored to the minute
  bid REAL NOT NULL,
  ask REAL NOT NULL,
  buys_week INTEGER NOT NULL, -- insta-buys over the last 7 days
  sells_week INTEGER NOT NULL, -- insta-sells over the last 7 days
  PRIMARY KEY (item, ts)
) WITHOUT ROWID;
