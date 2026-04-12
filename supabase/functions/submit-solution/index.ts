// supabase/functions/submit-solution/index.ts
// Validates + stores a team's submission, updates best score if improved.
// Deploy: supabase functions deploy submit-solution

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

// ── LCG random number generator (must match client) ──────────
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
}

function buildProblem(cfg: Record<string, any>) {
  if (cfg.is_custom) {
    const depot = cfg.depot as any;
    const customers = cfg.customers as any[];
    return { depot, customers, allNodes: cfg.allNodes || [depot, ...customers] };
  }
  const n = Number(cfg.num_customers) || 100;
  const seed = Number(cfg.seed) || 42;
  const rng = lcg(seed);
  const depot = { id: 0, x: 50, y: 50, demand: 0 };
  const customers = Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    x: parseFloat((rng() * 96 + 2).toFixed(2)),
    y: parseFloat((rng() * 96 + 2).toFixed(2)),
    demand: Math.floor(rng() * 10) + 1,
  }));
  return { depot, customers, allNodes: [depot, ...customers] };
}

function getCapacity(cfg: Record<string, unknown>, routeIdx: number): number {
  if (cfg.capacities_mode === "per_vehicle") {
    const caps = cfg.vehicle_capacities as number[];
    return caps[routeIdx] ?? 0;
  }
  return Number(cfg.vehicle_capacity) || 120;
}

function validateRoutes(routes: unknown[], cfg: Record<string, unknown>, allNodes: { id: number; demand: number }[]) {
  const n = Number(cfg.num_customers) || 100;
  const maxVehicles = Number(cfg.num_vehicles) || 5;
  if (!Array.isArray(routes)) return "Top-level value must be an array of routes";
  if (routes.length === 0) return "No routes provided";
  if (routes.length > maxVehicles) return `Too many vehicles: got ${routes.length}, max ${maxVehicles}`;
  const visited = new Set<number>();
  for (let v = 0; v < routes.length; v++) {
    if (!Array.isArray(routes[v])) return `Route ${v + 1} is not an array`;
    const cap = getCapacity(cfg, v);
    let load = 0;
    for (const id of routes[v] as number[]) {
      if (!Number.isInteger(id) || id < 1 || id > n)
        return `Invalid customer ID "${id}" in route ${v + 1}`;
      if (visited.has(id)) return `Customer ${id} appears in multiple routes`;
      visited.add(id);
      load += allNodes[id].demand;
    }
    if (load > cap) return `Vehicle ${v + 1} over capacity: demand=${load}, limit=${cap}`;
  }
  if (visited.size !== n) {
    const missing: number[] = [];
    for (let i = 1; i <= n; i++) if (!visited.has(i)) missing.push(i);
    return `${n - visited.size} unvisited customers. First missing: ${missing.slice(0, 8).join(", ")}`;
  }
  return null;
}

function scoreRoutes(routes: number[][], allNodes: { x: number; y: number }[], depot: { x: number; y: number }) {
  return routes.reduce((tot, route) => {
    if (!route.length) return tot;
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
    let d = dist(depot, allNodes[route[0]]);
    for (let i = 0; i < route.length - 1; i++) d += dist(allNodes[route[i]], allNodes[route[i + 1]]);
    d += dist(allNodes[route[route.length - 1]], depot);
    return tot + d;
  }, 0);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { team_id, college_id, routes, source_code } = await req.json();

    const db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // ── Load active problem ───────────────────────────────────
    const { data: activeIdRow } = await db.from("settings").select("value").eq("key", "active_problem_id").single();
    if (!activeIdRow) return json({ ok: false, error: "No active problem set" }, 400);
    const active_problem_id = activeIdRow.value;

    const { data: problem } = await db.from("problems").select("config").eq("id", active_problem_id).single();
    if (!problem) return json({ ok: false, error: "Failed to load active problem config" }, 500);
    
    const cfg = problem.config;

    const { depot, customers, allNodes } = buildProblem(cfg);

    // ── Validate ──────────────────────────────────────────────
    const err = validateRoutes(routes, cfg, allNodes);
    if (err) return json({ ok: false, error: err }, 400);

    const score = scoreRoutes(routes as number[][], allNodes as { x: number; y: number }[], depot);

    // ── Fetch current best FOR THIS PROBLEM ───────────────────
    const { data: teamDetails } = await db.from("teams").select("team_name").eq("id", team_id).single();
    if (!teamDetails) return json({ ok: false, error: "Team not found" }, 404);

    const { data: teamStats } = await db
      .from("problem_leaderboards")
      .select("id, best_score, submission_count")
      .eq("team_id", team_id)
      .eq("problem_id", active_problem_id)
      .maybeSingle();

    const prev_best = teamStats?.best_score;
    const improved = prev_best == null || score < prev_best;
    const newCount = (teamStats?.submission_count || 0) + 1;

    // ── Insert submission ─────────────────────────────────────
    await db.from("submissions").insert({
      team_id,
      problem_id: active_problem_id,
      college_id,
      routes,
      score,
      is_improvement: improved,
      source_code: source_code || null,
    });

    // ── Update Problem Leaderboard Cache ──────────────────────
    if (teamStats) {
      await db.from("problem_leaderboards").update({
        submission_count: newCount,
        last_submitted_at: new Date().toISOString(),
        ...(improved ? { best_score: score, best_routes: routes } : {})
      }).eq("id", teamStats.id);
    } else {
      await db.from("problem_leaderboards").insert({
        team_id,
        problem_id: active_problem_id,
        college_id,
        team_name: teamDetails.team_name,
        best_score: score,
        best_routes: routes,
        submission_count: newCount
      });
    }

    // (Track global last active for the team optionally)
    await db.from("teams").update({ created_at: new Date().toISOString() }).eq("id", team_id);

    return json({ ok: true, improved, score, prev: prev_best, team: { ...teamDetails, best_score: improved ? score : prev_best } });
  } catch (err) {
    return json({ ok: false, error: String(err) }, 400);
  }
});
