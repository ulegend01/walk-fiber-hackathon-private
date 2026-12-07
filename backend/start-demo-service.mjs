import { execFileSync, spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(backendDirectory, '..');
const runtimeDirectory = resolve(backendDirectory, 'runtime');
const apiLog = resolve(runtimeDirectory, 'walk-api-task.log');
const tunnelLog = resolve(runtimeDirectory, 'walk-tunnel-task.log');
const tunnelConsoleLog = resolve(runtimeDirectory, 'walk-tunnel-console.log');
const cloudflared = resolve(projectRoot, 'tools', 'cloudflared.exe');
const serviceEnvironment = {
  PATH: process.env.PATH ?? '',
  SystemRoot: process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows',
  TEMP: process.env.TEMP ?? '',
  TMP: process.env.TMP ?? '',
  WALK_API_HOST: '127.0.0.1',
  WALK_API_PORT: '8787',
  WALK_DATABASE_PATH: 'backend/data/walk.sqlite',
  WALK_FIBER_RPC_URL: 'http://127.0.0.1:8237/',
  WALK_REQUIRE_HTTPS: 'true',
  WALK_ALLOWED_ORIGINS: '',
  WALK_ATTESTATION_VERIFY_URL: '',
  WALK_ATTESTATION_API_KEY: '',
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

function tunnelIsRunning() {
  if (process.platform !== 'win32') return false;
  const quotedPath = cloudflared.replaceAll("'", "''");
  const query = `$p=Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object { $_.ExecutablePath -eq '${quotedPath}' -and $_.CommandLine.Contains('127.0.0.1:8787') }; if ($p) { 'running' }`;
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

async function waitForApi() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await apiIsHealthy()) return;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 1000));
  }
  throw new Error('Walk API did not become healthy on 127.0.0.1:8787.');
}

async function startApi() {
  if (await apiIsHealthy()) return;
  spawnDetached(process.execPath, [resolve(backendDirectory, 'src', 'server.mjs')], apiLog, serviceEnvironment);
  await waitForApi();
}

async function startTunnel() {
  if (tunnelIsRunning()) return;
  if (!(await apiIsHealthy())) throw new Error('The Walk API must be healthy before its tunnel starts.');
  const args = ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8787', '--logfile', tunnelLog];
  spawnDetached(cloudflared, args, tunnelConsoleLog, serviceEnvironment);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (tunnelIsRunning()) return;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 500));
  }
  throw new Error('Cloudflare tunnel process did not remain running.');
}

const service = process.argv[2];
if (service === 'api') await startApi();
else if (service === 'tunnel') await startTunnel();
else throw new Error('Choose the api or tunnel service.');
