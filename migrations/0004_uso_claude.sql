-- Requests sent to Claude per day, to keep the daily cost under a limit (worker/claude.js).
CREATE TABLE IF NOT EXISTS uso_claude (
  dia TEXT PRIMARY KEY,
  pedidos INTEGER NOT NULL DEFAULT 0
);
