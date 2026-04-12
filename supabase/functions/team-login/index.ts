// supabase/functions/team-login/index.ts
// Verifies team credentials. Returns team data WITHOUT the password field.
// Deploy: supabase functions deploy team-login

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { college_id, password } = await req.json();

    // Use service role key — can read passwords for verification, but NEVER returns them
    const db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data, error } = await db
      .from("teams")
      .select("id, college_id, team_name, best_score, best_routes, submission_count, last_submitted_at")
      .eq("college_id", String(college_id).toUpperCase().trim())
      .eq("password", password)
      .single();

    if (error || !data) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid College ID or password" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Return team data — password field is NOT in the SELECT, so it's never included
    return new Response(JSON.stringify({ ok: true, team: data }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
