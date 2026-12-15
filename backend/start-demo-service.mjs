import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const backendDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(backendDirectory, '..');
const runtimeDirectory = resolve(backendDirectory, 'runtime');
const apiLog = resolve(runtimeDirectory, 'walk-api-task.log');
const tunnelLog = resolve(runtimeDirectory, 'walk-tunnel-task.log');
const tunnelConsoleLog = resolve(runtimeDirectory, 'walk-tunnel-console.log');
const namedTunnelSettings = resolve(runtimeDirectory, 'cloudflare-tunnel.json');
const testnetDemoPolicyPath = resolve(runtimeDirectory, 'testnet-demo-policy.json');
const cloudflared = resolve(projectRoot, 'tools', 'cloudflared.exe');
const testnetDemoPolicy = existsSync(testnetDemoPolicyPath) ? JSON.parse(readFileSync(testnetDemoPolicyPath, 'utf8')) : null;
if (testnetDemoPolicy) {
  const { parseDemoPolicy } = await import(pathToFileURL(resolve(backendDirectory, 'src', 'demo-policy.mjs')).href);
  parseDemoPolicy(testnetDemoPolicy); // throws unless the allowlists are explicit, valid and disjoint
}
const serviceEnvironment = {
  PATH: process.env.PATH ?? '',
  SystemRoot: process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows',
  TEMP: process.env.TEMP ?? '',
  TMP: process.env.TMP ?? '',
  WALK_API_HOST: '127.0.0.1',
  WALK_API_PORT: '8787',
  WALK_DATABASE_PATH: 'backend/data/walk.sqlite',
  WALK_FIBER_RPC_URL: 'http://127.0.0.1:8237/',
  WALK_REWARD_NETWORK: 'testnet',
  WALK_WALLET: 'testnet-custodial',
  // Faucet payer = Node A over loopback. The faucet is created CLOSED and stays closed until opened from Walk Admin.
  WALK_FAUCET_RPC_URL: 'http://127.0.0.1:8227/',
  // Walk Admin is reachable only from this laptop (http://127.0.0.1:8787/admin), never through the public funnel.
  WALK_ADMIN_LOOPBACK_ONLY: 'true',
  WALK_ADMIN_PRIVATE_PORT: '8788',
  WALK_REQUIRE_HTTPS: 'true',
  WALK_SITE: 'on',
  WALK_ALLOWED_ORIGINS: '',
  WALK_ATTESTATION_VERIFY_URL: '',
  WALK_ATTESTATION_API_KEY: '',
  WALK_TESTNET_DEMO_POLICY_FILE: testnetDemoPolicy ? testnetDemoPolicyPath : '',
};

mkdirSync(runtimeDirectory, { recursive: true });

async function apiIsHealthy() {
  try {
    const response = await fetch('http://127.0.0.1:8787/health', {
      signal: AbortSignal.timeout(2500),
    });
    return response.ok && (await response.json()).status === 'ok';
  } catch {
    return false;
  }
}

function tunnelIsRunning(marker = '127.0.0.1:8787') {
  if (process.platform !== 'win32') return false;
  const quotedPath = cloudflared.replaceAll("'", "''");
  const quotedMarker = marker.replaceAll("'", "''");
  const query = `$p=Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object { $_.ExecutablePath -eq '${quotedPath}' -and $_.CommandLine.Contains('${quotedMarker}') }; if ($p) { 'running' }`;
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim() === 'running';
  } catch {
    return false;
  }
}

function spawnDetached(executable, args, logPath, env) {
  const descriptor = openSync(logPath, 'a');
  try {
    const child = spawn(executable, args, {
      cwd: projectRoot,
      detached: true,
      env,
      stdio: ['ignore', descriptor, descriptor],
      windowsHide: true,
    });
    child.on('error', error => process.stderr.write(error.message));
    child.unref();
  } finally {
    closeSync(descriptor);
  }
}

function validList(value, minimum, maximum, pattern) {
  return Array.isArray(value) && value.length >= minimum && value.length <= maximum
    && new Set(value).size === value.length && value.every(item => typeof item === 'string' && pattern.test(item));
}

async function waitForApi() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await apiIsHealthy()) return;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 1000));
  }
  throw new Error('Walk API did not become healthy on 127.0.0.1:8787.');
}

/** True when something already accepts connections on the API port (a healthy API, or one that is starting, busy or stuck). */
function portIsBound() {
  return new Promise(resolveBound => {
    const socket = connect({ host: '127.0.0.1', port: 8787 });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolveBound(true); });
    socket.once('timeout', () => { socket.destroy(); resolveBound(false); });
    socket.once('error', () => resolveBound(false));
  });
}

async function startApi() {
  if (await apiIsHealthy()) return;
  // Never start a second API next to one that owns the port: that only produces an EADDRINUSE crash. Give a starting or busy process time to answer;
  // if it still does not, leave it alone and say so (a stuck process is stopped on purpose with backend/restart-api.ps1, never silently doubled).
  if (await portIsBound()) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 1000));
      if (await apiIsHealthy()) return;
    }
    process.stderr.write(`${new Date().toISOString()} Port 8787 is bound but the API is not healthy; not starting a duplicate.\n`);
    return;
  }
  spawnDetached(process.execPath, [resolve(backendDirectory, 'src', 'server.mjs')], apiLog, serviceEnvironment);
  await waitForApi();
}

async function startTunnel() {
  let args;
  let marker = '127.0.0.1:8787';
  if (existsSync(namedTunnelSettings)) {
    const settings = JSON.parse(readFileSync(namedTunnelSettings, 'utf8'));
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,48}$/.test(settings.name ?? '')
      || !isAbsolute(settings.configPath ?? '')
      || !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(settings.hostname ?? '')
      || !existsSync(settings.configPath)) {
      throw new Error('Named tunnel settings must contain a valid name, hostname, and external config file path.');
    }
    const configText = readFileSync(settings.configPath, 'utf8');
    if (!configText.includes(settings.hostname)
      || !configText.includes('http://127.0.0.1:8787')
      || !configText.includes('credentials-file:')
      || !configText.includes('http_status:404')) {
      throw new Error('Named tunnel config must route its public hostname to the loopback Walk API and end with HTTP 404.');
    }
    marker = settings.name;
    args = ['tunnel', '--config', settings.configPath, '--logfile', tunnelLog, 'run', settings.name];
  } else {
    args = ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8787', '--logfile', tunnelLog];
  }
  if (tunnelIsRunning(marker)) return;
  if (!(await apiIsHealthy())) throw new Error('The Walk API must be healthy before its tunnel starts.');
  spawnDetached(cloudflared, args, tunnelConsoleLog, serviceEnvironment);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (tunnelIsRunning(marker)) return;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 500));
  }
  throw new Error('Cloudflare tunnel process did not remain running.');
}

const service = process.argv[2];
if (service === 'api') await startApi();
else if (service === 'tunnel') await startTunnel();
else throw new Error('Choose the api or tunnel service.');
