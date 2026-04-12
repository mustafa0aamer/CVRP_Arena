// supabase/functions/admin-action/index.ts
// Handles ALL admin mutations. Verifies session token before acting.
// Deploy: supabase functions deploy admin-action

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

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { token, action, params } = await req.json();

    // ── Verify admin session token ──────────────────────────
    const db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: session } = await db
      .from("admin_sessions")
      .select("expires_at")
      .eq("token", token)
      .single();

    if (!session || new Date(session.expires_at) < new Date()) {
      return json({ ok: false, error: "Invalid or expired admin session. Please log in again." }, 401);
    }

    // ── Dispatch action ─────────────────────────────────────
    switch (action) {

      case "createTeam": {
        const { college_id, team_name, password } = params;
        if (!college_id || !team_name || !password)
          return json({ ok: false, error: "Fill all fields" }, 400);
        const { error } = await db.from("teams").insert({
          college_id: college_id.toUpperCase().trim(),
          team_name: team_name.trim(),
          password,
        });
        if (error) return json({ ok: false, error: error.message }, 400);
        return json({ ok: true });
      }

      case "bulkCreateTeams": {
        const { lines } = params; // string[]  each: "COLLEGE_ID,Name,password"
        let created = 0, failed = 0;
        for (const line of lines) {
          const [cid, name, pwd] = line.split(",").map((s: string) => s?.trim());
          if (!cid || !name || !pwd) { failed++; continue; }
          const { error } = await db.from("teams").insert({
            college_id: cid.toUpperCase(), team_name: name, password: pwd,
          });
          if (error) failed++; else created++;
        }
        return json({ ok: true, created, failed });
      }

      case "resetTeam": {
        const { id } = params;
        await db.from("submissions").delete().eq("team_id", id);
        await db.from("teams").update({
          best_score: null, best_routes: null, submission_count: 0, last_submitted_at: null,
        }).eq("id", id);
        return json({ ok: true });
      }

      case "deleteTeam": {
        const { id } = params;
        await db.from("submissions").delete().eq("team_id", id);
        await db.from("teams").delete().eq("id", id);
        return json({ ok: true });
      }

      case "resetAll": {
        await db.from("submissions").delete().neq("id", "00000000-0000-0000-0000-000000000000");
        await db.from("problem_leaderboards").delete().neq("id", "00000000-0000-0000-0000-000000000000");
        await db.from("teams").update({ created_at: new Date().toISOString() }).neq("id", "00000000-0000-0000-0000-000000000000");
        return json({ ok: true });
      }

      case "toggleFreeze": {
        const { frozen } = params;
        await db.from("settings").upsert({ key: "frozen", value: String(frozen) });
        return json({ ok: true });
      }

      case "updateProblemConfig": {
        // This is used for creating new generated or imported problems.
        const { config } = params;
        const name = config.name || `Rand-N${config.num_customers}-K${config.num_vehicles}-S${config.seed || 0}`;
        const { data: newProblem, error } = await db.from("problems").insert({
            name,
            config
        }).select("id").single();
        if (error) return json({ ok: false, error: error.message }, 400);

        await db.from("settings").upsert({ key: "active_problem_id", value: newProblem.id });
        return json({ ok: true, problem_id: newProblem.id });
      }
      
      case "setActiveProblem": {
        const { problem_id } = params;
        await db.from("settings").upsert({ key: "active_problem_id", value: problem_id });
        return json({ ok: true });
      }

      case "updateLeaderboardColumns": {
        const { columns } = params;
        await db.from("settings").upsert({ key: "leaderboard_columns", value: JSON.stringify(columns) });
        return json({ ok: true });
      }

      default:
        return json({ ok: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    return json({ ok: false, error: String(err) }, 400);
  }
});
