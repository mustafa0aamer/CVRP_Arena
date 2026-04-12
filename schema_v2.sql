-- ============================================================
--  CVRP Competition — Supabase Schema v2
--  Run this in: Supabase Dashboard → SQL Editor → New Query
--  (If upgrading from v1, see the ALTER TABLE sections below)
-- ============================================================

-- ── Teams table ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS teams (
  id                 uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  college_id         text         UNIQUE NOT NULL,
  password           text         NOT NULL,
  team_name          text         NOT NULL,
  created_at         timestamptz  DEFAULT now()
  -- (best_score, best_routes, etc. move to problem_leaderboards)
);

-- ── Problems table ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS problems (
  id                 uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  name               text         NOT NULL,
  config             jsonb        NOT NULL,
  created_at         timestamptz  DEFAULT now()
);

-- ── Submissions table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS submissions (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  team_id         uuid        REFERENCES teams(id) ON DELETE CASCADE,
  problem_id      uuid        REFERENCES problems(id) ON DELETE CASCADE,
  college_id      text        NOT NULL,
  routes          jsonb       NOT NULL,
  score           float8      NOT NULL,
  is_improvement  boolean     DEFAULT false,
  source_code     text,
  submitted_at    timestamptz DEFAULT now()
);

-- ── Problem Leaderboards (Cache Table) ────────────────────────
CREATE TABLE IF NOT EXISTS problem_leaderboards (
  id                uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  team_id           uuid        REFERENCES teams(id) ON DELETE CASCADE,
  problem_id        uuid        REFERENCES problems(id) ON DELETE CASCADE,
  college_id        text        NOT NULL,
  team_name         text        NOT NULL,
  best_score        float8      NOT NULL,
  best_routes       jsonb,
  submission_count  int         DEFAULT 0,
  last_submitted_at timestamptz DEFAULT now(),
  UNIQUE(team_id, problem_id)
);

-- ── Settings table ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  key    text PRIMARY KEY,
  value  text NOT NULL
);

-- ── Default settings ──────────────────────────────────────────
INSERT INTO settings (key, value) VALUES ('frozen', 'false')
  ON CONFLICT (key) DO NOTHING;

INSERT INTO settings (key, value) VALUES ('leaderboard_columns',
  '{"rank":true,"team_name":true,"college_id":true,"best_score":true,"submissions":true,"last_update":true}')
  ON CONFLICT (key) DO NOTHING;

INSERT INTO settings (key, value) VALUES ('problem_config',
  '{"num_customers":100,"num_vehicles":5,"capacities_mode":"uniform","vehicle_capacity":120,"vehicle_capacities":[120,120,120,120,120],"node_type":"coordinates","seed":42}')
  ON CONFLICT (key) DO NOTHING;

-- ── Public view (no password column) ─────────────────────────
CREATE OR REPLACE VIEW team_public AS
  SELECT id, college_id, team_name, created_at
  FROM teams;

CREATE OR REPLACE VIEW submissions_public AS
  SELECT s.id, s.problem_id, s.college_id, t.team_name, s.score, s.submitted_at 
  FROM submissions s
  JOIN teams t ON s.team_id = t.id;

-- Grant permissions for new view (similar to team_public)
GRANT SELECT ON submissions_public TO anon, authenticated;


-- ── Row Level Security ────────────────────────────────────────
-- Blocks direct anon access to the teams table (passwords hidden)
ALTER TABLE teams        ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions  ENABLE ROW LEVEL SECURITY;

-- teams: NO anon policies → all access goes through Edge Functions
-- (service role used by Edge Functions bypasses RLS automatically)

-- submissions: allow anon INSERT (teams submit) + full SELECT (no passwords)
CREATE POLICY "submissions_insert" ON submissions
  FOR INSERT WITH CHECK (true);

CREATE POLICY "submissions_select" ON submissions
  FOR SELECT USING (true);

-- settings: public read (frozen flag, problem config, column config)
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings_read" ON settings FOR SELECT USING (true);

-- problems: public read
ALTER TABLE problems ENABLE ROW LEVEL SECURITY;
CREATE POLICY "problems_read" ON problems FOR SELECT USING (true);


-- ── Grant anon access to the public view ─────────────────────
GRANT SELECT ON team_public TO anon;

-- ── Realtime ─────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE settings;
ALTER PUBLICATION supabase_realtime ADD TABLE problem_leaderboards;
-- Note: Realtime UI now subscribes to problem_leaderboards instead of team_public / teams

-- ── Admin sessions table (JWT-less session tokens) ────────────
CREATE TABLE IF NOT EXISTS admin_sessions (
  token       text        PRIMARY KEY,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz DEFAULT now()
);
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
-- No anon policies on admin_sessions: only Edge Functions (service role) can access it
