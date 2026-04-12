// ═══════════════════════════════════════════════════════════
//  config.js — PUBLIC credentials only
//  Safe to commit to a PRIVATE GitHub repo.
//  Passwords live in Supabase Vault (never in this file).
// ═══════════════════════════════════════════════════════════

const SUPABASE_URL      = 'https://zzptxvdnxilvirfdkdnx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp6cHR4dmRueGlsdmlyZmRrZG54Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5MDcxNjIsImV4cCI6MjA5MDQ4MzE2Mn0.2JJ_Kp_ttvbNL70h_869uFfSYKJcuOsozZmo1oTBNLU';

// NOTE: The anon key above is intentionally public — Supabase designed it this way.
// Security is enforced by Row Level Security (RLS) policies in the database,
// and by Edge Functions that handle all sensitive operations (login, mutations).
