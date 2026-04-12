# CVRP Championship — Setup Guide

## 1. Supabase (5 min)

1. Go to **supabase.com** → New Project
2. SQL Editor → New Query → paste `schema.sql` → Run
3. Settings → API → copy **Project URL** and **anon public** key

## 2. Configure `index.html`

Open the file and fill in the three constants at the top:

```js
const SUPABASE_URL      = 'https://xxxx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiI...';
const ADMIN_PASSWORD    = 'change-this-now';
```

## 3. Deploy to Vercel (2 min)

1. Push `index.html` to a GitHub repo (just this one file is enough)
2. vercel.com → Import Repository → Framework: **Other**
3. Deploy → done. You get a live URL instantly.

---

## Admin Usage

- Login with College ID: `ADMIN` + whatever `ADMIN_PASSWORD` you set
- **Add Team**: one at a time, or use Bulk Import (CSV format)
- **Bulk Import format** — one line per team:
  ```
  20210001,Team Alpha,password1
  20210002,Team Beta,password2
  ```
- **Reset**: clears a team's score/submissions (keeps the account)
- **Delete**: removes the team entirely
- **Freeze**: stops the leaderboard animation (shows "FINAL RESULTS" banner)
- **Reset All**: nuclear option — clears every score before a new round

---

## CVRP Problem

| Parameter        | Value                      |
|-----------------|----------------------------|
| Customers        | 100 (nodes 1–100)          |
| Depot            | Node 0 @ (50, 50)          |
| Vehicles         | 5                          |
| Capacity/Vehicle | 120                        |
| Coordinate range | 0–100 (Euclidean)          |
| Seed             | 42 (always the same data)  |
| Objective        | Minimize total distance    |

## Submission Format

```json
{
  "routes": [
    [3, 17, 42, 8, 55],
    [12, 6, 91, 33, 70],
    [7, 23, 66, 1, 88],
    [44, 19, 72, 50, 14],
    [5, 29, 37, 63, 81, 99]
  ]
}
```

Rules automatically enforced:
- Each customer (1–100) appears exactly once
- Max 5 routes
- Each route's demand ≤ 120
- Do not include node 0 (depot) — it's implicit

---

## Changing the Problem

To swap the CVRP instance for a new round:
1. Change the `lcg(42)` seed to any other number in `index.html`
2. Or update `VEHICLE_CAP` / `NUM_VEHICLES` / customer count
3. Admin → Reset All Scores (to clear the old leaderboard)
4. Redeploy

---

## Files

```
index.html   ← entire website (one file)
schema.sql   ← run once in Supabase
README.md    ← this file
```
