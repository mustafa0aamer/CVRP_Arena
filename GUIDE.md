# Developer Guide — CVRP Arena v2

> Quick reference for finding and changing specific things in the codebase.

---

## File Map

| File | Purpose |
|---|---|
| `index.html` | Thin HTML shell — loads scripts in order. No logic here. |
| `style.css` | All CSS styles, variables, responsive breakpoints |
| `app.js` | All React application logic (the entire frontend) |
| `config.js` | Public Supabase URL + anon key (safe to commit to private repo) |
| `favicon.svg` | Tab icon — replace with your own SVG/PNG |
| `schema_v2.sql` | Supabase database schema — run once to set up |
| `supabase/functions/admin-login/` | Edge Function: verifies admin password |
| `supabase/functions/team-login/` | Edge Function: verifies team credentials |
| `supabase/functions/admin-action/` | Edge Function: all admin DB mutations |
| `supabase/functions/submit-solution/` | Edge Function: validates + stores submissions |
| `SETUP.md` | One-time deployment instructions |
| `GUIDE.md` | This file |

---

## Where to Change Specific Things

### 🎨 Colors / Theme
**File:** `style.css`, lines 1–30 (`:root` block)
```css
:root {
  --bg:       #020209;    /* Page background */
  --surface:  #0a0a1e;    /* Card background */
  --primary:  #00ff88;    /* Green accent (scores, buttons) */
  --cyan:     #00d4ff;    /* Cyan accent (customers, IDs) */
  --amber:    #ffbe00;    /* Amber accent (admin, warnings) */
  --red:      #ff3355;    /* Red (errors, danger) */
  --text:     #d0d8ff;    /* Main text color */
  --muted:    #5a6090;    /* Secondary text */
}
```

### 🔤 Fonts
**File:** `style.css` and `index.html`

Body font (currently **Inter**):
- `style.css` line ~10: `--font-m: 'Inter', system-ui, sans-serif;`
- `index.html` Google Fonts link: change `Inter` to any other font name

Heading font (currently **Orbitron**):
- `style.css` line ~10: `--font-h: 'Orbitron', monospace;`

Font sizes:
- Body: `style.css` → `body { font-size: 15px; }`
- Inputs: `style.css` → `.input { font-size: 15px; }`
- Section titles: `style.css` → `.section-title { font-size: 20px; }`

### 📱 Mobile Breakpoints
**File:** `style.css`, bottom section
- Tablet (≤ 900px): grids go from 3-col to 2-col
- Mobile (≤ 680px): single column, hamburger menu appears, tables scroll

### 🏆 Leaderboard Table
**File:** `app.js` → `LeaderboardView` component (~line 70)
- Column visibility is controlled dynamically via the Admin → Leaderboard Cols tab
- Podium (top 3 cards) is the `PodiumCard` sub-component inside `LeaderboardView`
- Score color/size: `.score-val` class in `style.css`
- Rank medal icons: emoji 🥇🥈🥉 inside `LeaderboardView`

### 📐 Problem Configuration (default values)
**File:** `app.js`, top of file:
```js
const DEFAULT_CONFIG = {
  num_customers: 100,
  num_vehicles: 5,
  capacities_mode: 'uniform',
  vehicle_capacity: 120,
  seed: 42,
  node_type: 'coordinates',
  ...
};
```
These are the **fallback** values used before the database loads. The **live** values come from Admin → Problem Editor and are stored in Supabase `settings`.

### 📤 Submission Logic
**File:** `app.js` → `SubmitView` component
- JSON textarea: first textarea in the form
- Code paste textarea: second textarea (optional, stored only)
- Validation runs client-side in `validateRoutes()` (mirrors server logic)
- Actual submission and server-side validation: `supabase/functions/submit-solution/index.ts`

### 🔐 Admin Panel
**File:** `app.js` → `AdminView` component (and its sub-tabs)
- `ProblemEditorTab`: problem configuration UI
- `LeaderboardSettingsTab`: column toggle UI
- Teams tab, Submissions tab, Add Team, Bulk Import: all inside `AdminView`
- Admin mutations: all call `admin-action` Edge Function via `db.functions.invoke()`

### 🛡️ Admin Password
- Stored in **Supabase Vault** (not in any file)
- Change with: `supabase secrets set ADMIN_PASSWORD=new-password`
- Second admin password: `supabase secrets set DR_ADMIN_PASSWORD=new-password`

### 🔑 Supabase Credentials
**File:** `config.js`
```js
const SUPABASE_URL      = 'https://...supabase.co';
const SUPABASE_ANON_KEY = 'eyJ...';
```
The anon key is designed to be public — security is enforced by RLS policies and Edge Functions.

### ⚡ Edge Functions
Each function is a standalone Deno TypeScript file:
- `admin-login/index.ts` — verifies admin password → returns session token
- `team-login/index.ts` — verifies team credentials → returns team data (no password)
- `admin-action/index.ts` — handles all admin DB mutations with service role key
- `submit-solution/index.ts` — validates solution server-side, stores submission + code

To redeploy after changes:
```bash
supabase functions deploy <function-name>
```

### 🗄️ Database Schema
**File:** `schema_v2.sql`

Key tables:
- `teams` — all team data (RLS enabled, no direct anon access)
- `team_public` — VIEW of teams without password (anon-readable for leaderboard)
- `submissions` — all submissions including `routes` (JSON) and `source_code` (text)
- `settings` — key-value store: `frozen`, `problem_config`, `leaderboard_columns`
- `admin_sessions` — session tokens created by `admin-login` Edge Function

### 🌐 Site Name / Logo
**File:** `app.js`
```jsx
<button className="logo" onClick={()=>nav('leaderboard')}>
  GA<span>·</span>CHAMP
</button>
```
Change `CVRP·ARENA` to whatever you want. The `<span>` colors the dot differently.

**Page title (browser tab):** `index.html` → `<title>CVRP·ARENA — CVRP Arena</title>`

### 🖼️ Favicon
**File:** `favicon.svg` — replace with your own image.
For a PNG instead: in `index.html`, change `<link rel="icon" href="favicon.svg" type="image/svg+xml">` to `<link rel="icon" href="favicon.png" type="image/png">`.

---

## Common Tasks

| Task | Where |
|---|---|
| Change problem parameters | Admin Panel → Problem Editor tab, or edit `DEFAULT_CONFIG` in `app.js` |
| Hide the College ID column | Admin Panel → Leaderboard Cols tab → uncheck College ID |
| Freeze the leaderboard | Admin Panel → FREEZE LEADERBOARD button |
| Reset all scores | Admin Panel → RESET ALL SCORES button |
| Add teams individually | Admin Panel → Add Team tab |
| Add teams in bulk | Admin Panel → Bulk Import tab |
| View submitted code | Admin Panel → Submissions tab → click ▼ Code |
| View submitted routes | Admin Panel → Submissions tab → click ▼ Routes |
| Change colors | `style.css` → `:root` CSS variables |
| Change fonts | `style.css` → `--font-h` and `--font-m` variables + `index.html` Google Fonts link |
| Make tables show more columns on mobile | `style.css` → adjust the `@media (max-width: 680px)` section |
