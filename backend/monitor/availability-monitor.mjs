// Walk availability monitor. A separate process with its own database (backend/runtime/availability.sqlite), so it keeps recording when the API is down.
// It cannot prove reachability from OUTSIDE the laptop (it runs on it): the public probe uses the public hostname, which checks DNS, the Funnel path and the API,
// but a laptop that is asleep or offline cannot report itself. Those periods show up as GAPS, and are attributed from the Windows event log.
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = dirname(fileURLToPath(import.meta.url));
const runtime = resolve(here, '..', 'runtime');
mkdirSync(runtime, { recursive: true });
const PUBLIC_URL = process.env.WALK_PUBLIC_URL ?? 'https://pc.taildc88c4.ts.net/health';
const INTERVAL_MS = 30_000;
const TAILSCALE = 'C:\\Program Files\\Tailscale\\tailscale.exe';

export function openMonitorDb(path = resolve(runtime, 'availability.sqlite')) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS samples (ts TEXT PRIMARY KEY, internet INTEGER, tailscale INTEGER, api_local INTEGER, public_ok INTEGER, fiber_walk INTEGER, fiber_faucet INTEGER, cause TEXT);
    CREATE TABLE IF NOT EXISTS episodes (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('outage','degraded','gap')), cause TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, detail TEXT);
    CREATE INDEX IF NOT EXISTS episodes_started ON episodes (started_at);`);
  return db;
}

const timed = async (url, ms, init) => { try { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }); return r; } catch { return null; } };
async function probeInternet() {
  for (const url of ['https://www.gstatic.com/generate_204', 'https://1.1.1.1/cdn-cgi/trace']) { const r = await timed(url, 4000); if (r && r.status < 500) return true; }
  return false;
}
function probeTailscale() {
  try {
    const json = JSON.parse(execFileSync(TAILSCALE, ['status', '--json'], { encoding: 'utf8', timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }));
    return json.BackendState === 'Running' && json.Self?.Online === true;
  } catch { return false; }
}
async function probeJson(url, ms) { const r = await timed(url, ms); if (!r || !r.ok) return false; try { return (await r.json()).status === 'ok'; } catch { return false; } }
async function probeRpc(url) {
  const r = await timed(url, 4000, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'node_info', params: [] }) });
  if (!r || !r.ok) return false; try { return Boolean((await r.json()).result); } catch { return false; }
}

/** Why a cycle failed, most fundamental cause first. Fiber trouble degrades payments but is not a public outage, so it is classified separately. */
export function classify({ internet, tailscale, apiLocal, publicOk, fiberWalk, fiberFaucet }) {
  if (!internet) return 'internet_disconnected';
  if (!tailscale) return 'tailscale_failure';
  if (!apiLocal) return 'api_failure';
  if (!publicOk) return 'public_path_failure';
  if (!fiberWalk || !fiberFaucet) return 'fiber_node_failure';
  return null;
}

/** Attribute a silent gap (no samples) from the Windows event log: sleep, shutdown/reboot, or just this monitor not running. */
export function explainGap(fromIso, toIso) {
  const script = `$f=@{LogName='System';StartTime=[datetime]'${fromIso}';EndTime=[datetime]'${toIso}'}; ` +
    `$e=Get-WinEvent -FilterHashtable $f -ErrorAction SilentlyContinue | Where-Object { ($_.ProviderName -eq 'Microsoft-Windows-Kernel-Power' -and $_.Id -in 42,109) -or ($_.ProviderName -eq 'Microsoft-Windows-Kernel-General' -and $_.Id -in 12,13) -or $_.Id -in 6005,6006,6008 }; ` +
    `($e | ForEach-Object { "$($_.ProviderName)#$($_.Id)" }) -join ','`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 20000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (/Kernel-Power#42/.test(out)) return { cause: 'laptop_sleep', detail: out };
    if (/#(6006|6005|6008|13|12|109)/.test(out)) return { cause: 'laptop_shutdown_or_reboot', detail: out };
    return { cause: 'monitor_not_running_or_unknown', detail: out || 'no power event in the gap' };
  } catch (error) { return { cause: 'monitor_not_running_or_unknown', detail: String(error.message).slice(0, 120) }; }
}

export function record(db, sample, now = new Date()) {
  const ts = now.toISOString(); const cause = classify(sample);
  db.prepare('INSERT OR REPLACE INTO samples (ts,internet,tailscale,api_local,public_ok,fiber_walk,fiber_faucet,cause) VALUES (?,?,?,?,?,?,?,?)')
    .run(ts, +sample.internet, +sample.tailscale, +sample.apiLocal, +sample.publicOk, +sample.fiberWalk, +sample.fiberFaucet, cause);
  const open = db.prepare("SELECT * FROM episodes WHERE ended_at IS NULL AND kind IN ('outage','degraded') ORDER BY id DESC LIMIT 1").get();
  const kind = cause === null ? null : cause === 'fiber_node_failure' ? 'degraded' : 'outage';
  if (open && (kind === null || open.cause !== cause || open.kind !== kind)) db.prepare('UPDATE episodes SET ended_at=? WHERE id=?').run(ts, open.id);
  if (kind && (!open || open.cause !== cause || open.kind !== kind)) {
    // Require two failing cycles in a row so one slow probe is not reported as an outage.
    const prev = db.prepare('SELECT cause FROM samples WHERE ts<? ORDER BY ts DESC LIMIT 1').get(ts);
    if (prev?.cause === cause) db.prepare('INSERT INTO episodes (kind,cause,started_at,detail) VALUES (?,?,?,?)').run(kind, cause, db.prepare('SELECT ts FROM samples WHERE ts<? ORDER BY ts DESC LIMIT 1').get(ts).ts, JSON.stringify(sample));
  }
  return cause;
}

export function recordGap(db, fromIso, toIso) {
  const why = explainGap(fromIso, toIso);
  db.prepare("INSERT INTO episodes (kind,cause,started_at,ended_at,detail) VALUES ('gap',?,?,?,?)").run(why.cause, fromIso, toIso, why.detail);
  return why;
}

async function cycle(db, state) {
  const now = Date.now();
  // The timer itself freezes while the machine sleeps: a big jump since the last cycle is a gap even if this process never stopped.
  if (state.last && now - state.last > INTERVAL_MS * 3) recordGap(db, new Date(state.last).toISOString(), new Date(now).toISOString());
  state.last = now;
  const [internet, apiLocal, publicOk, fiberWalk, fiberFaucet] = await Promise.all([
    probeInternet(), probeJson('http://127.0.0.1:8787/health', 3000), probeJson(PUBLIC_URL, 8000),
    probeRpc('http://127.0.0.1:8237/'), probeRpc('http://127.0.0.1:8227/'),
  ]);
  record(db, { internet, tailscale: probeTailscale(), apiLocal, publicOk, fiberWalk, fiberFaucet });
}

function takeLock() {
  const lock = resolve(runtime, 'availability-monitor.lock');
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'));
    try { process.kill(pid, 0); console.error(`Monitor already running (pid ${pid}).`); process.exit(0); } catch { /* stale lock */ }
    unlinkSync(lock);
  }
  const fd = openSync(lock, 'wx'); writeSync(fd, String(process.pid)); closeSync(fd);
  const release = () => { try { unlinkSync(lock); } catch { /* already gone */ } };
  process.on('exit', release); process.on('SIGINT', () => process.exit(0)); process.on('SIGTERM', () => process.exit(0));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  takeLock();
  const db = openMonitorDb();
  const state = { last: 0 };
  const lastSample = db.prepare('SELECT ts FROM samples ORDER BY ts DESC LIMIT 1').get();
  if (lastSample && Date.now() - Date.parse(lastSample.ts) > INTERVAL_MS * 3) recordGap(db, lastSample.ts, new Date().toISOString());
  await cycle(db, state);
  setInterval(() => { cycle(db, state).catch(error => console.error(new Date().toISOString(), 'cycle failed', error.message)); }, INTERVAL_MS);
}
