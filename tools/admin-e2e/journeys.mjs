// Walk Admin browser journeys. Runs against an ISOLATED instance only (never the live service).
//   node tools/admin-e2e/journeys.mjs            (expects backend/runtime/iso to be running on :8790)
// Env: ADMIN_URL, ISO_EMAIL, ISO_PASSWORD, CHROME_PATH, SHOTS_DIR
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import puppeteer from 'puppeteer-core';

const root = resolve(import.meta.dirname, '..', '..');
const { totpAt, stepOf } = await import(pathToFileURL(resolve(root, 'backend/src/totp.mjs')).href);
const URL_BASE = process.env.ADMIN_URL ?? 'http://127.0.0.1:8790';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_BASE)) throw new Error('Refusing to run journeys against anything but a local instance.');
const EMAIL = process.env.ISO_EMAIL ?? 'isoadmin@walk.test'; const PASSWORD = process.env.ISO_PASSWORD ?? 'iso-test-password-1';
const SHOTS = resolve(process.env.SHOTS_DIR ?? resolve(root, 'artifacts', 'shots')); mkdirSync(SHOTS, { recursive: true });
const secret = readFileSync(resolve(root, 'backend/runtime/iso/secret.txt'), 'utf8').trim();
const results = []; const problems = [];
const step = async (name, fn) => { try { await fn(); results.push({ name, ok: true }); console.log(`PASS ${name}`); } catch (e) { results.push({ name, ok: false, error: e.message }); console.log(`FAIL ${name}: ${e.message}`); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 1366, height: 860 });
page.on('console', m => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
page.on('response', r => { if (r.url().includes('/admin/api/') && (r.status() >= 500 || (r.status() === 401 && !r.url().endsWith('/login')))) problems.push(`HTTP ${r.status()} ${r.url()}`); });

const text = () => page.evaluate(() => document.body.innerText);
const goto = async hash => { await page.goto(`${URL_BASE}/admin#/${hash}`, { waitUntil: 'networkidle0' }); await page.evaluate(h => { location.hash = `#/${h}`; }, hash); await sleep(150); await page.waitForSelector('body[data-ready="1"], .login', { timeout: 20000 }); };
const shot = async name => page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage: false });
const fullShot = async name => page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage: true });
const clickText = async (selector, label) => { const ok = await page.evaluate((sel, l) => { const e = [...document.querySelectorAll(sel)].find(x => x.textContent.trim().startsWith(l)); if (!e) return false; e.click(); return true; }, selector, label); if (!ok) throw new Error(`No ${selector} starting with “${label}”`); await sleep(400); };
const api = (method, path, body, token) => page.evaluate(async (m, p, b, t) => { const r = await fetch(p, { method: m, headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; }, method, path, body, token);
const token = () => page.evaluate(() => sessionStorage.getItem('walk-admin'));
/** Confirms the open dialog; fills the password if a second dialog asks for it. */
const confirmChange = async ({ expectPassword = null } = {}) => {
  await page.waitForSelector('dialog[open]'); await clickText('dialog[open] button[type=submit]', ''); await sleep(700);
  const asksPassword = await page.evaluate(() => Boolean(document.querySelector('dialog[open] input[type=password]')));
  if (expectPassword !== null && asksPassword !== expectPassword) throw new Error(`password prompt ${asksPassword ? 'appeared' : 'did not appear'} (expected ${expectPassword})`);
  if (asksPassword) { await page.type('dialog[open] input[type=password]', PASSWORD); await clickText('dialog[open] button[type=submit]', ''); await sleep(900); }
  return asksPassword;
};

await step('sign in with password and authenticator code', async () => {
  await page.goto(`${URL_BASE}/admin`, { waitUntil: 'networkidle0' }); await shot('00-sign-in');
  await page.type('#e', EMAIL); await page.type('#p', PASSWORD);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.$eval('#c', e => { e.value = ''; }); await page.type('#c', totpAt(secret, stepOf(Date.now())));
    await page.click('button[type=submit]'); await sleep(1200);
    if (await page.$('.shell')) return;
    if (attempt === 0) await sleep(31000); // a code can only be used once per 30-second window
  }
  throw new Error('could not sign in');
});

const PAGES = [['overview', '01-overview'], ['overview?range=30d', '01b-overview-30d'], ['users', '02-users'], ['campaigns', '04-campaigns'], ['communities', '05-communities'], ['money', '06-wallets-and-transactions'], ['faucet', '07-faucet'], ['reviews', '08-evidence-reviews'], ['analytics', '09-analytics'], ['feedback', '10-feedback'], ['activity', '11-administrative-activity'], ['settings', '12-settings'], ['advanced', '13-advanced']];
for (const [hash, name] of PAGES) {
  await step(`page renders: ${hash}`, async () => { await goto(hash); const t = await text(); if (/Something went wrong/.test(t)) throw new Error(t.slice(0, 200)); if (!(await page.$('h1'))) throw new Error('no heading'); await fullShot(name); });
}

await step('user detail: plain-language permissions and an open campaign', async () => {
  await goto('users'); await page.click('tbody tr.click'); await sleep(900);
  const t = await text(); for (const w of ['Can use Walk Wallet', 'Can receive testnet CKB', 'Can sponsor campaigns', 'Can participate in sponsored challenges', 'Can review campaign evidence', 'Can administer Walk']) if (!t.includes(w)) throw new Error(`missing “${w}”`);
  await fullShot('03-user-detail');
});
await step('campaign detail opens from the list', async () => { await goto('campaigns'); await page.click('tbody tr.click'); await sleep(900); if (!(await text()).includes('Participants / capacity')) throw new Error('detail missing'); await fullShot('04b-campaign-detail'); });
await step('transaction detail shows the lifecycle', async () => { await goto('money'); const rows = await page.$$('tbody tr.click'); if (!rows.length) throw new Error('no transactions'); await rows[0].click(); await sleep(900); if (!(await text()).includes('Fiber payment evidence')) throw new Error('evidence panel missing'); await fullShot('06b-transaction-detail'); });

await step('every detail page opens: all users, campaigns and transactions (no "Something went wrong")', async () => {
  const t = await token(); const bad = [];
  const check = async (hash, label) => { await goto(hash); await sleep(700); const body = await text(); if (/Something went wrong/.test(body)) bad.push(label + ': ' + body.split('Something went wrong')[1].slice(0, 90).replace(/\s+/g, ' ')); };
  for (const u of (await api('GET', '/admin/api/v2/users', null, t)).json.users) await check('users/' + u.id, 'user ' + u.handle);
  for (const c of (await api('GET', '/admin/api/v2/campaigns', null, t)).json.campaigns) await check('campaigns/' + c.id, 'campaign ' + c.title);
  for (const p of (await api('GET', '/admin/api/v2/payments', null, t)).json.payments) await check('money/payment/' + encodeURIComponent(p.type) + '/' + p.id, 'payment ' + p.type);
  if (bad.length) throw new Error(bad.slice(0, 4).join(' | '));
});
await step('workflow: change the default wallet policy (owner password asked once), then restore it', async () => {
  await api('POST', '/admin/api/v2/settings', { patch: { walletAccess: 'approved' }, reason: 'journey test reset' }, await token()); // narrowing never needs a password
  await goto('settings'); const before = 'approved';
  await page.select('select[aria-label="Wallet access"]', 'everyone'); const asked = await confirmChange({ expectPassword: true });
  const mid = (await api('GET', '/admin/api/v2/settings', null, await token())).json.settings.walletAccess; if (mid === before) throw new Error('policy did not change');
  await goto('settings'); await page.select('select[aria-label="Wallet access"]', before); await confirmChange({ expectPassword: false }); // inside the 10-minute window: no second password prompt
  const after = (await api('GET', '/admin/api/v2/settings', null, await token())).json.settings.walletAccess; if (after !== before) throw new Error('policy was not restored');
  if (!asked) throw new Error('first change should have asked for the password');
});
await step('workflow: restrict then restore a permission on a user', async () => {
  await goto('users'); await page.click('tbody tr.click'); await sleep(900);
  const toggleFaucet = async () => { await page.evaluate(() => document.querySelector('button.sw[aria-label="Can receive testnet CKB"]').click()); await sleep(300); await confirmChange(); await sleep(700); };
  const state = () => page.evaluate(() => document.querySelector('button.sw[aria-label="Can receive testnet CKB"]')?.getAttribute('aria-checked'));
  const was = await state(); await toggleFaucet(); const now = await state(); if (now === was) throw new Error('toggle did not change the permission'); await shot('03b-permission-changed'); await toggleFaucet(); if ((await state()) !== was) throw new Error('permission not restored');
});
await step('workflow: faucet limit saves on its own and shows the effect first', async () => {
  await goto('faucet'); const input = await page.$('input[aria-label="Wait between requests"]'); await input.click({ clickCount: 3 }); await input.type('45'); await sleep(900);
  if (!(await text()).includes('could send')) throw new Error('no effect preview'); await shot('07b-faucet-preview');
  await page.evaluate(() => { const row = document.querySelector('input[aria-label="Wait between requests"]').closest('.perm'); row.querySelector('button').click(); }); await sleep(300); await confirmChange();
  const s = (await api('GET', '/admin/api/faucet', null, await token())).json; if (s.cooldownSeconds !== 45) throw new Error(`cooldown is ${s.cooldownSeconds}`);
  await api('POST', '/admin/api/faucet/config', { cooldownSeconds: 0, reason: 'restore after the journey test' }, await token());
});
await step('mobile layout: menu opens, no horizontal overflow', async () => {
  await page.setViewport({ width: 390, height: 844, isMobile: true }); await goto('overview'); await shot('14-mobile-overview');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (overflow > 4) throw new Error(`horizontal overflow ${overflow}px`);
  await page.click('button.menu'); await sleep(300); await shot('14b-mobile-menu'); await page.mouse.click(380, 400); await sleep(300); if (await page.$('aside.open')) throw new Error('menu did not close when tapping outside it');
  await goto('faucet'); await shot('14c-mobile-faucet'); const o2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o2 > 4) throw new Error(`faucet overflow ${o2}px`);
  await page.setViewport({ width: 1366, height: 860 });
});
await step('sign out returns to the sign-in page', async () => { await goto('overview'); await clickText('button', 'Sign out'); await sleep(700); if (!(await page.$('form.card'))) throw new Error('sign-in form not shown'); });
await step('no script errors or server errors during the journeys', async () => { if (problems.length) throw new Error(problems.slice(0, 5).join(' | ')); });

await browser.close();
const failed = results.filter(r => !r.ok); console.log(`\n${results.length - failed.length}/${results.length} journeys passed; screenshots in ${SHOTS}`);
process.exit(failed.length ? 1 : 0);
