# CVRP Arena v2 — One-Time Setup Guide

## Step 1 — Supabase Database

1. Go to **supabase.com** → your project → **SQL Editor → New Query**
2. Paste the contents of `schema_v2.sql` → click **Run**

---

## Step 2 — Supabase Edge Functions (one-time, ~10 min)

### 2a. Install Supabase CLI

```bash
# Windows (PowerShell)
winget install Supabase.CLI
# OR download from: https://github.com/supabase/cli/releases
```

### 2b. Login and link your project

```bash
supabase login
supabase link --project-ref zzptxvdnxilvirfdkdnx
```
*(Replace `zzptxvdnxilvirfdkdnx` with your actual project ref from Supabase → Settings → General)*

### 2c. Set the secret passwords (stored in Supabase Vault — never in any file)

```bas
supabase secrets set ADMIN_PASSWORD=
supabase secrets set DR_ADMIN_PASSWORD=
```

> ⚠️ Choose strong passwords. These are the ONLY place the passwords exist.

### 2d. Deploy all Edge Functions

Run these from the `d:\CI_GA_competition - Copy` folder:

```bash
supabase functions deploy admin-login
supabase functions deploy team-login
supabase functions deploy admin-action
supabase functions deploy submit-solution
```

---

## Step 3 — Netlify Deployment

1. Push your project folder to your **private** GitHub repository
2. Go to **netlify.com** → **Add new site → Import from Git**
3. Select your repository → deploy settings:
   - Build command: *(leave empty)*
   - Publish directory: `.` (the root folder)
4. Click **Deploy**

### Verify everything works

- Open your Netlify URL
- Try logging in as ADMIN with the password you set in Step 2c
- Try the Problem View and Leaderboard

---

## Second Admin Setup

No additional setup needed. The second admin just opens the site and logs in:
- College ID: `ADMIN`
- Password: whichever admin password you gave them

They get full admin panel access. No CLI, no Supabase account needed.

---

## Updating Passwords Later

To change admin passwords:
```bash
supabase secrets set ADMIN_PASSWORD=new-password-here
supabase secrets set DR_ADMIN_PASSWORD=new-dr-password
```
Changes take effect immediately — no redeployment needed.
