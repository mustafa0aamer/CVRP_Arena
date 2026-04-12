// supabase/functions/admin-login/index.ts
// Verifies admin password against Supabase secrets — password never lives in client JS.
// Deploy: supabase functions deploy admin-login
// Set secrets: supabase secrets set ADMIN_PASSWORD=xxx DR_ADMIN_PASSWORD=yyy

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { password } = await req.json();

    const ADMIN_PASSWORD    = Deno.env.get("ADMIN_PASSWORD") ?? "";
    const DR_ADMIN_PASSWORD = Deno.env.get("DR_ADMIN_PASSWORD") ?? "";
    const DR_SALLY_PASSWORD = Deno.env.get("DR_SALLY_PASSWORD") ?? "";

    const ok = (password === ADMIN_PASSWORD || password === DR_ADMIN_PASSWORD || password === DR_SALLY_PASSWORD) && password.length > 0;

    if (!ok) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Generate a session token valid for 12 hours
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

    // Store token in admin_sessions table (service role bypasses RLS)
    const db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    await db.from("admin_sessions").insert({ token, expires_at: expiresAt });

    // Clean up expired sessions
    await db.from("admin_sessions").delete().lt("expires_at", new Date().toISOString());

    return new Response(JSON.stringify({ ok: true, token }), {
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
