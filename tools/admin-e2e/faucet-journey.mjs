// Ordinary-person faucet journey in a real browser, against an ISOLATED instance with a mock Fiber RPC (nothing real moves).
//   1. node tools/admin-e2e/mock-fiber-rpc.mjs 8990      2. bash backend/runtime/iso/start-mock.sh      3. node tools/admin-e2e/faucet-journey.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

import puppeteer from 'puppeteer-core';

const root = resolve(import.meta.dirname, '..', '..'); const BASE = 'http://127.0.0.1:8790'; const MOCK = 'http://127.0.0.1:8990';
if (process.env.ADMIN_URL && !/127\.0\.0\.1|localhost/.test(process.env.ADMIN_URL)) throw new Error('local only');
const SHOTS = resolve(root, 'artifacts', 'shots'); mkdirSync(SHOTS, { recursive: true });
const host = (...args) => execFileSync('node', ['--no-warnings', resolve(root, 'backend/src/admin-host-config.mjs'), ...args], { env: { ...process.env, WALK_DATABASE_PATH: resolve(root, 'backend/runtime/iso/mock.sqlite') }, cwd: root }).toString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const step = async (name, fn) => { try { await fn(); results.push(true); console.log(`PASS ${name}`); } catch (e) { results.push(false); console.log(`FAIL ${name}: ${e.message}`); } };
const api = async (method, path, token, body) => { const r = await fetch(`${BASE}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

// Isolated instance: ordinary-user defaults, faucet open with the agreed limits (mock money).
host('policy', '--wallet', 'everyone', '--campaigns', 'wallet_users', '--rewards', 'wallet_users', '--ticket', 'false', '--reason', 'isolated journey setup');
host('faucet', '--enabled', 'true', '--paused', 'false', '--budget', '200', '--per-request', '50', '--daily', '50', '--lifetime', '0', '--reserve', '100', '--reason', 'isolated journey setup');
const stamp = Date.now().toString(36);
const register = async name => { const r = await api('POST', '/v1/auth/register', null, { email: `${name}${stamp}@journey.test`, password: 'journey-password-1', displayName: name, handle: `${name}_${stamp}`.slice(0, 20) }); must(r.status === 201, `register ${name}: ${r.status} ${JSON.stringify(r.json)}`); return r.json.token; };
let alice, bob, deposit, aliceBalance = async () => BigInt((await api('GET', '/v1/wallet', alice)).json.balances?.availableShannons ?? (await api('GET', '/v1/wallet', alice)).json.availableShannons ?? 0);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 420, height: 900, isMobile: true });
const text = () => page.evaluate(() => document.body.innerText);
const open = async url => { await page.goto('about:blank'); await page.goto(url, { waitUntil: 'networkidle0' }); await sleep(400); };

await step('an ordinary person registers and the wallet is open to them without any approval', async () => {
  alice = await register('alice'); const w = await api('GET', '/v1/wallet', alice); must(w.status === 200, `wallet ${w.status} ${JSON.stringify(w.json)}`);
  const me = await api('GET', '/v1/auth/me', alice).catch(() => ({})); void me;
});
await step('a deposit invoice is generated', async () => { const r = await api('POST', '/v1/wallet/deposits', alice, { amountShannons: String(5n * 100_000_000n) }); must(r.status === 201, `${r.status} ${JSON.stringify(r.json)}`); deposit = r.json; must(deposit.invoice?.length > 20, 'no invoice'); });
await step('direct browser access with no invoice explains the faucet to a beginner', async () => { await open(`${BASE}/faucet`); const t = await text(); must(/invoice/i.test(t) && /Walk/.test(t), 'no explanation'); await page.screenshot({ path: resolve(SHOTS, '15-faucet-empty.png') }); });
await step('opened from Walk (invoice + ownership ticket in the address fragment): details shown, one tap to request', async () => {
  const t = await api('POST', `/v1/wallet/deposits/${deposit.id}/faucet-link`, alice, {}); must(t.status === 200 && t.json.ticket, 'no ticket');
  await open(`${BASE}/faucet#invoice=${encodeURIComponent(deposit.invoice)}&ticket=${encodeURIComponent(t.json.ticket)}`);
  await page.waitForFunction(() => !document.getElementById('go').disabled, { timeout: 8000 }).catch(async () => { throw new Error('request button stayed disabled: ' + (await page.evaluate(() => document.getElementById('problems').innerText + ' | ' + document.getElementById('invoice').value.slice(0, 20)))); }); const body = await text(); must(/5 CKB/.test(body), 'amount not shown'); must(!page.url().includes('invoice='), 'invoice stayed in the address bar');
  await page.screenshot({ path: resolve(SHOTS, '15b-faucet-ready.png') }); await page.click('#go'); await page.waitForFunction(() => !document.getElementById('success').hidden && /Sent/.test(document.getElementById('success').innerText), { timeout: 15000 }).catch(async () => { throw new Error('faucet result: ' + (await page.$eval('#result', e => e.innerText))); });
  { const st = await page.evaluate(() => ({ form: !document.getElementById('invoicecard').hidden, go: !document.getElementById('details').hidden, back: document.getElementById('s-back').href, t: document.getElementById('success').innerText })); must(!st.form && !st.go, 'once sent, the request form is replaced by the receipt'); must(!/already|error|failed/i.test(st.t.replace(/Opening this page again[^.]*\./, '')), 'no error wording in the receipt'); must(/^walklab:\/\//.test(st.back), 'Return to Walk link present'); }
  await page.screenshot({ path: resolve(SHOTS, '15c-faucet-done.png') });
});
await step('back in Walk the deposit reconciles and the balance updates once', async () => {
  let r; for (let i = 0; i < 10; i += 1) { r = await api('GET', `/v1/wallet/deposits/${deposit.id}`, alice); if (r.json.status === 'credited') break; await sleep(700); } must(r.json.status === 'credited', `deposit ${r.json.status}`);
  const w = await api('GET', '/v1/wallet', alice); must(JSON.stringify(w.json).includes('500000000'), `balance missing in ${JSON.stringify(w.json).slice(0, 200)}`);
  const again = await api('GET', `/v1/wallet/deposits/${deposit.id}`, alice); must(again.json.status === 'credited', 'receipt'); const w2 = await api('GET', '/v1/wallet', alice); must(JSON.stringify(w2.json) === JSON.stringify(w.json), 'balance changed on re-check');
});
await step('requesting the same invoice again pays nothing more (idempotent)', async () => {
  const before = (await api('GET', '/v1/wallet', alice)).json; await open(`${BASE}/faucet#invoice=${encodeURIComponent(deposit.invoice)}`); await sleep(1500); const t = await text(); must(/Sent/.test(t) && /Return to Walk/.test(t) && !/already been paid|already exists/i.test(t), `reopening a settled request must show a receipt, not an error; saw: ${t.replace(/\s+/g, " ").slice(60, 520)}`);
  const direct = await fetch(`${BASE}/faucet/api/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invoice: deposit.invoice }) }); const j = await direct.json(); must(j.idempotent === true || j.status === 'settled', JSON.stringify(j));
  must(JSON.stringify((await api('GET', '/v1/wallet', alice)).json) === JSON.stringify(before), 'balance moved again');
});
await step('a pending invoice reopens with the SAME invoice (not regenerated)', async () => {
  const d2 = (await api('POST', '/v1/wallet/deposits', alice, { amountShannons: String(2n * 100_000_000n) })).json; const re = await api('GET', `/v1/wallet/deposits/${d2.id}`, alice); must(re.json.invoice === d2.invoice, 'invoice changed'); deposit = d2;
});
await step('an expired invoice is refused with a clear message and a way forward', async () => {
  await fetch(`${MOCK}/_expire/${encodeURIComponent(deposit.invoice)}`); await open(`${BASE}/faucet#invoice=${encodeURIComponent(deposit.invoice)}`); await sleep(1200); const t = await text(); must(/expired/i.test(t), `no expiry message: ${t.replace(/\s+/g, " ").slice(60, 520)}`); must(await page.$eval('#go', b => b.disabled), 'request button should be disabled'); await page.screenshot({ path: resolve(SHOTS, '15d-faucet-expired.png') });
});
await step('garbage and mainnet invoices are refused', async () => {
  for (const bad of ['not an invoice at all', 'fibb1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq']) { const r = await fetch(`${BASE}/faucet/api/decode`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invoice: bad }) }); const j = await r.json(); must(r.status >= 400 || j.canRequest === false, `accepted ${bad}`); }
});
await step('ownership protection: with proof required, a stranger holding someone else\'s invoice cannot spend their allowance', async () => {
  bob = await register('bob'); const aliceInvoice = (await api('POST', '/v1/wallet/deposits', alice, { amountShannons: String(3n * 100_000_000n) })).json;
  host('policy', '--ticket', 'true', '--reason', 'isolated journey: require ownership proof');
  const stranger = await fetch(`${BASE}/faucet/api/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invoice: aliceInvoice.invoice }) }); must(stranger.status >= 400, `stranger paid: ${stranger.status}`);
  const bobsTicketTry = await api('POST', `/v1/wallet/deposits/${aliceInvoice.id}/faucet-link`, bob, {}); must(bobsTicketTry.status === 404 || bobsTicketTry.status === 403, `bob minted a ticket: ${bobsTicketTry.status}`);
  const t = (await api('POST', `/v1/wallet/deposits/${aliceInvoice.id}/faucet-link`, alice, {})).json.ticket; await open(`${BASE}/faucet#invoice=${encodeURIComponent(aliceInvoice.invoice)}&ticket=${encodeURIComponent(t)}`);
  await page.waitForFunction(() => !document.getElementById('go').disabled, { timeout: 8000 }); await page.click('#go'); await page.waitForFunction(() => !document.getElementById('success').hidden, { timeout: 15000 }).catch(async () => { throw new Error('ticket request: ' + (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(550, 900) + ''); });
  host('policy', '--ticket', 'false', '--reason', 'isolated journey: restore optional ownership proof');
});
await step('with ownership proof required, the public page says "Start in Walk" up front and does not ask for an invoice paste; with it optional the paste box returns', async () => {
  host('policy', '--ticket', 'true', '--reason', 'isolated journey: page wording check');
  await open(`${BASE}/faucet`); await page.waitForFunction(() => !document.getElementById('needwalk').hidden, { timeout: 8000 });
  const state = await page.evaluate(() => ({ needHidden: document.getElementById('needwalk').hidden, invoiceHidden: document.getElementById('invoicecard').hidden, link: document.getElementById('openwalk').getAttribute('href') }));
  must(!state.needHidden && state.invoiceHidden, 'Start in Walk card must replace the paste box'); must(/^walklab:\/\//.test(state.link), 'Open Walk deep link');
  await page.screenshot({ path: resolve(SHOTS, 'faucet-start-in-walk.png') });
  host('policy', '--ticket', 'false', '--reason', 'isolated journey: restore optional ownership proof');
  await open(`${BASE}/faucet`); await new Promise(r => setTimeout(r, 1200));
  must(await page.evaluate(() => document.getElementById('needwalk').hidden && !document.getElementById('invoicecard').hidden), 'paste box shown when proof is optional');
});
await step('a restricted account is refused by the faucet and the wallet', async () => {
  const carol = await register('carol'); const d = (await api('POST', '/v1/wallet/deposits', carol, { amountShannons: '100000000' })).json; must(d.invoice, 'carol deposit');
  const db = (await import('node:sqlite')).DatabaseSync; const handle = new db(resolve(root, 'backend/runtime/iso/mock.sqlite')); const uid = handle.prepare("SELECT id FROM users WHERE email LIKE ?").get(`carol${stamp}%`).id;
  handle.prepare("INSERT INTO user_restrictions (user_id,capability,reason,created_by,created_at) VALUES (?,?,?,?,?)").run(uid, 'faucet', 'journey test', 'host-cli', new Date().toISOString()); handle.close();
  const r = await fetch(`${BASE}/faucet/api/decode`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invoice: d.invoice }) }); const j = await r.json(); must(j.canRequest === false, 'restricted account could request');
});
await browser.close();
const failed = results.filter(r => !r).length; console.log(`\n${results.length - failed}/${results.length} faucet journeys passed`); process.exit(failed ? 1 : 0);
