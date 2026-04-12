-- ============================================================
--  CVRP Competition — Supabase Schema
--  Run this in: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- Teams (one row per team)
CREATE TABLE IF NOT EXISTS teams (
  id                 uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  college_id         text         UNIQUE NOT NULL,
  password           text         NOT NULL,
  team_name          text         NOT NULL,
  best_score         float8,
  best_routes        jsonb,
  submission_count   int          DEFAULT 0,
  last_submitted_at  timestamptz,
  created_at         timestamptz  DEFAULT now()
);

-- All submissions (history log)
CREATE TABLE IF NOT EXISTS submissions (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  team_id         uuid        REFERENCES teams(id) ON DELETE CASCADE,
  college_id      text        NOT NULL,
  routes          jsonb       NOT NULL,
  score           float8      NOT NULL,
  is_improvement  boolean     DEFAULT false,
  submitted_at    timestamptz DEFAULT now()
);

-- Settings (key-value store for admin controls)
CREATE TABLE IF NOT EXISTS settings (
  key    text PRIMARY KEY,
  value  text NOT NULL
);

-- Default settings
INSERT INTO settings (key, value) VALUES ('frozen', 'false')
  ON CONFLICT (key) DO NOTHING;

-- ── Disable Row Level Security (fine for classroom use) ──────
ALTER TABLE teams       DISABLE ROW LEVEL SECURITY;
ALTER TABLE submissions DISABLE ROW LEVEL SECURITY;
ALTER TABLE settings    DISABLE ROW LEVEL SECURITY;

-- ── Enable Realtime on the tables that drive live updates ────
-- (If these fail with "already exists", that's fine — ignore)
ALTER PUBLICATION supabase_realtime ADD TABLE teams;
ALTER PUBLICATION supabase_realtime ADD TABLE settings;

-- ── Optional: seed a test team to verify login works ─────────
-- INSERT INTO teams (college_id, team_name, password)
-- VALUES ('TEST01', 'Test Team', 'testpass');
