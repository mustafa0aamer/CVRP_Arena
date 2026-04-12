// ═══════════════════════════════════════════════════════════
//  config.js — PUBLIC credentials only
//  Safe to commit to a PRIVATE GitHub repo.
//  Passwords live in Supabase Vault (never in this file).
// ═══════════════════════════════════════════════════════════

const SUPABASE_URL = 'https://xufbvycochstubnnovvj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh1ZmJ2eWNvY2hzdHVibm5vdnZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU5NzUwMjIsImV4cCI6MjA5MTU1MTAyMn0._n6IHDw9yMeMWBSwgvM0F9nGtQzbmtE9gILJHnhJGmU';

// NOTE: The anon key above is intentionally public — Supabase designed it this way.
// Security is enforced by Row Level Security (RLS) policies in the database,
// and by Edge Functions that handle all sensitive operations (login, mutations).
