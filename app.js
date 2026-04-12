// ═══ app.js — CVRP Arena v2 ═══════════════════════════
const { useState, useEffect, useCallback, useRef } = React;
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const DEFAULT_CONFIG = { num_customers: 100, num_vehicles: 5, capacities_mode: 'uniform', vehicle_capacity: 120, vehicle_capacities: [120, 120, 120, 120, 120], node_type: 'coordinates', seed: 42 };
const DEFAULT_COLUMNS = { rank: true, team_name: true, college_id: true, best_score: true, submissions: true, last_update: true };

function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; }; }

function generateProblem(cfg) {
  if (cfg.is_custom) {
    return { depot: cfg.depot, customers: cfg.customers, allNodes: cfg.allNodes || [cfg.depot, ...cfg.customers], distMatrix: null };
  }
  const n = cfg.num_customers || 100, rng = lcg(cfg.seed || 42);
  const depot = { id: 0, x: 50, y: 50, demand: 0 };
  const customers = Array.from({ length: n }, (_, i) => ({ id: i + 1, x: parseFloat((rng() * 96 + 2).toFixed(2)), y: parseFloat((rng() * 96 + 2).toFixed(2)), demand: Math.floor(rng() * 10) + 1 }));
  const allNodes = [depot, ...customers];
  const distMatrix = cfg.node_type === 'distance_matrix'
    ? allNodes.map((a, i) => allNodes.map((b, j) => i === j ? 0 : parseFloat(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2).toFixed(4))))
    : null;
  return { depot, customers, allNodes, distMatrix };
}

function scoreRoutes(routes, allNodes, depot) {
  const d = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  return routes.reduce((tot, route) => { if (!route.length) return tot; let s = d(depot, allNodes[route[0]]); for (let i = 0; i < route.length - 1; i++)s += d(allNodes[route[i]], allNodes[route[i + 1]]); s += d(allNodes[route[route.length - 1]], depot); return tot + s; }, 0);
}

function validateRoutes(routes, cfg, allNodes) {
  const n = cfg.num_customers || 100, maxV = cfg.num_vehicles || 5;
  if (!Array.isArray(routes)) return 'Must be an array of routes';
  if (!routes.length) return 'No routes provided';
  if (routes.length > maxV) return `Too many vehicles: got ${routes.length}, max ${maxV}`;
  const visited = new Set();
  for (let v = 0; v < routes.length; v++) {
    if (!Array.isArray(routes[v])) return `Route ${v + 1} is not an array`;
    const cap = cfg.capacities_mode === 'per_vehicle' ? (cfg.vehicle_capacities?.[v] ?? 0) : (cfg.vehicle_capacity ?? 120);
    let load = 0;
    for (const id of routes[v]) {
      if (!Number.isInteger(id) || id < 1 || id > n) return `Invalid ID "${id}" in route ${v + 1}`;
      if (visited.has(id)) return `Customer ${id} appears in multiple routes`;
      visited.add(id); load += allNodes[id].demand;
    }
    if (load > cap) return `Vehicle ${v + 1} over capacity: ${load} > ${cap}`;
  }
  if (visited.size !== n) { const miss = []; for (let i = 1; i <= n; i++)if (!visited.has(i)) miss.push(i); return `${n - visited.size} unvisited. First missing: ${miss.slice(0, 6).join(', ')}`; }
  return null;
}

const fmt = n => n != null ? n.toFixed(2) : '—';
const timeAgo = ts => { if (!ts) return '—'; const s = Math.floor((Date.now() - new Date(ts)) / 1000); if (s < 10) return 'just now'; if (s < 60) return `${s}s ago`; if (s < 3600) return `${Math.floor(s / 60)}m ago`; return `${Math.floor(s / 3600)}h ago`; };
const isRecent = ts => ts && (Date.now() - new Date(ts)) < 30000;

// ── ProblemViz ────────────────────────────────────────────────
function ProblemViz({ customers, depot, size = 270 }) {
  const pad = 18, sc = v => pad + (v / 100) * (size - pad * 2);
  return (<svg width={size} height={size} style={{ display: 'block' }}>
    <rect width={size} height={size} fill="var(--bg)" rx="6" />
    {[25, 50, 75].map(v => (<g key={v}><line x1={sc(v)} y1={pad} x2={sc(v)} y2={size - pad} stroke="var(--border)" strokeWidth="0.5" /><line x1={pad} y1={sc(v)} x2={size - pad} y2={sc(v)} stroke="var(--border)" strokeWidth="0.5" /></g>))}
    {customers.map(c => (<circle key={c.id} cx={sc(c.x)} cy={sc(c.y)} r="2.4" fill="var(--cyan)" opacity="0.6" />))}
    <rect x={sc(depot.x) - 7} y={sc(depot.y) - 7} width="14" height="14" fill="var(--primary)" rx="2" />
    <text x={sc(depot.x)} y={sc(depot.y) + 21} textAnchor="middle" fill="var(--primary)" fontSize="8" fontFamily="var(--font-h)">DEPOT</text>
  </svg>);
}

// ── LeaderboardView ───────────────────────────────────────────
function LeaderboardView({ leaderboard, frozen, loading, columns }) {
  if (loading) return <div className="loading">FETCHING RANKINGS…</div>;
  const cols = columns || DEFAULT_COLUMNS;
  const top3 = leaderboard.slice(0, 3);
  const PodiumCard = ({ team, cls, label }) => (
    <div className={`p-card ${cls}`}>
      <div className="p-pos">{label}</div>
      {team ? <><div className="p-name">{team.team_name}</div>{cols.college_id && <div className="p-id">{team.college_id}</div>}<div className="p-score">{fmt(team.score || team.best_score)}</div><div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '6px' }}>{timeAgo(team.submitted_at || team.last_submitted_at)}</div></> : <div className="p-empty">awaiting…</div>}
    </div>);
  return (<div className="fade-in">
    {frozen && <div className="frozen-banner">⚠ LEADERBOARD FROZEN — FINAL RESULTS</div>}
    {leaderboard.length > 0 && (<div className="podium"><PodiumCard team={top3[1]} cls="p-card p2" label="#2" /><PodiumCard team={top3[0]} cls="p-card p1" label="#1" /><PodiumCard team={top3[2]} cls="p-card p3" label="#3" /></div>)}
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="table-wrap"><table className="lb-table">
        <thead><tr>
          {cols.rank && <th style={{ width: 60 }}>Rank</th>}
          {cols.team_name && <th>Team</th>}
          {cols.college_id && <th>ID</th>}
          {cols.best_score && <th>Score ↑</th>}
          {cols.submissions && <th>Submissions</th>}
          {cols.last_update && <th>Time Submitted</th>}
        </tr></thead>
        <tbody>
          {leaderboard.length === 0
            ? <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--muted)', padding: '50px', fontFamily: 'var(--font-h)', letterSpacing: '2px', fontSize: '12px' }}>NO SUBMISSIONS YET — BE FIRST</td></tr>
            : leaderboard.map((t, i) => (<tr key={t.id || i} className={isRecent(t.submitted_at || t.last_submitted_at) ? 'new-score' : ''}>
              {cols.rank && <td><span className={`rank ${i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : 'rN'}`}>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span></td>}
              {cols.team_name && <td style={{ fontWeight: 600, fontSize: '15px' }}>{t.team_name}{isRecent(t.submitted_at || t.last_submitted_at) && <span className="new-tag">NEW</span>}</td>}
              {cols.college_id && <td style={{ color: 'var(--muted)', fontSize: '13px' }}>{t.college_id}</td>}
              {cols.best_score && <td>{t.score != null || t.best_score != null ? <span className="score-val">{fmt(t.score != null ? t.score : t.best_score)}</span> : <span style={{ color: 'var(--muted)' }}>—</span>}</td>}
              {cols.submissions && <td style={{ color: 'var(--muted)', fontSize: '13px' }}>{t.submission_count != null ? t.submission_count : '-'}</td>}
              {cols.last_update && <td style={{ color: 'var(--muted)', fontSize: '13px' }}>{timeAgo(t.submitted_at || t.last_submitted_at)}</td>}
            </tr>))}
        </tbody>
      </table></div>
    </div>
  </div>);
}

// ── ProblemView ───────────────────────────────────────────────
function ProblemView({ cfg, problem }) {
  const { depot, customers, allNodes, distMatrix } = problem;
  const totalDemand = customers.reduce((s, c) => s + c.demand, 0);
  const caps = cfg.capacities_mode === 'per_vehicle' ? cfg.vehicle_capacities : Array(cfg.num_vehicles).fill(cfg.vehicle_capacity);
  const totalCap = caps.reduce((s, c) => s + c, 0);
  const download = (type) => {
    let content, filename, mime;
    if (type === 'json') {
      const obj = { problem: 'CVRP', depot, customers: cfg.node_type === 'distance_matrix' ? customers.map(c => ({ id: c.id, demand: c.demand })) : customers, vehicle_capacities: caps, num_vehicles: cfg.num_vehicles, node_type: cfg.node_type, ...(cfg.node_type === 'distance_matrix' ? { distance_matrix: distMatrix } : {}) };
      content = JSON.stringify(obj, null, 2); filename = 'cvrp_instance.json'; mime = 'application/json';
    } else {
      if (cfg.node_type === 'distance_matrix') { const rows = [['from\\to', ...allNodes.map(n => `node_${n.id}`)], ...distMatrix.map((row, i) => [`node_${i}`, ...row])]; content = rows.map(r => r.join(',')).join('\n'); }
      else { const rows = [['id', 'x', 'y', 'demand'], [0, 50, 50, 0], ...customers.map(c => [c.id, c.x, c.y, c.demand])]; content = rows.map(r => r.join(',')).join('\n'); }
      filename = 'cvrp_instance.csv'; mime = 'text/csv';
    }
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([content], { type: mime })), download: filename }).click();
  };
  return (<div className="fade-in">
    <div className="grid3" style={{ marginBottom: '24px' }}>
      <div className="stat-card"><div className="stat-label">Customers</div><div className="stat-value" style={{ color: 'var(--cyan)' }}>{cfg.num_customers}</div></div>
      <div className="stat-card"><div className="stat-label">Vehicles</div><div className="stat-value" style={{ color: 'var(--cyan)' }}>{cfg.num_vehicles}</div></div>
      <div className="stat-card"><div className="stat-label">Node Type</div><div className="stat-value" style={{ color: 'var(--cyan)', fontSize: '16px' }}>{cfg.node_type === 'distance_matrix' ? 'DIST MTX' : 'COORDS'}</div></div>
    </div>
    <div className="stat-card" style={{ marginBottom: '24px', display: 'flex', gap: '28px', flexWrap: 'wrap' }}>
      <div><div className="stat-label">Total Demand</div><div style={{ fontFamily: 'var(--font-h)', fontSize: '17px', color: 'var(--amber)' }}>{totalDemand}</div></div>
      <div><div className="stat-label">Total Capacity</div><div style={{ fontFamily: 'var(--font-h)', fontSize: '17px', color: 'var(--amber)' }}>{totalCap}</div></div>
      {cfg.capacities_mode === 'uniform' ? <div><div className="stat-label">Cap / Vehicle</div><div style={{ fontFamily: 'var(--font-h)', fontSize: '17px', color: 'var(--text)' }}>{cfg.vehicle_capacity}</div></div> : <div><div className="stat-label">Per-Vehicle Caps</div><div style={{ fontFamily: 'var(--font-h)', fontSize: '14px', color: 'var(--text)' }}>{caps.join(', ')}</div></div>}
      <div><div className="stat-label">Depot</div><div style={{ fontFamily: 'var(--font-h)', fontSize: '17px', color: 'var(--text)' }}>Node 0 @ (50,50)</div></div>
    </div>
    <div className="grid2">
      <div>
        <div className="card"><div className="card-title">Instance Map</div>
          <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '8px', padding: '12px' }}><ProblemViz customers={customers} depot={depot} size={270} /></div>
          <div style={{ marginTop: '12px', display: 'flex', gap: '16px', fontSize: '12px', color: 'var(--muted)' }}><span><span style={{ color: 'var(--primary)' }}>■</span> Depot</span><span><span style={{ color: 'var(--cyan)' }}>●</span> Customers (1–{cfg.num_customers})</span></div>
        </div>
        <div className="card"><div className="card-title">Download Instance</div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}><button className="btn btn-secondary" onClick={() => download('json')}>⬇ JSON</button><button className="btn btn-secondary" onClick={() => download('csv')}>⬇ CSV</button></div>
        </div>
      </div>
      <div>
        <div className="card"><div className="card-title">Objective</div>
          <div style={{ background: 'var(--bg)', padding: '14px', borderRadius: '5px', border: '1px solid var(--border)', lineHeight: '2', fontSize: '14px' }}>
            <div>Minimize total Euclidean distance</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>dist(a,b) = √((xₐ−x_b)² + (yₐ−y_b)²)</div>
            <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '4px' }}>Every route starts and ends at the Depot.</div>
          </div>
        </div>
        <div className="card"><div className="card-title">Submission Format</div>
          <div className="alert alert-info">Paste JSON with a <code>"routes"</code> key. Each route = ordered list of customer IDs. Depot is implicit.</div>
          <pre>{`{\n  "routes": [\n    [3, 17, 42, 8, 55],\n    [12, 6, 91, 33, 70],\n    ...\n  ]\n}`}</pre>
          <div style={{ marginTop: '12px', fontSize: '13px', color: 'var(--muted)', lineHeight: '2' }}>
            <div>• Each customer ID (1–{cfg.num_customers}) exactly once</div>
            <div>• Maximum {cfg.num_vehicles} routes</div>
            {cfg.capacities_mode === 'uniform' ? <div>• Each route's demand ≤ {cfg.vehicle_capacity}</div> : <div>• Route i's demand ≤ capacity of vehicle i</div>}
            <div>• Do NOT include node 0 (depot)</div>
          </div>
        </div>
      </div>
    </div>
  </div>);
}

// ── LoginView ─────────────────────────────────────────────────
function LoginView({ onLogin, onAdminLogin }) {
  const [cid, setCid] = useState(''); const [pass, setPass] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!cid || !pass) { setErr('Please fill in both fields'); return; } setBusy(true); setErr('');
    try {
      if (cid.trim() === 'Dr.Ayman') {
        const { data, error } = await db.functions.invoke('admin-login', { body: { password: pass } });
        if (error || !data?.ok) { setErr('Invalid admin password'); setBusy(false); return; }
        onAdminLogin(data.token); return;
      }
      if (cid.trim() === 'Dr.Sally') {
        const { data, error } = await db.functions.invoke('admin-login', { body: { password: pass } });
        if (error || !data?.ok) { setErr('Invalid admin password'); setBusy(false); return; }
        onAdminLogin(data.token); return;
      }

      const { data, error } = await db.functions.invoke('team-login', { body: { college_id: cid, password: pass } });
      if (error || !data?.ok) { setErr(data?.error || 'Invalid College ID or password'); setBusy(false); return; }
      onLogin(data.team);
    } catch (e) { setErr('Network error — please try again'); setBusy(false); }
  };
  return (<div style={{ maxWidth: '400px', margin: '50px auto' }} className="fade-in">
    <div className="card">
      <div style={{ textAlign: 'center', fontFamily: 'var(--font-h)', fontSize: '15px', color: 'var(--primary)', letterSpacing: '2px', marginBottom: '28px' }}>TEAM LOGIN</div>
      {err && <div className="alert alert-error">{err}</div>}
      <div className="form-group"><label>College ID</label><input className="input" value={cid} onChange={e => setCid(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} placeholder="e.g. 20210001" autoFocus /></div>
      <div className="form-group"><label>Password</label><input className="input" type="password" value={pass} onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} placeholder="••••••••" /></div>
      <button className="btn btn-primary" style={{ width: '100%' }} onClick={go} disabled={busy}>{busy ? 'AUTHENTICATING…' : 'LOGIN →'}</button>
    </div>
    <div style={{ textAlign: 'center', marginTop: '14px', fontSize: '13px', color: 'var(--muted)' }}>Contact your instructor if you don't have credentials</div>
  </div>);
}

// ── SubmitView ────────────────────────────────────────────────
function SubmitView({ team, cfg, problem, onUpdate }) {
  const [json, setJson] = useState(''); const [code, setCode] = useState(''); const [valResult, setValResult] = useState(null); const [subResult, setSubResult] = useState(null); const [busy, setBusy] = useState(false);
  const { allNodes, depot } = problem;

  const canSubmit = valResult?.ok && !busy;

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setJson(ev.target.result); setValResult(null); setSubResult(null); };
    reader.readAsText(file);
  };

  const tryParseRoutes = (text) => {
    if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
      try { const pt = JSON.parse(text); return Array.isArray(pt) ? pt : pt.routes; } catch (e) { }
    }
    const lines = text.split('\n');
    const routes = [];
    for (const line of lines) {
      if (line.toLowerCase().startsWith('route #') || (line.toLowerCase().startsWith('route') && line.includes(':'))) {
        const parts = line.split(':');
        if (parts.length > 1) {
          const route = parts[1].trim().split(/\s+/).map(Number).filter(n => !isNaN(n));
          if (route.length > 0) routes.push(route);
        }
      }
    }
    if (routes.length > 0) return routes;
    throw new Error('Could not parse JSON or Route text lines. Use format "Route #1: 32 1 ..."');
  };

  const handleValidate = () => {
    setSubResult(null);
    try {
      const routes = tryParseRoutes(json);
      if (!routes || routes.length === 0) { setValResult({ ok: false, msg: 'No routes found.' }); return; }
      const err = validateRoutes(routes, cfg, allNodes);
      if (err) { setValResult({ ok: false, msg: err }); return; }
      setValResult({ ok: true, score: scoreRoutes(routes, allNodes, depot), routes });
    } catch (e) { setValResult({ ok: false, msg: 'Parse error: ' + e.message }); }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      const { data, error } = await db.functions.invoke('submit-solution', { body: { team_id: team.id, college_id: team.college_id, routes: valResult.routes, source_code: code || null } });
      if (error || !data?.ok) throw new Error(data?.error || 'Submission failed');
      if (data.team) onUpdate(data.team);
      setSubResult({ improved: data.improved, score: data.score, prev: data.prev });
      setJson(''); setCode(''); setValResult(null);
    } catch (e) { setValResult({ ok: false, msg: e.message }); }
    setBusy(false);
  };

  return (<div style={{ maxWidth: '740px', margin: '0 auto' }} className="fade-in">
    <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
      <div>
        <div style={{ fontSize: '11px', color: 'var(--muted)', letterSpacing: '2px', marginBottom: '8px' }}>YOUR BEST SCORE</div>
        {team.best_score != null ? <div style={{ fontFamily: 'var(--font-h)', fontSize: '36px', color: 'var(--primary)', fontWeight: '900' }}>{fmt(team.best_score)}</div> : <div style={{ color: 'var(--muted)', fontSize: '15px' }}>No submission yet</div>}
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: '11px', color: 'var(--muted)', marginBottom: '4px', letterSpacing: '1px' }}>TEAM</div>
        <div style={{ fontWeight: '700', fontSize: '16px' }}>{team.team_name}</div>
        <div style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '2px' }}>{team.submission_count || 0} submissions</div>
      </div>
    </div>
    <div className="card">
      <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Submit Solution</span>
        <label style={{ fontSize: '11px', background: 'var(--bg)', padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--border)', cursor: 'pointer' }}>
          UPLOAD FILE <input type="file" onChange={handleFileUpload} style={{ display: 'none' }} accept=".txt,.json,.sol,.vrp" />
        </label>
      </div>
      {subResult && (<div className={`alert ${subResult.improved ? 'alert-success' : 'alert-info'}`}>{subResult.improved ? `✓ New best: ${fmt(subResult.score)}! ${subResult.prev != null ? `Improved by ${fmt(subResult.prev - subResult.score)}` : 'First submission!'} — leaderboard updated!` : `Score ${fmt(subResult.score)} — Valid submission recorded! (Best remains ${fmt(subResult.prev)})`}</div>)}
      <div className="form-group">
        <label>Solution Text or JSON * (Paste or Upload)</label>
        <textarea className={`input textarea ${valResult && !valResult.ok ? 'input-error' : ''}`} style={{ minHeight: '220px', fontFamily: 'monospace', fontSize: '13px', lineHeight: '1.5' }} value={json} onChange={e => { setJson(e.target.value); setValResult(null); setSubResult(null); }} placeholder={'SUPPORTED FORMATS:\n\n1. CVRPLIB Standard Text (Recommended):\nRoute #1: 3 17 42 8\nRoute #2: 12 91 33 70\nCost: 24431.44\n\n2. Legacy JSON Format:\n{\n  "routes": [\n    [3, 17, 42, 8],\n    [12, 91, 33, 70]\n  ]\n}'} />
      </div>
      {valResult && (<div className={`alert ${valResult.ok ? 'alert-success' : 'alert-error'}`}>{valResult.ok ? `✓ Valid! Score = ${fmt(valResult.score)}${team.best_score != null && valResult.score < team.best_score ? ' 🔥 Better than your best!' : ''}` : ` ✗ ${valResult.msg}`}</div>)}
      <div className="form-group">
        <label>Solution Code <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: '12px' }}>(optional)</span></label>
        <textarea className={`input textarea`} style={{ minHeight: '80px', fontFamily: 'monospace', fontSize: '13px' }} value={code} onChange={e => setCode(e.target.value)} placeholder={"# Paste your algorithm code here..."} />
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" onClick={handleValidate} disabled={!json.trim()}>▶ VALIDATE</button>
        <button className="btn btn-primary" onClick={handleSubmit} disabled={!canSubmit}>{busy ? 'SUBMITTING…' : '⬆ SUBMIT TO LEADERBOARD'}</button>
      </div>
    </div>
  </div>);
}

// ── ProblemEditorTab ──────────────────────────────────────────
function ProblemEditorTab({ current, adminToken, onSaved, notify, allProblems, activeProblemId }) {
  const [form, setForm] = useState({ num_customers: current.num_customers || 100, num_vehicles: current.num_vehicles || 5, capacities_mode: current.capacities_mode || 'uniform', vehicle_capacity: current.vehicle_capacity || 120, vehicle_capacities: (current.vehicle_capacities || []).join(', '), node_type: current.node_type || 'coordinates', seed: current.seed || 42 });
  const [busy, setBusy] = useState(false);
  const [vrpText, setVrpText] = useState('');

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const parseVRPAndSave = async () => {
    try {
      setBusy(true);
      const nameMatch = vrpText.match(/NAME\s*:\s*(.+)/i);
      const capMatch = vrpText.match(/CAPACITY\s*:\s*(\d+)/i);
      const dimMatch = vrpText.match(/DIMENSION\s*:\s*(\d+)/i);
      if (!capMatch || !dimMatch) throw new Error("Missing CAPACITY or DIMENSION in file");

      const cap = parseInt(capMatch[1], 10);
      const dim = parseInt(dimMatch[1], 10);
      const numCustomers = dim - 1;

      const nodeMatch = vrpText.match(/NODE_COORD_SECTION\s*([\s\S]*?)(?=DEMAND_SECTION|DEPOT_SECTION|EOF)/i);
      const demandMatch = vrpText.match(/DEMAND_SECTION\s*([\s\S]*?)(?=DEPOT_SECTION|EOF)/i);
      if (!nodeMatch || !demandMatch) throw new Error("Missing NODE_COORD_SECTION or DEMAND_SECTION");

      const nodeLines = nodeMatch[1].trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(a => a.length >= 3);
      const demandLines = demandMatch[1].trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(a => a.length >= 2);

      const allMap = {};
      nodeLines.forEach(arr => { allMap[arr[0]] = { x: arr[1], y: arr[2], demand: 0 }; });
      demandLines.forEach(arr => { if (allMap[arr[0]]) allMap[arr[0]].demand = arr[1]; });

      let depot = { id: 0, x: allMap[1]?.x || 50, y: allMap[1]?.y || 50, demand: 0 };
      const customers = [];
      for (let i = 2; i <= dim; i++) {
        if (allMap[i]) {
          customers.push({ id: i - 1, x: allMap[i].x, y: allMap[i].y, demand: allMap[i].demand });
        }
      }

      const config = {
        num_customers: customers.length,
        num_vehicles: Number(form.num_vehicles) || 5,
        capacities_mode: form.capacities_mode,
        vehicle_capacity: form.capacities_mode === 'uniform' ? cap : 0,
        vehicle_capacities: form.capacities_mode === 'per_vehicle' ? form.vehicle_capacities.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n)) : [],
        node_type: 'coordinates',
        is_custom: true,
        name: nameMatch ? nameMatch[1].trim() : 'Custom',
        depot: depot,
        customers: customers,
        generated_at: new Date().toISOString()
      };

      const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action: 'updateProblemConfig', params: { config } } });
      if (error || !data?.ok) throw new Error(data?.error || 'Failed to save');
      notify('success', 'CVRPLIB Problem Imported and Activated!'); onSaved(config);
      setVrpText('');
    } catch (e) { notify('error', "Import Error: " + e.message); }
    setBusy(false);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setVrpText(ev.target.result); };
    reader.readAsText(file);
  };

  const handleGenerate = async () => {
    setBusy(true);
    const caps = form.capacities_mode === 'per_vehicle' ? form.vehicle_capacities.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n)) : Array(Number(form.num_vehicles)).fill(Number(form.vehicle_capacity));
    const config = { num_customers: Number(form.num_customers), num_vehicles: Number(form.num_vehicles), capacities_mode: form.capacities_mode, vehicle_capacity: Number(form.vehicle_capacity), vehicle_capacities: caps, node_type: form.node_type, seed: Number(form.seed), is_custom: false, generated_at: new Date().toISOString() };
    const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action: 'updateProblemConfig', params: { config } } });
    if (error || !data?.ok) { notify('error', data?.error || 'Failed to save'); setBusy(false); return; }
    notify('success', 'Problem generated and activated!'); onSaved(config); setBusy(false);
  };
  return (<div style={{ maxWidth: '640px' }}>
    <div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Current Active Problem Configuration</div>
      <div style={{ fontSize: '14px', color: 'var(--muted)', lineHeight: '2.2' }}>
        <div>Name: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{current.name || 'Random'}</span></div>
        <div>Customers: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{current.num_customers}</span></div>
        <div>Vehicles: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{current.num_vehicles}</span></div>
        <div>Capacity mode: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{current.capacities_mode}</span></div>
        {!current.is_custom && <div>Seed: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{current.seed}</span></div>}
        {current.generated_at && <div>Generated: <span style={{ color: 'var(--text)' }}>{new Date(current.generated_at).toLocaleString()}</span></div>}
      </div>
    </div>
    <div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Fleet Settings (Applies to both Import & Random)</div>
      <div className="form-group"><label>Number of Vehicles (K)</label><input className="input" type="number" min="1" value={form.num_vehicles} onChange={e => set('num_vehicles', e.target.value)} /></div>
      <div className="form-group"><label>Capacity Mode</label>
        <div className="radio-group">
          <label className="radio-item"><input type="radio" name="caps_mode" value="uniform" checked={form.capacities_mode === 'uniform'} onChange={() => set('capacities_mode', 'uniform')} /> Uniform (all same)</label>
          <label className="radio-item"><input type="radio" name="caps_mode" value="per_vehicle" checked={form.capacities_mode === 'per_vehicle'} onChange={() => set('capacities_mode', 'per_vehicle')} /> Per Vehicle</label>
        </div>
      </div>
      {form.capacities_mode === 'uniform'
        ? <div className="form-group"><label>Capacity (all vehicles)</label><input className="input" type="number" min="1" value={form.vehicle_capacity} onChange={e => set('vehicle_capacity', e.target.value)} /><span style={{ fontSize: '11px', color: 'var(--muted)' }}>Will be automatically overridden if a .vrp file is imported.</span></div>
        : <div className="form-group"><label>Per-Vehicle Capacities (comma-separated)</label><input className="input" placeholder="120, 100, 150, 120, 110" value={form.vehicle_capacities} onChange={e => set('vehicle_capacities', e.target.value)} /></div>}
    </div>

    <div className="card">
      <div className="card-title" style={{ color: 'var(--cyan)' }}>1. Import CVRPLIB File (.vrp)</div>
      <div className="form-group"><label>Paste .vrp content or Upload</label>
        <textarea className="input textarea" style={{ fontFamily: 'monospace', fontSize: '11px', minHeight: '120px' }} value={vrpText} onChange={e => setVrpText(e.target.value)} placeholder="NAME : Tai385\nCOMMENT : ... \n..." />
        <label style={{ display: 'inline-block', marginTop: '10px', fontSize: '11px', background: 'var(--bg)', padding: '6px 12px', borderRadius: '4px', border: '1px solid var(--border)', cursor: 'pointer' }}>
          SELECT .VRP FILE <input type="file" onChange={handleFileUpload} accept=".vrp,.txt" style={{ display: 'none' }} />
        </label>
      </div>
      <button className="btn btn-primary" onClick={parseVRPAndSave} disabled={busy || !vrpText.trim()} style={{ width: '100%' }}>{busy ? 'IMPORTING…' : '⬇ PARSE & ACTIVATE CVRPLIB PROBLEM'}</button>
    </div>

    <div style={{ textAlign: 'center', color: 'var(--muted)', margin: '20px 0' }}>— OR —</div>

    <div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>2. Configure Random Problem</div>
      <div className="form-group"><label>Number of Customers</label><input className="input" type="number" min="1" value={form.num_customers} onChange={e => set('num_customers', e.target.value)} /></div>
      <div className="form-group"><label>Random Seed</label><input className="input" type="number" value={form.seed} onChange={e => set('seed', e.target.value)} /></div>
      <button className="btn btn-secondary" onClick={handleGenerate} disabled={busy} style={{ width: '100%' }}>{busy ? 'GENERATING…' : '🎲 GENERATE RANDOM INSTANCE'}</button>
    </div>

    <div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Problem History & Management</div>
      <div className="alert alert-info" style={{ marginBottom: '14px' }}>Teams submit solutions to whichever problem is currently marked as ACTIVE.</div>
      <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>Name</th><th>Nodes</th><th>Created</th><th>Status</th></tr></thead>
          <tbody>
            {(allProblems || []).map(p => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{p.name}</td>
                <td>{p.config?.num_customers || '?'}</td>
                <td style={{ color: 'var(--muted)', fontSize: '13px' }}>{new Date(p.created_at).toLocaleString()}</td>
                <td>
                  {p.id === activeProblemId ?
                    <span style={{ background: 'var(--primary)', color: '#000', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>LIVE</span> :
                    <button className="btn btn-secondary btn-sm" onClick={async () => {
                      setBusy(true);
                      const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action: 'setActiveProblem', params: { problem_id: p.id } } });
                      if (error || !data?.ok) notify('error', data?.error || 'Failed to switch');
                      else notify('success', `Switched active problem to ${p.name}`);
                      setBusy(false);
                    }} disabled={busy}>Set Active</button>
                  }
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </div>);
}

// ── LeaderboardSettingsTab ────────────────────────────────────
function LeaderboardSettingsTab({ columns, adminToken, onSaved, notify }) {
  const [cols, setCols] = useState(columns || DEFAULT_COLUMNS); const [busy, setBusy] = useState(false);
  const toggle = k => setCols(c => ({ ...c, [k]: !c[k] }));
  const save = async () => {
    setBusy(true);
    const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action: 'updateLeaderboardColumns', params: { columns: cols } } });
    setBusy(false); if (error || !data?.ok) { notify('error', data?.error || 'Failed'); return; }
    notify('success', 'Leaderboard columns saved!'); onSaved(cols);
  };
  const labels = { rank: 'Rank', team_name: 'Team Name', college_id: 'College ID', best_score: 'Best Score', submissions: 'Submissions', last_update: 'Last Update' };
  return (<div style={{ maxWidth: '480px' }}>
    <div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Visible Leaderboard Columns</div>
      <div className="col-toggle-grid">
        {Object.keys(labels).map(k => (<label key={k} className="col-toggle-item"><input type="checkbox" checked={!!cols[k]} onChange={() => toggle(k)} />{labels[k]}</label>))}
      </div>
      <div className="alert alert-info">Changes apply immediately on the public leaderboard.</div>
      <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'SAVING…' : '✓ SAVE SETTINGS'}</button>
    </div>
  </div>);
}

// ── AdminView ─────────────────────────────────────────────────
function AdminView({ adminToken, problemConfig, activeProblemId, allProblems, lbColumns, onProblemSaved, onColumnsSaved }) {
  const [tab, setTab] = useState('teams'); const [teams, setTeams] = useState([]); const [subs, setSubs] = useState([]); const [frozen, setFrozen] = useState(false); const [loading, setLoading] = useState(true); const [msg, setMsg] = useState(null); const [expanded, setExpanded] = useState({});
  const [nCid, setNCid] = useState(''); const [nName, setNName] = useState(''); const [nPwd, setNPwd] = useState('');
  const [bulk, setBulk] = useState(''); const [bulkRes, setBulkRes] = useState('');
  const notify = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); };

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: t }, { data: plb }, { data: s }, { data: fr }] = await Promise.all([
      db.from('team_public').select('*').order('created_at', { ascending: true }),
      activeProblemId ? db.from('problem_leaderboards').select('*').eq('problem_id', activeProblemId) : { data: [] },
      db.from('submissions').select('*').order('submitted_at', { ascending: false }).limit(100),
      db.from('settings').select('*').eq('key', 'frozen').maybeSingle(),
    ]);

    let enrichedTeams = t || [];
    if (plb) {
      const statsMap = {};
      plb.forEach(r => statsMap[r.team_id] = r);
      enrichedTeams = enrichedTeams.map(team => ({ ...team, best_score: statsMap[team.id]?.best_score, submission_count: statsMap[team.id]?.submission_count, last_submitted_at: statsMap[team.id]?.last_submitted_at }));
    }

    setTeams(enrichedTeams); setSubs(s || []); if (fr) setFrozen(fr.value === 'true'); setLoading(false);
  }, [activeProblemId]);
  useEffect(() => { load(); }, [load]);
  const adminAction = async (action, params) => {
    const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action, params } });
    if (error || !data?.ok) { notify('error', data?.error || 'Action failed'); return false; } return true;
  };
  const createTeam = async () => { if (!nCid || !nName || !nPwd) { notify('error', 'Fill all fields'); return; } const ok = await adminAction('createTeam', { college_id: nCid, team_name: nName, password: nPwd }); if (ok) { notify('success', `Team "${nName}" created`); setNCid(''); setNName(''); setNPwd(''); load(); } };
  const bulkCreate = async () => { const lines = bulk.trim().split('\n').filter(Boolean); const { data, error } = await db.functions.invoke('admin-action', { body: { token: adminToken, action: 'bulkCreateTeams', params: { lines } } }); if (error) { notify('error', 'Bulk import failed'); return; } setBulkRes(`Done: ${data.created} created, ${data.failed} failed`); load(); };
  const resetTeam = async (id, name) => { if (!confirm(`Reset score for "${name}"?`)) return; const ok = await adminAction('resetTeam', { id }); if (ok) { notify('success', `Reset ${name}`); load(); } };
  const deleteTeam = async (id, name) => { if (!confirm(`Delete team "${name}" permanently?`)) return; const ok = await adminAction('deleteTeam', { id }); if (ok) { notify('success', `Deleted ${name}`); load(); } };
  const resetAll = async () => { if (!confirm('Reset ALL teams? Clears every score and submission.')) return; const ok = await adminAction('resetAll', {}); if (ok) { notify('success', 'All scores reset'); load(); } };
  const toggleFreeze = async () => { const nv = !frozen; const ok = await adminAction('toggleFreeze', { frozen: nv }); if (ok) { setFrozen(nv); notify('success', nv ? 'Leaderboard frozen' : 'Leaderboard unfrozen'); } };
  const toggleExpand = (id, field) => setExpanded(e => ({ ...e, [`${id}_${field}`]: !e[`${id}_${field}`] }));
  if (loading) return <div className="loading">LOADING ADMIN DATA…</div>;
  return (<div>
    {msg && <div className={`alert alert-${msg.type === 'error' ? 'error' : 'success'}`} style={{ position: 'fixed', top: '80px', right: '24px', width: '320px', zIndex: 999, boxShadow: 'var(--shadow)' }}>{msg.text}</div>}
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
      <div style={{ fontFamily: 'var(--font-h)', fontSize: '14px', color: 'var(--amber)', letterSpacing: '2px' }}>ADMIN PANEL — {teams.length} TEAMS</div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button className={`btn ${frozen ? 'btn-amber' : 'btn-secondary'}`} onClick={toggleFreeze}>{frozen ? '▶ UNFREEZE' : '⏸ FREEZE LEADERBOARD'}</button>
        <button className="btn btn-danger" onClick={resetAll}>⚠ RESET ALL SCORES</button>
        <button className="btn btn-secondary" onClick={load}>↻ REFRESH</button>
      </div>
    </div>
    <div className="tabs">
      {[['teams', `Teams (${teams.length})`], ['create', 'Add Team'], ['bulk', 'Bulk Import'], ['subs', 'Submissions'], ['problem', 'Problem Editor'], ['lb_cols', 'Leaderboard Cols']].map(([k, l]) => (<button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>))}
    </div>

    {tab === 'teams' && (<div className="card" style={{ padding: 0, overflow: 'auto' }}>
      <table className="admin-table">
        <thead><tr><th>College ID</th><th>Team Name</th><th>Best Score</th><th>Submissions</th><th>Last Active</th><th>Actions</th></tr></thead>
        <tbody>
          {teams.length === 0 ? <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--muted)', padding: '30px' }}>No teams yet</td></tr>
            : teams.map(t => (<tr key={t.id}>
              <td style={{ color: 'var(--cyan)', fontWeight: '600' }}>{t.college_id}</td>
              <td style={{ fontWeight: '600' }}>{t.team_name}</td>
              <td style={{ color: 'var(--primary)', fontFamily: 'var(--font-h)', fontSize: '14px' }}>{fmt(t.best_score)}</td>
              <td style={{ color: 'var(--muted)' }}>{t.submission_count || 0}</td>
              <td style={{ color: 'var(--muted)', fontSize: '12px' }}>{timeAgo(t.last_submitted_at)}</td>
              <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}><button className="btn btn-secondary btn-sm" onClick={() => resetTeam(t.id, t.team_name)}>Reset</button><button className="btn btn-danger btn-sm" onClick={() => deleteTeam(t.id, t.team_name)}>Delete</button></td>
            </tr>))}
        </tbody>
      </table>
    </div>)}

    {tab === 'create' && (<div style={{ maxWidth: '420px' }}><div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Create Single Team</div>
      <div className="form-group"><label>College ID</label><input className="input" value={nCid} onChange={e => setNCid(e.target.value)} placeholder="20210001" /></div>
      <div className="form-group"><label>Team Name</label><input className="input" value={nName} onChange={e => setNName(e.target.value)} placeholder="Team Alpha" /></div>
      <div className="form-group"><label>Password</label><input className="input" value={nPwd} onChange={e => setNPwd(e.target.value)} placeholder="password123" /></div>
      <button className="btn btn-primary" onClick={createTeam}>+ CREATE TEAM</button>
    </div></div>)}

    {tab === 'bulk' && (<div style={{ maxWidth: '560px' }}><div className="card">
      <div className="card-title" style={{ color: 'var(--amber)' }}>Bulk Import Teams</div>
      <div className="alert alert-info">One team per line: <code>COLLEGE_ID,Team Name,password</code></div>
      {bulkRes && <div className="alert alert-success">{bulkRes}</div>}
      <div className="form-group"><label>CSV Data</label><textarea className="input textarea" style={{ minHeight: '180px', fontFamily: 'monospace', fontSize: '13px' }} value={bulk} onChange={e => setBulk(e.target.value)} placeholder={"20210001,Team Alpha,pass1\n20210002,Team Beta,pass2"} /></div>
      <button className="btn btn-primary" onClick={bulkCreate} disabled={!bulk.trim()}>⬆ IMPORT ALL</button>
    </div></div>)}

    {tab === 'subs' && (<div className="card" style={{ padding: 0, overflow: 'auto' }}>
      <table className="admin-table">
        <thead><tr><th>Team</th><th>Score</th><th>Improved?</th><th>Time</th><th>Routes</th><th>Code</th></tr></thead>
        <tbody>
          {subs.length === 0 ? <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--muted)', padding: '30px' }}>No submissions yet</td></tr>
            : subs.map(s => (<React.Fragment key={s.id}>
              <tr>
                <td style={{ color: 'var(--cyan)', fontWeight: '600' }}>{s.college_id}</td>
                <td style={{ color: 'var(--primary)', fontFamily: 'var(--font-h)', fontSize: '14px' }}>{fmt(s.score)}</td>
                <td>{s.is_improvement ? <span style={{ color: 'var(--primary)' }}>✓ YES</span> : <span style={{ color: 'var(--muted)' }}>No</span>}</td>
                <td style={{ color: 'var(--muted)', fontSize: '12px' }}>{timeAgo(s.submitted_at)}</td>
                <td><button className="expand-btn" onClick={() => toggleExpand(s.id, 'routes')}>{expanded[`${s.id}_routes`] ? '▲ Hide' : '▼ Routes'}</button></td>
                <td>{s.source_code ? <button className="expand-btn" onClick={() => toggleExpand(s.id, 'code')}>{expanded[`${s.id}_code`] ? '▲ Hide' : '▼ Code'}</button> : <span style={{ color: 'var(--muted)', fontSize: '12px' }}>—</span>}</td>
              </tr>
              {expanded[`${s.id}_routes`] && (
                <tr><td colSpan="6" style={{ padding: '0 14px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
                    <button className="copy-btn" onClick={() => { navigator.clipboard.writeText(JSON.stringify(s.routes, null, 2)); }}>⎘ Copy Routes</button>
                  </div>
                  <pre style={{ maxHeight: '200px', overflow: 'auto' }}>{JSON.stringify(s.routes, null, 2)}</pre>
                </td></tr>
              )}
              {expanded[`${s.id}_code`] && s.source_code && (
                <tr><td colSpan="6" style={{ padding: '0 14px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
                    <button className="copy-btn" onClick={() => { navigator.clipboard.writeText(s.source_code); }}>⎘ Copy Code</button>
                  </div>
                  <pre style={{ maxHeight: '300px', overflow: 'auto' }}>{s.source_code}</pre>
                </td></tr>
              )}
            </React.Fragment>))}
        </tbody>
      </table>
    </div>)}

    {tab === 'problem' && <ProblemEditorTab current={problemConfig} adminToken={adminToken} onSaved={onProblemSaved} notify={notify} allProblems={allProblems} activeProblemId={activeProblemId} />}
    {tab === 'lb_cols' && <LeaderboardSettingsTab columns={lbColumns} adminToken={adminToken} onSaved={onColumnsSaved} notify={notify} />}
  </div>);
}

// ── App (main) ────────────────────────────────────────────────
function App() {
  const [view, setView] = useState('leaderboard');
  const [team, setTeam] = useState(() => { try { return JSON.parse(sessionStorage.getItem('cvrp_team')); } catch { return null; } });
  const [isAdmin, setIsAdmin] = useState(() => !!sessionStorage.getItem('cvrp_admin_token'));
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('cvrp_admin_token') || null);
  const [allProblems, setAllProblems] = useState([]);
  const [activeProblemId, setActiveProblemId] = useState(null);
  const [viewProblemId, setViewProblemId] = useState(null); // Which problem is selected for viewing
  const [leaderboard, setLeaderboard] = useState([]);
  const [frozen, setFrozen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lbColumns, setLbColumns] = useState(DEFAULT_COLUMNS);
  const [mobileOpen, setMobileOpen] = useState(false);

  const fetchLB = useCallback(async (pId) => {
    if (!pId) return;
    const { data } = await db.from('problem_leaderboards').select('*').eq('problem_id', pId).order('best_score', { ascending: true, nullsLast: true });
    if (data) setLeaderboard(data); setLoading(false);
  }, []);

  const loadData = useCallback(async () => {
    // Load problems
    const { data: probData } = await db.from('problems').select('*').order('created_at', { ascending: false });
    if (probData) setAllProblems(probData);

    // Load settings
    const { data: setts } = await db.from('settings').select('*');
    if (!setts) return;

    let aId = null;
    for (const row of setts) {
      if (row.key === 'frozen') setFrozen(row.value === 'true');
      if (row.key === 'active_problem_id') aId = row.value;
      if (row.key === 'leaderboard_columns') {
        try { setLbColumns(JSON.parse(row.value)); } catch { }
      }
    }

    if (aId) {
      setActiveProblemId(aId);
      setViewProblemId(prev => prev || aId); // Only set view to active if we aren't currently viewing another
    }
  }, []);

  useEffect(() => {
    loadData();
    const ch = db.channel('app-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'problem_leaderboards' }, () => { if (viewProblemId) fetchLB(viewProblemId); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'problems' }, loadData)
      .subscribe();
    return () => db.removeChannel(ch);
  }, [viewProblemId, loadData, fetchLB]);

  useEffect(() => {
    if (viewProblemId) fetchLB(viewProblemId);
  }, [viewProblemId, fetchLB]);

  // Derived active config for submission and viewing
  const activeProblemObj = allProblems.find(p => p.id === activeProblemId);
  const viewProblemObj = allProblems.find(p => p.id === viewProblemId) || activeProblemObj;

  const problemConfig = viewProblemObj ? viewProblemObj.config : DEFAULT_CONFIG;
  const problem = viewProblemObj ? generateProblem(problemConfig) : generateProblem(DEFAULT_CONFIG);
  const activeProblemConfig = activeProblemObj ? activeProblemObj.config : DEFAULT_CONFIG;
  const activeProblemModel = activeProblemObj ? generateProblem(activeProblemConfig) : generateProblem(DEFAULT_CONFIG);

  const login = t => { setTeam(t); sessionStorage.setItem('cvrp_team', JSON.stringify(t)); nav('submit'); };
  const adminLogin = token => { setIsAdmin(true); setAdminToken(token); sessionStorage.setItem('cvrp_admin_token', token); nav('admin'); };
  const logout = () => { setTeam(null); setIsAdmin(false); setAdminToken(null); sessionStorage.removeItem('cvrp_team'); sessionStorage.removeItem('cvrp_admin_token'); setView('leaderboard'); };
  const updateTeam = t => { setTeam(t); sessionStorage.setItem('cvrp_team', JSON.stringify(t)); };
  const nav = v => { setView(v); setMobileOpen(false); };

  const viewTitle = { leaderboard: 'RANKINGS', problem: 'PROBLEM INSTANCE', submit: 'SUBMIT SOLUTION', login: 'LOGIN', admin: 'ADMIN PANEL' };
  const viewColor = { leaderboard: 'var(--primary)', problem: 'var(--cyan)', submit: 'var(--primary)', login: 'var(--text)', admin: 'var(--amber)' };

  const NavLinks = () => <>
    {['leaderboard', 'problem'].map(v => (<button key={v} className={`nav-btn ${view === v ? 'active' : ''}`} onClick={() => nav(v)}>{v.toUpperCase()}</button>))}
    {team && <button className={`nav-btn ${view === 'submit' ? 'active' : ''}`} onClick={() => nav('submit')}>SUBMIT</button>}
    {isAdmin && <button className={`nav-btn ${view === 'admin' ? 'active' : ''}`} onClick={() => nav('admin')}>ADMIN</button>}
  </>;

  return (<div>
    <header className="header">
      <button className="logo" onClick={() => nav('leaderboard')}>CVRP<span>·</span>ARENA</button>
      <nav className="nav"><NavLinks /></nav>
      <div className="nav-right">
        <span className="live-dot">LIVE</span>
        {(team || isAdmin) ? <><span className={`team-badge ${isAdmin ? 'badge-admin' : ''}`}>{isAdmin ? 'ADMIN' : team.team_name}</span><button className="nav-btn" onClick={logout}>LOGOUT</button></> : <button className="nav-btn" onClick={() => nav('login')}>LOGIN</button>}
        <button className="hamburger" onClick={() => setMobileOpen(o => !o)} aria-label="Menu"><span /><span /><span /></button>
      </div>
    </header>

    <div className={`mobile-nav ${mobileOpen ? 'open' : ''}`}>
      <NavLinks />
      {(team || isAdmin) && <button className="nav-btn" onClick={logout}>LOGOUT</button>}
      {!team && !isAdmin && <button className="nav-btn" onClick={() => nav('login')}>LOGIN</button>}
    </div>

    <main className="main">
      <div className="section-header">
        <h1 className="section-title" style={{ color: viewColor[view] || 'var(--text)', display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          {viewTitle[view] || ''}
          {view === 'leaderboard' && allProblems.length > 0 && (
            <select className="input" style={{ width: 'auto', padding: '6px 30px 6px 12px', fontSize: '13px', borderRadius: '4px' }} value={viewProblemId || ''} onChange={e => setViewProblemId(e.target.value)}>
              {allProblems.map(p => <option key={p.id} value={p.id}>{p.id === activeProblemId ? '🟢 ' : ''}{p.name}</option>)}
            </select>
          )}
        </h1>
        {view === 'leaderboard' && <span style={{ fontSize: '13px', color: 'var(--muted)' }}>{problemConfig.num_customers} customers · {problemConfig.num_vehicles} vehicles</span>}
      </div>
      {view === 'leaderboard' && <LeaderboardView leaderboard={leaderboard} frozen={frozen} loading={loading} columns={lbColumns} />}
      {view === 'problem' && <ProblemView cfg={problemConfig} problem={problem} />}
      {view === 'submit' && team && <SubmitView team={team} cfg={activeProblemConfig} problem={activeProblemModel} onUpdate={updateTeam} />}
      {view === 'submit' && !team && <div className="alert alert-warning" style={{ maxWidth: '360px' }}>Please log in first.</div>}
      {view === 'login' && <LoginView onLogin={login} onAdminLogin={adminLogin} />}
      {view === 'admin' && isAdmin && <AdminView adminToken={adminToken} activeProblemId={activeProblemId} allProblems={allProblems} problemConfig={activeProblemConfig} lbColumns={lbColumns} onProblemSaved={() => { }} onColumnsSaved={setLbColumns} />}
      {view === 'admin' && !isAdmin && <div className="alert alert-error" style={{ maxWidth: '320px' }}>Admin access required.</div>}
    </main>
  </div>);
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
