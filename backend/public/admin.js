(() => {
  'use strict';
  const app = document.getElementById('app'); const toastEl = document.getElementById('toast');
  const CKB = 100000000n;
  let token = sessionStorage.getItem('walk-admin') || ''; let me = null; let badges = {}; let seq = 0;

  // ---------------------------------------------------------------- helpers (all text goes through textContent: nothing from the server is ever parsed as HTML)
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  };
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const ckb = v => { if (v === null || v === undefined || v === '') return '—'; let n; try { n = BigInt(v); } catch { return '—'; } const neg = n < 0n; if (neg) n = -n; const w = (n / CKB).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); const f = (n % CKB).toString().padStart(8, '0').replace(/0+$/, ''); return `${neg ? '−' : ''}${w}${f ? '.' + f : ''} CKB`; };
  const num = v => (v === null || v === undefined ? null : Number(v).toLocaleString('en-US'));
  const toShannons = v => { const t = String(v).replace(/,/g, '').trim(); if (!/^\d+(\.\d{1,8})?$/.test(t)) throw new Error('Enter an amount in CKB, for example 50 or 0.5.'); const [w, f = ''] = t.split('.'); return String(BigInt(w) * CKB + BigInt(f.padEnd(8, '0'))); };
  const inCkb = s => { const n = BigInt(s); const w = n / CKB; const f = (n % CKB).toString().padStart(8, '0').replace(/0+$/, ''); return f ? `${w}.${f}` : String(w); };
  const when = iso => { if (!iso) return '—'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—'; return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const ago = iso => { if (!iso) return 'never'; const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`; return `${Math.round(m / 1440)} d ago`; };
  const chip = (text, tone = 'mute') => el('span', { class: `chip c-${tone}` }, text);
  const statusTone = s => ({ credited: 'ok', settled: 'ok', paid: 'ok', confirmed: 'ok', approved: 'ok', active: 'ok', open: 'info', pending: 'warn', sending: 'warn', uncertain: 'bad', failed: 'bad', rejected: 'bad', expired: 'mute', restricted: 'bad', closed: 'mute', ended: 'mute', 'awaiting funding': 'warn', upcoming: 'info', cancelled: 'mute' })[String(s).toLowerCase()] || 'mute';
  const toast = (text, bad) => { toastEl.textContent = text; toastEl.className = bad ? 'bad' : ''; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, 4200); };
  const stat = (value, label, note, na) => el('div', { class: `stat${value === null || value === undefined ? ' na' : ''}` }, el('div', { class: 'v' }, value === null || value === undefined ? (na || 'Insufficient data') : value), el('div', { class: 'l' }, label), note ? el('div', { class: 'n' }, note) : null);
  const card = (title, ...body) => el('section', { class: 'card' }, title ? el('h2', {}, title) : null, ...body);
  const empty = text => el('div', { class: 'empty' }, text);
  const table = (cols, rows, { onRow, none = 'Nothing to show yet.' } = {}) => rows.length === 0 ? empty(none) : el('div', { class: 'tw' }, el('table', {}, el('thead', {}, el('tr', {}, cols.map(c => el('th', { class: c.num ? 'num' : '' }, c.h)))), el('tbody', {}, rows.map(r => el('tr', { class: onRow ? 'click' : '', tabindex: onRow ? '0' : undefined, onclick: onRow ? () => onRow(r) : undefined, onkeydown: onRow ? e => { if (e.key === 'Enter') onRow(r); } : undefined }, cols.map(c => el('td', { class: c.num ? 'num' : '' }, c.f(r))))))));
  const kv = pairs => el('dl', { class: 'kv' }, pairs.filter(Boolean).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v ?? '—')]));
  const go = hash => { location.hash = hash; };

  // ---------------------------------------------------------------- charts (inline SVG/CSS, no libraries)
  const bars = (series, label) => {
    const max = Math.max(1, ...series.map(s => s.value)); const total = series.reduce((a, s) => a + s.value, 0); const showValues = series.length <= 14;
    const detail = el('div', { class: 'small mut', style: 'min-height:20px;margin-top:6px' }, `Total ${total.toLocaleString('en-US')} · highest ${Math.max(0, ...series.map(s => s.value))}. Tap or hover a bar for its exact value.`);
    const step = Math.max(1, Math.ceil(series.length / 6));
    return el('div', { role: 'group', 'aria-label': label }, el('div', { class: 'bars' }, series.map(s => el('button', { class: 'b1', type: 'button', title: `${s.label}: ${s.value}`, 'aria-label': `${s.label}: ${s.value}`, onclick: () => { detail.textContent = `${s.label}: ${s.value}`; } }, el('em', {}, showValues && s.value ? s.value : ''), el('i', { class: s.value ? '' : 'z', style: `height:${Math.max(2, Math.round((s.value / max) * 100))}%` })))),
      el('div', { class: 'axis' }, series.map((s, i) => el('span', { style: i % step === 0 || i === series.length - 1 ? '' : 'visibility:hidden' }, s.label))), detail);
  };
  const funnel = f => el('div', { class: 'funnel' }, f.steps.map((s, i) => el('div', { class: 'step' }, el('div', { class: 'row' }, el('span', {}, `${i + 1}. ${s.label} `, chip(s.source === 'events' ? 'events' : 'database', s.source === 'events' ? 'info' : 'mute')), el('b', {}, s.value === null ? 'Insufficient data' : `${num(s.value)}${i > 0 && s.ofPrevious !== null ? `  ·  ${s.ofPrevious}% of previous` : ''}`)), el('div', { class: 'meter' }, el('i', { style: `width:${s.value && f.steps[0].value ? Math.min(100, Math.round((s.value / f.steps[0].value) * 100)) : 0}%` })), s.note ? el('div', { class: 'small faint' }, s.note) : null)));

  // ---------------------------------------------------------------- network and dialogs
  // The script this page runs and the server's current script must match. An open tab from before an update would otherwise misread changed API responses.
  const BUILD = document.querySelector('meta[name=walk-admin-build]')?.content ?? '';
  const call = async (method, path, body) => {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const live = r.headers.get('x-walk-admin-build');
    if (BUILD && live && live !== BUILD) throw Object.assign(new Error('Walk Admin was updated while this page was open. Reload the page to continue; nothing was lost.'), { stale: true });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && token) { token = ''; sessionStorage.removeItem('walk-admin'); me = null; render(); }
    if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong.'), { code: j.code, critical: j.critical, status: r.status });
    return j;
  };
  const ask = ({ title, hint, fields = [], confirm = 'Confirm', danger = false }) => new Promise(resolve => {
    const dlg = el('dialog', { 'aria-label': title }); const inputs = {};
    const form = el('form', { method: 'dialog' }, el('h3', {}, title), hint ? el('p', { class: 'hint' }, hint) : null,
      fields.map(f => { const input = f.options ? el('select', {}, f.options.map(([v, t]) => el('option', { value: v, selected: v === f.value }, t))) : el('input', { type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder, autocomplete: f.type === 'password' ? 'current-password' : 'off', inputmode: f.inputmode }); inputs[f.name] = input; return el('label', {}, f.label, input, f.help ? el('div', { class: 'hint' }, f.help) : null); }),
      el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn alt', onclick: () => dlg.close('cancel') }, 'Cancel'), el('button', { type: 'submit', class: `btn${danger ? ' danger' : ''}`, value: 'ok' }, confirm)));
    dlg.append(form); document.body.append(dlg);
    dlg.addEventListener('close', () => { const ok = dlg.returnValue === 'ok'; const out = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value])); dlg.remove(); resolve(ok ? out : null); });
    dlg.showModal(); Object.values(inputs)[0]?.focus();
  });
  /** Runs a change. Asks for the reason (prefilled), and for the password only when the server says a fresh sign-in is needed. */
  const change = async ({ title, hint, fields = [], reason = 'Routine change', confirm, danger, send, done }) => {
    const v = await ask({ title, hint, confirm, danger, fields: [...fields, { name: 'reason', label: 'Reason (kept in the activity log)', value: reason }] });
    if (!v) return;
    let password = '';
    for (;;) {
      try { const result = await send({ ...v, ...(password ? { confirmPassword: password } : {}) }); toast('Saved.'); if (done) await done(result); else render(); return; }
      catch (e) {
        if (e.code === 'step_up_required') { const p = await ask({ title: e.critical ? 'Confirm your password' : 'Confirm it is you', hint: e.critical ? 'This is a critical change, so Walk always asks.' : 'Your password stays valid for 10 minutes for related changes.', fields: [{ name: 'p', label: 'Walk password', type: 'password' }], confirm: 'Continue' }); if (!p) return; password = p.p; continue; }
        toast(e.message, true); return;
      }
    }
  };

  // ---------------------------------------------------------------- shell
  const NAV = [
    ['Run', [['overview', 'Overview'], ['users', 'Users'], ['campaigns', 'Challenges & campaigns'], ['communities', 'Communities']]],
    ['Money', [['money', 'Wallets & transactions'], ['faucet', 'Faucet']]],
    ['Trust', [['reviews', 'Evidence reviews'], ['feedback', 'Feedback'], ['activity', 'Administrative activity']]],
    ['Insight', [['adoption', 'Adoption'], ['analytics', 'Analytics']]],
    ['System', [['settings', 'Settings'], ['advanced', 'Advanced']]],
  ];
    const shell = (title, subtitle, actions, ...body) => {
    const { page } = parseHash();
    const nav = el('nav', { class: 'nav', 'aria-label': 'Sections' }, NAV.map(([group, items]) => [el('div', { class: 'navgrp' }, group), items.map(([key, label]) => el('a', { href: `#/${key}`, 'aria-current': page === key ? 'page' : undefined, onclick: () => document.querySelector('aside')?.classList.remove('open') }, label, badges[key] ? el('span', { class: 'badge' }, badges[key]) : null))]));
    const side = el('aside', {}, el('div', { class: 'brand' }, el('span', { class: 'logo' }, 'W'), 'Walk Admin'), nav, el('div', { class: 'spacer' }), el('div', { class: 'me' }, el('div', {}, me?.displayName || me?.handle || ''), el('div', { class: 'small' }, me?.roles?.includes('super_admin') ? 'Owner (super administrator)' : 'Administrator'), el('button', { onclick: signOut }, 'Sign out')));
    return el('div', { class: 'shell' }, side, el('main', { class: 'content', id: 'main' }, el('div', { class: 'top' }, el('button', { class: 'btn alt sm menu', 'aria-label': 'Open menu', onclick: () => side.classList.toggle('open') }, 'Menu'), el('div', {}, el('h1', {}, title), subtitle ? el('div', { class: 'sub' }, subtitle) : null), el('div', { class: 'grow' }), actions), ...body));
  };
  document.addEventListener('click', e => { const side = document.querySelector('aside.open'); if (side && !side.contains(e.target) && !e.target.closest('.menu')) side.classList.remove('open'); });
  const mount = node => { app.replaceChildren(node); window.scrollTo(0, 0); };
  const signOut = async () => { try { await call('POST', '/admin/api/logout'); } catch { /* already gone */ } token = ''; sessionStorage.removeItem('walk-admin'); me = null; render(); };
  const rangeChips = (current, set, all = ['today', '7d', '30d', 'all']) => el('div', { class: 'chips', role: 'group', 'aria-label': 'Date range' }, all.map(r => el('button', { 'aria-pressed': String(r === current), onclick: () => set(r) }, { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', all: 'All time' }[r])));

  // ---------------------------------------------------------------- sign in
  const loginView = () => {
    const email = el('input', { type: 'text', autocomplete: 'username', id: 'e' }); const pw = el('input', { type: 'password', autocomplete: 'current-password', id: 'p' }); const code = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', id: 'c' }); const msg = el('div', { class: 'small', role: 'alert', style: 'color:var(--bad);min-height:20px;margin-top:8px' });
    const submit = async e => { e.preventDefault(); msg.textContent = ''; try { const r = await call('POST', '/admin/api/login', { email: email.value, password: pw.value, code: code.value }); token = r.token; sessionStorage.setItem('walk-admin', token); pw.value = ''; code.value = ''; await boot(); } catch (err) { msg.textContent = err.message; } };
    mount(el('div', { class: 'login' }, el('div', { class: 'brand', style: 'color:var(--forest)' }, el('span', { class: 'logo', style: 'background:var(--forest);color:var(--lime)' }, 'W'), 'Walk Admin'),
      el('form', { class: 'card', onsubmit: submit }, el('h1', {}, 'Sign in'), el('div', { class: 'mut small' }, 'Use your Walk email and password, plus the 6-digit code from your authenticator app.'),
        el('label', { for: 'e', style: 'display:block;margin-top:14px;font-weight:600' }, 'Email'), email, el('label', { for: 'p', style: 'display:block;margin-top:12px;font-weight:600' }, 'Password'), pw, el('label', { for: 'c', style: 'display:block;margin-top:12px;font-weight:600' }, 'Authenticator code'), code, msg, el('button', { class: 'btn', type: 'submit', style: 'width:100%;margin-top:8px' }, 'Sign in'))));
    email.focus();
  };

  // ---------------------------------------------------------------- pages
  const pages = {};

  const COHORTS = [['founder_owner', 'Founder / owner'], ['team_member', 'Team member'], ['internal_tester', 'Internal tester'], ['assisted_tester', 'Assisted tester'], ['independent_tester', 'Independent external tester'], ['ordinary_user', 'Ordinary user'], ['synthetic', 'Synthetic / automated test account'], ['unclassified', 'Unclassified']];
  const cohortName = k => (COHORTS.find(c => c[0] === k) || [k, String(k).replaceAll('_', ' ')])[1];
  const cohortFilter = (current, set) => el('select', { 'aria-label': 'Account group', onchange: e => set(e.target.value) }, [['', 'All accounts'], ['independent', 'Independent users only (testers + ordinary users)'], ...COHORTS].map(([v, t]) => el('option', { value: v, selected: v === current }, t)));
  const filterBar = (range, cohort, route) => el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, cohortFilter(cohort, c => go(`#/${route}?${new URLSearchParams({ range, cohort: c })}`)), rangeChips(range, r => go(`#/${route}?${new URLSearchParams({ range: r, cohort })}`)));
  const coverageNote = cov => el('div', { class: `banner ${cov.trackingBegan ? 'info' : 'warn'}` }, el('b', {}, 'Coverage:'), cov.text, cov.trackingBegan && !cov.wauComplete ? ' Weekly and monthly figures are partial until tracking has run that long.' : '');
  const sec = text => el('h2', { class: 'small mut', style: 'margin:20px 0 6px;letter-spacing:.7px' }, text);

  pages.overview = async ({ query }) => {
    const range = query.range || '7d'; const cohort = query.cohort || '';
    const o = await call('GET', `/admin/api/v2/overview?${new URLSearchParams({ range, cohort })}`);
    const failing = o.availability.checks.filter(c => !c.ok);
    badges = { reviews: o.campaigns.pendingReviews || '', feedback: o.feedback.open || '' };
    const p = o.people; const a = o.active; const m = o.money; const c = o.campaigns; const ch = o.challenges; const hc = o.health; const cov = o.coverage;
    const hcNote = hc.eventsConnected === null ? 'Seen when steps are shared or evidence is submitted' : `${hc.eventsConnected} reported by the app itself`;
    const banner = failing.length ? el('div', { class: 'banner bad', role: 'alert' }, el('b', {}, 'Needs attention:'), `${failing.map(f => f.name.replaceAll('_', ' ')).join(', ')} not responding.`, el('a', { href: '#/advanced' }, 'Open diagnostics'))
      : o.availability.checks.length ? el('div', { class: 'banner ok' }, el('b', {}, 'All systems normal.'), `Checked ${ago(o.availability.checks[0].last)}.`) : el('div', { class: 'banner info' }, 'System checks will appear after the first minute of operation.');
    const inR = label => `${label} · ${o.label}`;
    mount(shell('Overview', `${o.cohort ? `${cohortName(o.cohort === 'independent' ? 'ordinary_user' : o.cohort).replace('Ordinary user', 'Independent users')} · ` : ''}Showing ${o.label}. Cards say whether a figure is for the period or all time.`, filterBar(range, cohort, 'overview'), banner, coverageNote(cov),
      sec('PEOPLE'),
      el('div', { class: 'grid g4' }, stat(num(p.total), 'Registered accounts', 'all time'), stat(num(p.newInRange), 'New registrations', o.label), stat(num(p.independent), 'Independent users', 'external testers + ordinary users'), stat(num(p.unclassified), 'Unclassified accounts', 'set their group on the user page'),
        stat(num(a.dau), 'Active in the last 24 hours (DAU)', 'opened the app'), stat(num(a.wau), 'Active in the last 7 days (WAU)', cov.wauComplete ? null : `partial: ${cov.daysTracked} day(s) of tracking`), stat(num(a.mau), 'Active in the last 30 days (MAU)', cov.mauComplete ? null : `partial: ${cov.daysTracked} day(s) of tracking`), stat(num(a.inPeriod), 'Active in period', o.label), stat(num(a.returning), 'Returning users', 'active on 2+ different days')),
      sec('FITNESS AND SOCIAL'),
      el('div', { class: 'grid g4' }, stat(num(hc.synced), 'Health Connect data received', hcNote), stat(num(hc.deviceLinked), 'Phones linked to accounts', 'a link, not proof of sync'), stat(num(o.communities.total), 'Communities', `${o.communities.newInRange} new in period`), stat(num(o.communities.memberships), 'Community memberships', `${o.communities.newMemberships} new in period`),
        stat(num(ch.communityActive), 'Community challenges running now'), stat(num(ch.communityEnded), 'Community challenges ended', 'all time')),
      sec('SPONSORED CAMPAIGNS'),
      el('div', { class: 'grid g4' }, stat(num(c.total), 'Campaigns', `${c.funded} funded`), stat(num(ch.sponsoredActive), 'Running now'), stat(num(ch.campaignsClosed), 'Campaigns closed or ended', 'organiser side'), stat(num(ch.participantsJoined), 'Participants joined', o.label),
        stat(num(ch.completedAttempts), 'Completed participant attempts', `${ch.completedAttemptsAll} all time · paid reward, milestone or approved evidence`), stat(num(c.pendingReviews), 'Evidence waiting for review'), stat(ckb(c.fundedInRangeShannons), 'Campaign funding', `${o.label}; ${ckb(c.fundedShannons)} all time`), stat(ckb(c.rewardsInRangeShannons), 'Rewards distributed', `${o.label} (${c.rewardsInRangeCount}); ${ckb(c.rewardsPaidShannons)} all time`)),
      sec('TESTNET MONEY'),
      el('div', { class: 'grid g4' }, stat(ckb(m.depositsShannons), 'Deposits', `${m.deposits} in period · Fiber`), stat(ckb(m.withdrawalsShannons), 'Withdrawals', `${m.withdrawals} in period · Fiber`), stat(ckb(m.faucetShannons), 'Faucet distributions', `${m.faucetDistributions} in period · Fiber`)),
      el('p', { class: 'small faint' }, m.rails.fiber, ' ', m.rails.internal),
      sec('FEEDBACK AND DOWNLOADS'),
      el('div', { class: 'grid g4' }, stat(num(o.feedback.open), 'Open feedback', `${o.feedback.total} in total · ${o.feedback.newInRange} new in period`), stat(num(o.downloads.requests), 'Download requests', `${o.downloads.total} all time · ${o.downloads.note}`)),
      sec('TRENDS'),
      el('div', { class: 'grid g3' },
        card(`Registrations ${o.label}`, bars(o.trends.registrations, 'Registrations')),
        card(`People active ${o.label}`, o.trends.activeUsers ? bars(o.trends.activeUsers, 'People active') : empty('Not measured: usage tracking has not collected any events yet.')),
        card(`Faucet payments ${o.label}`, bars(o.trends.faucet, 'Faucet payments'))),
      el('div', { class: 'grid g2' },
        card('Quick actions', el('div', { class: 'grid', style: 'gap:8px' }, el('a', { class: 'btn alt', href: '#/faucet' }, 'Manage the faucet'), el('a', { class: 'btn alt', href: '#/reviews' }, `Review evidence${c.pendingReviews ? ` (${c.pendingReviews})` : ''}`), el('a', { class: 'btn alt', href: '#/feedback' }, 'Read feedback'), el('a', { class: 'btn alt', href: '#/users' }, 'Find or classify a user'), el('a', { class: 'btn alt', href: '#/analytics' }, 'Open analytics'))),
        card('Recent activity', o.recent.length ? el('div', {}, o.recent.map(r => el('div', { style: 'display:flex;gap:10px;padding:6px 0;border-bottom:1px solid #eef1ec' }, el('span', { class: 'faint small', style: 'width:92px;flex:none' }, ago(r.ts)), el('span', {}, r.text, r.who ? el('span', { class: 'mut' }, ` · ${r.who}`) : null), r.kind === 'admin' ? chip('admin', 'info') : null))) : empty('No activity yet.')))));
  };

  const PERM_ORDER = ['wallet', 'faucet', 'sponsor', 'participate', 'review', 'admin'];
  const SOURCE = { granted: ['Granted directly', 'ok'], default: ['Default policy', 'info'], inherited: ['Inherited', 'info'], restricted: ['Restricted', 'bad'], none: ['Not granted', 'mute'] };
  pages.users = async ({ args, query }) => {
    if (args[0]) return userDetail(args[0]);
    const q = query.q || ''; const cohort = query.cohort || ''; const permission = query.permission || '';
    const d = await call('GET', `/admin/api/v2/users?${new URLSearchParams({ q, cohort, permission })}`);
    const search = el('input', { type: 'search', placeholder: 'Search by name, username or email', value: q, 'aria-label': 'Search users', onkeydown: e => { if (e.key === 'Enter') go(`#/users?${new URLSearchParams({ q: e.target.value, cohort, permission })}`); } });
    const sel = (name, value, options) => el('select', { 'aria-label': name, onchange: e => go(`#/users?${new URLSearchParams({ q, cohort: name === 'cohort' ? e.target.value : cohort, permission: name === 'permission' ? e.target.value : permission })}`) }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
    mount(shell('Users', `${d.users.length} shown`, null, card(null, el('div', { class: 'bar' }, search, sel('cohort', cohort, [['', 'All account groups'], ['independent', 'Independent users (testers + ordinary)'], ...COHORTS]), sel('permission', permission, [['', 'Any permission'], ['wallet', 'Can use wallet'], ['sponsor', 'Can sponsor'], ['review', 'Can review'], ['admin', 'Administrators']])),
      table([{ h: 'Person', f: u => el('div', {}, el('b', {}, u.displayName), el('div', { class: 'small mut' }, `@${u.handle} · ${u.emailMasked}`)) }, { h: 'Status', f: u => chip(u.status, statusTone(u.status)) }, { h: 'Group', f: u => (u.cohort === 'unclassified' ? chip('Unclassified', 'warn') : cohortName(u.cohort)) }, { h: 'Can', f: u => el('span', { class: 'small' }, [['wallet', 'Wallet'], ['faucet', 'Faucet'], ['sponsor', 'Sponsor'], ['review', 'Review'], ['admin', 'Admin']].filter(([k]) => u.can[k]).map(([, t]) => t).join(' · ') || '—') }, { h: 'Joined', f: u => when(u.createdAt) }, { h: 'Last active', f: u => ago(u.lastActivity) }], d.users, { onRow: u => go(`#/users/${u.id}`), none: 'No one matches that search.' }))));
  };
  const userDetail = async id => {
    const u = await call('GET', `/admin/api/v2/users/${id}`); const isOwner = me.roles.includes('super_admin');
    const toggle = (cap, on) => change({ title: on ? 'Allow this?' : 'Remove this?', hint: `${u.permissions[cap].label} — for ${u.displayName}.`, reason: on ? 'Approved' : 'Removed', confirm: on ? 'Allow' : 'Remove', danger: !on, send: b => call('POST', `/admin/api/v2/users/${id}/permissions/${cap}`, { on, ...b }) });
    const perms = card('What this person can do', PERM_ORDER.map(cap => { const p = u.permissions[cap]; const [label, tone] = SOURCE[p.source] || SOURCE.none; return el('div', { class: 'perm' }, el('div', { class: 't' }, p.label, ' ', chip(label, tone)), cap === 'admin' ? el('span', {}) : el('button', { class: 'sw', role: 'switch', 'aria-checked': String(p.allowed), 'aria-label': p.label, onclick: () => toggle(cap, !p.allowed) }), el('div', { class: 'd' }, p.detail)); }));
    const g = u.sponsorGrant;
    const sponsor = card('Sponsorship allowance', g ? kv([['Allowance', g.revoked_at ? 'Revoked' : g.cap_mode === 'none' ? 'No artificial cap — each campaign must still be genuinely funded' : `Optional cap of ${ckb(g.budget_cap_shannons)}`], ['Allocated so far', ckb(g.allocated_shannons)]]) : el('p', { class: 'mut' }, 'No individual allowance. Ordinary sponsor access follows the default policy; funding is always real.'),
      el('div', { class: 'bar', style: 'margin-top:12px' }, g && g.cap_mode !== 'none' && !g.revoked_at ? el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Remove the cap', hint: 'This removes the artificial cap. It does not create money: every campaign still needs a funded wallet or invoice.', confirm: 'Remove cap', reason: 'Removing the optional cap', send: b => call('POST', `/admin/api/users/${id}/allowance`, { capMode: 'none', ...b }) }) }, 'No artificial cap') : null,
        g && !g.revoked_at ? el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Set an optional cap', fields: [{ name: 'cap', label: 'Maximum total campaign funding (CKB)', inputmode: 'decimal' }], reason: 'Setting an optional cap', send: b => call('POST', `/admin/api/users/${id}/allowance`, { capMode: 'capped', capShannons: toShannons(b.cap), ...b }) }) }, 'Set a cap') : null));
    const fa = u.faucet;
    const faucet = card('Testnet CKB (faucet)', fa ? [kv([['Received so far', ckb(fa.usedShannons)], ['Lifetime allowance', fa.unlimited ? 'No limit' : ckb(fa.totalCapShannons)], ['Left today', fa.dailyRemainingShannons === null ? 'No daily limit' : ckb(fa.dailyRemainingShannons)]]),
      el('div', { class: 'bar', style: 'margin-top:10px' }, el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Custom lifetime allowance', hint: 'Use 0 to remove the lifetime limit for this person.', fields: [{ name: 'cap', label: 'Allowance (CKB)', value: fa.unlimited ? '0' : inCkb(fa.totalCapShannons), inputmode: 'decimal' }], send: b => call('POST', `/admin/api/users/${id}/faucet-allowance`, { totalCapShannons: toShannons(b.cap), ...b }) }) }, 'Change allowance')),
      fa.history.length ? table([{ h: 'When', f: r => when(r.createdAt) }, { h: 'Amount', f: r => ckb(r.amountShannons) }, { h: 'Status', f: r => chip(r.status, statusTone(r.status)) }, { h: 'Opened from', f: r => (r.via === 'app' ? 'Walk app' : 'Pasted invoice') }], fa.history) : null] : empty('The faucet is not available.'));
    const w = u.wallet;
    mount(shell(u.displayName, `@${u.handle} · ${u.emailMasked}`, el('a', { class: 'btn alt', href: '#/users' }, 'All users'),
      el('div', { class: 'grid g4' }, stat(chip(u.status, statusTone(u.status)), 'Status'), stat(when(u.createdAt), 'Joined'), stat(ago(u.lastActivity), 'Last activity'), stat(u.cohort === 'unclassified' ? chip('Unclassified', 'warn') : cohortName(u.cohort), 'Account group')),
      el('div', { class: 'bar', style: 'margin-top:12px' }, el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Account group', hint: 'Keeps your own, team and test accounts out of independent-user figures. Only independent testers and ordinary users count as independent.', fields: [{ name: 'cohort', label: 'This person is a…', value: u.cohort, options: COHORTS }], reason: 'Classifying this account', send: b => call('POST', `/admin/api/users/${id}/cohort`, { cohort: b.cohort, ...b }) }) }, 'Change account group'),
        isOwner && u.roles.includes('admin') && !u.roles.includes('super_admin') ? el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Remove administrator access', danger: true, confirm: 'Remove', send: b => call('DELETE', `/admin/api/users/${id}/roles/admin`, b) }) }, 'Remove administrator') : null,
        isOwner && !u.roles.includes('admin') ? el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Make administrator', hint: 'They sign in with password and an authenticator app. You will be shown the setup secret once.', confirm: 'Make administrator', send: b => call('POST', `/admin/api/users/${id}/roles/admin`, b), done: r => ask({ title: 'Authenticator secret', hint: 'Give this to them privately. It is shown only once.', fields: [{ name: 's', label: 'Secret', value: r.authenticator?.secret || '' }], confirm: 'Done' }).then(render) }) }, 'Make administrator') : null),
      el('div', { class: 'grid g2' }, perms, el('div', {}, sponsor, faucet)),
      el('div', { class: 'grid g2' },
        card('Wallet', w ? kv([['Available', ckb(w.availableShannons)], ['In campaigns', ckb(w.inCampaignsShannons)], ['Being withdrawn', ckb(w.withdrawingShannons)], ['Rewards earned', `${ckb(u.rewards.earnedShannons)} (${u.rewards.claims} paid)`]]) : el('p', { class: 'mut' }, 'No wallet access.')),
        card('Activity', kv([['Communities', u.communities.map(c => c.name).join(', ') || 'None'], ['Friends', u.friends], ['Challenges joined', `${u.challenges.free} community / ${u.challenges.sponsoredJoined} sponsored`], ['Campaigns created', u.campaigns.length]]))),
      u.campaigns.length ? card('Campaigns created', table([{ h: 'Title', f: c => c.title }, { h: 'Funding', f: c => chip(c.funding, statusTone(c.funding)) }, { h: 'Budget', f: c => ckb(c.budgetShannons), num: true }], u.campaigns, { onRow: c => go(`#/campaigns/${c.id}`) })) : null,
      el('div', { class: 'grid g2' },
        card('Deposits', table([{ h: 'When', f: d => when(d.createdAt) }, { h: 'Amount', f: d => ckb(d.amountShannons), num: true }, { h: 'Status', f: d => chip(d.status, statusTone(d.status)) }], u.deposits, { onRow: d => go(`#/money/payment/deposit/${d.id}`), none: 'No deposits.' })),
        card('Withdrawals', table([{ h: 'When', f: d => when(d.createdAt) }, { h: 'Amount', f: d => ckb(d.amountShannons), num: true }, { h: 'Status', f: d => chip(d.status, statusTone(d.status)) }], u.withdrawals, { onRow: d => go(`#/money/payment/withdrawal/${d.id}`), none: 'No withdrawals.' })))));
  };

  const campaignTable = list => table([{ h: 'Campaign', f: c => el('div', {}, el('b', {}, c.title), el('div', { class: 'small mut' }, `by @${c.organizer}`)) }, { h: 'State', f: c => chip(c.state, statusTone(c.state)) }, { h: 'Funding', f: c => ckb(c.budgetShannons), num: true }, { h: 'Paid out', f: c => ckb(c.paidShannons), num: true }, { h: 'People', f: c => c.participants, num: true }, { h: 'To review', f: c => (c.pendingReviews ? chip(c.pendingReviews, 'warn') : '—'), num: true }, { h: 'Ends', f: c => c.endsOn }], list, { onRow: c => go(`#/campaigns/${c.id}`), none: 'No campaigns match.' });
  pages.campaigns = async ({ args, query }) => {
    if (args[0]) return campaignDetail(args[0]);
    const q = query.q || ''; const status = query.status || '';
    const [d, free] = await Promise.all([call('GET', `/admin/api/v2/campaigns?${new URLSearchParams({ q, status })}`), call('GET', '/admin/api/challenges')]);
    mount(shell('Challenges & campaigns', 'Sponsored campaigns from every organiser, and community challenges.', null,
      card('Sponsored campaigns', el('div', { class: 'bar' }, el('input', { type: 'search', placeholder: 'Search title or organiser', value: q, 'aria-label': 'Search campaigns', onkeydown: e => { if (e.key === 'Enter') go(`#/campaigns?${new URLSearchParams({ q: e.target.value, status })}`); } }), el('select', { 'aria-label': 'State', onchange: e => go(`#/campaigns?${new URLSearchParams({ q, status: e.target.value })}`) }, [['', 'All states'], ['active', 'Active'], ['awaiting funding', 'Awaiting funding'], ['upcoming', 'Upcoming'], ['ended', 'Ended'], ['closed', 'Closed']].map(([v, t]) => el('option', { value: v, selected: v === status }, t)))), campaignTable(d.campaigns)),
      card('Community challenges', table([{ h: 'Challenge', f: c => c.title }, { h: 'Kind', f: c => c.kind }, { h: 'Status', f: c => chip(c.status, statusTone(c.status)) }, { h: 'People', f: c => c.participants, num: true }, { h: 'Dates', f: c => `${c.starts_on} → ${c.ends_on}` }], free.free, { none: 'No community challenges yet.' }))));
  };
  const campaignDetail = async id => {
    const c = await call('GET', `/admin/api/v2/campaigns/${id}`);
    mount(shell(c.title, `by @${c.organizer} · ${c.startsOn} → ${c.endsOn}`, el('a', { class: 'btn alt', href: '#/campaigns' }, 'All campaigns'),
      el('div', { class: 'grid g4' }, stat(chip(c.state, statusTone(c.state)), 'State'), stat(ckb(c.budgetShannons), 'Total funding', c.funding === 'confirmed' ? 'confirmed' : 'not yet funded'), stat(ckb(c.rewardPerUserShannons), 'Reward per participant', c.rewardModel), stat(ckb(c.paidShannons), 'Rewards distributed'),
        stat(`${c.participants} / ${c.capacity ?? '—'}`, 'Participants / capacity'), stat(ckb(c.reservedShannons), 'Reserved for rewards'), stat(ckb(c.escrowRemainingShannons), 'Remaining in escrow'), stat(ckb(c.refundableShannons), 'Refundable to organiser', c.closedAt ? 'campaign closed' : 'only after closing')),
      el('div', { class: 'grid g2' }, card('Evidence', kv([['Waiting for review', c.evidence.pending], ['Approved', c.evidence.approved], ['Rejected', c.evidence.rejected], ['Claim deadline', c.claimDeadline || '—'], ['Step goal', c.targetSteps ? num(c.targetSteps) : '—']]), c.evidence.pending ? el('p', {}, el('a', { class: 'btn alt sm', href: '#/reviews' }, 'Open the review queue')) : null),
        card('Milestones', c.milestones.length ? table([{ h: '#', f: m => m.idx + 1 }, { h: 'Milestone', f: m => m.title }, { h: 'Steps', f: m => num(m.target_steps), num: true }, { h: 'Reward', f: m => ckb(m.reward_shannons), num: true }], c.milestones) : empty('This campaign has a single goal, not milestones.'))),
      card('Payment records', table([{ h: 'When', f: r => when(r.createdAt) }, { h: 'Person', f: r => `@${r.who}` }, { h: 'Amount', f: r => ckb(r.amountShannons), num: true }, { h: 'Status', f: r => chip(r.status, statusTone(r.status)) }, { h: 'Paid via', f: r => r.paidVia }], c.claims, { onRow: r => go(`#/money/payment/reward/${r.id}`), none: 'No rewards claimed yet.' }), el('p', { class: 'small' }, el('a', { href: `#/money/payment/campaign funding/${c.id}` }, 'Open the funding payment'))),
      card('Participants', c.participantsList.length ? table([{ h: 'Person', f: p => `@${p.handle}` }, { h: 'Joined', f: p => when(p.joined_at) }], c.participantsList) : empty('Nobody has joined yet.')),
      el('p', { class: 'small faint' }, 'Participant entitlements are fixed by the campaign rules. Admin cannot edit rewards or payments.')));
  };

  pages.communities = async () => {
    const d = await call('GET', '/admin/api/communities');
    mount(shell('Communities', `${d.communities.length} communities`, null, card(null, table([{ h: 'Community', f: c => el('b', {}, c.name) }, { h: 'Visibility', f: c => c.visibility }, { h: 'Owner', f: c => `@${c.owner}` }, { h: 'Members', f: c => c.members, num: true }, { h: 'Challenges', f: c => c.challenges, num: true }, { h: 'Created', f: c => when(c.created_at) }], d.communities, { none: 'No communities yet.' }))));
  };

  pages.money = async ({ args, query }) => {
    if (args[0] === 'payment') return paymentDetail(args[1], args[2]);
    const kind = query.kind || ''; const [m, p] = await Promise.all([call('GET', '/admin/api/v2/money'), call('GET', `/admin/api/v2/payments?kind=${encodeURIComponent(kind)}`)]);
    const r = m.reconciliation;
    mount(shell('Wallets & transactions', 'Every kind of money is kept apart. Balances cannot be edited here.', null,
      m.warnings.length ? el('div', { class: 'banner warn', role: 'alert' }, m.warnings.join(' ')) : el('div', { class: 'banner ok' }, el('b', {}, 'Books balance.'), 'Every wallet unit is backed by Fiber liquidity.'),
      el('h2', { class: 'small mut', style: 'margin:6px 0' }, 'USER MONEY'), el('div', { class: 'grid g4' }, stat(ckb(r.userAvailableShannons), 'Available in wallets'), stat(ckb(r.withdrawingShannons), 'Being withdrawn'), stat(ckb(r.liabilitiesShannons), 'Total wallet liabilities')),
      el('h2', { class: 'small mut', style: 'margin:18px 0 6px' }, 'CAMPAIGN MONEY'), el('div', { class: 'grid g4' }, stat(ckb(m.campaignMoney.escrowShannons), 'Held in campaign escrow'), stat(ckb(m.campaignMoney.reservedRewardsShannons), 'Reserved for rewards'), stat(ckb(m.flows.campaignFundingShannons), 'Campaign funding, all time'), stat(ckb(m.flows.rewardsPaidShannons), 'Rewards paid, all time')),
      el('h2', { class: 'small mut', style: 'margin:18px 0 6px' }, 'PLATFORM FUNDS (FIBER BACKING)'), el('div', { class: 'grid g4' }, stat(ckb(r.totalBackingShannons), 'Backing liquidity', 'across Walk\'s channels'), stat(ckb(r.outboundAvailableShannons), 'Operational liquidity', 'can be sent right now'), stat(r.covered === null ? null : r.covered ? 'Covered' : 'Short', 'Liabilities covered?'), stat(`${m.uncertain.rewards + m.uncertain.withdrawals + m.uncertain.faucet}`, 'Pending or uncertain payments')),
      el('h2', { class: 'small mut', style: 'margin:18px 0 6px' }, 'FLOWS'), el('div', { class: 'grid g4' }, stat(ckb(m.flows.depositsShannons), 'Deposits'), stat(ckb(m.flows.withdrawalsShannons), 'Withdrawals'), stat(ckb(m.flows.faucetShannons), 'Faucet funds distributed', 'separate from user money')),
      card('Transactions', el('div', { class: 'bar' }, el('select', { 'aria-label': 'Type', onchange: e => go(`#/money?kind=${encodeURIComponent(e.target.value)}`) }, [['', 'All types'], ['deposit', 'Deposits'], ['withdrawal', 'Withdrawals'], ['reward', 'Rewards'], ['campaign funding', 'Campaign funding'], ['faucet', 'Faucet']].map(([v, t]) => el('option', { value: v, selected: v === kind }, t)))),
        table([{ h: 'When', f: x => when(x.at) }, { h: 'Type', f: x => x.type }, { h: 'Person', f: x => `@${x.who}` }, { h: 'Amount', f: x => ckb(x.amountShannons), num: true }, { h: 'Status', f: x => chip(x.status, statusTone(x.status)) }], p.payments, { onRow: x => go(`#/money/payment/${encodeURIComponent(x.type)}/${x.id}`), none: 'No transactions yet.' }))));
  };
  const paymentDetail = async (type, id) => {
    const p = await call('GET', `/admin/api/v2/payments/${encodeURIComponent(type)}/${id}`);
    mount(shell(`${type[0].toUpperCase()}${type.slice(1)}`, id, el('a', { class: 'btn alt', href: '#/money' }, 'All transactions'),
      el('div', { class: 'grid g4' }, stat(chip(p.status, statusTone(p.status)), 'Status'), stat(ckb(p.amountShannons), 'Amount')),
      el('div', { class: 'grid g2', style: 'margin-top:12px' }, card('What happened', p.timeline.length ? el('ul', { class: 'tl' }, p.timeline.map(t => el('li', {}, el('b', {}, t.text), el('div', { class: 'small mut' }, when(t.at))))) : empty('No steps recorded.')),
        card('Fiber payment evidence', kv([['Evidence', p.evidence], ['Payment hash', p.paymentHash ? el('code', { class: 'small' }, p.paymentHash) : '—'], ['Faucet request', p.faucetRequest ? `${p.faucetRequest.status} · ${p.faucetRequest.via === 'app' ? 'opened from Walk' : 'pasted'}` : '—']]))),
      card('Ledger entries', table([{ h: 'When', f: e => when(e.at) }, { h: 'Entry', f: e => e.kind.replaceAll('_', ' ') }, { h: 'Account', f: e => e.account }, { h: 'Change', f: e => ckb(e.deltaShannons), num: true }], p.ledger, { none: 'No ledger entries: this record does not move wallet money.' }))));
  };

  pages.faucet = async () => {
    const [s, rq, pol] = await Promise.all([call('GET', '/admin/api/faucet'), call('GET', '/admin/api/faucet/requests'), call('GET', '/admin/api/v2/settings')]);
    const cfg = s; const open = s.enabled && !s.paused;
    const status = !s.enabled ? ['Off', 'bad'] : s.paused ? ['Paused', 'warn'] : ['Open', 'ok'];
    const toggle = () => change({ title: open ? 'Pause the faucet' : (s.enabled ? 'Resume the faucet' : 'Turn the faucet on'), hint: open ? 'New requests stop immediately. Payments already in flight finish normally.' : 'Eligible requests will be paid automatically, within your budget, limits and reserve.', reason: open ? 'Pausing the faucet' : 'Opening the faucet', confirm: open ? 'Pause' : 'Open the faucet', danger: open, send: b => (s.enabled ? call('POST', '/admin/api/faucet/pause', { paused: open, ...b }) : call('POST', '/admin/api/faucet/config', { enabled: true, paused: false, ...b })) });
    mount(shell('Faucet', 'Testnet CKB for people trying Walk. Requests from eligible accounts are paid automatically.', el('button', { class: `btn${open ? ' danger' : ''}`, onclick: toggle }, open ? 'Pause faucet' : (s.enabled ? 'Resume faucet' : 'Turn on faucet')),
      el('div', { class: `banner ${open && s.payerLiquidityShannons !== null ? 'ok' : 'warn'}` }, chip(status[0], status[1]), open ? (s.payerLiquidityShannons === null ? 'The sending node cannot be reached, so requests cannot be paid right now.' : BigInt(s.usableLiquidityShannons) <= 0n ? 'Liquidity is at the protected reserve, so requests cannot be paid.' : 'Eligible requests are paid automatically.') : 'No requests are being paid.'),
      el('div', { class: 'grid g4' }, stat(ckb(s.remainingBudgetShannons), 'Distribution budget left', `of ${ckb(cfg.globalBudgetShannons ?? s.globalBudgetShannons)}`), stat(ckb(s.spentShannons), 'Distributed so far'), stat(ckb(s.pendingShannons), 'Pending requests', 'in flight, counted against budget'), stat(num(s.recipients), 'People helped'),
        stat(s.payerLiquidityShannons === null ? 'Unavailable' : ckb(s.payerLiquidityShannons), 'Sending liquidity'), stat(ckb(cfg.minReserveShannons ?? s.minReserveShannons), 'Protected reserve', 'never spent'), stat(s.usableLiquidityShannons === null ? 'Unavailable' : ckb(s.usableLiquidityShannons), 'Usable now', 'liquidity minus reserve')),
      configCard(s, cfg, pol), card('Who can use it', el('p', {}, `Default eligibility: ${pol.settings.walletAccess === 'everyone' ? 'every registered account' : 'accounts approved for the wallet'}. Individual people can be given a custom allowance or restricted from their page.`), el('p', { class: 'small mut' }, `Ownership check: ${pol.settings.faucetRequireTicket ? 'required — only requests opened from the Walk app are paid' : 'optional — requests opened from the Walk app are marked as verified'}.`), el('a', { class: 'btn alt sm', href: '#/settings' }, 'Change default policies')),
      card('Recent requests', table([{ h: 'When', f: r => when(r.createdAt) }, { h: 'Person', f: r => `@${r.who}` }, { h: 'Amount', f: r => ckb(r.amountShannons), num: true }, { h: 'Status', f: r => chip(r.status, statusTone(r.status)) }, { h: 'Opened from', f: r => (r.via === 'app' ? 'Walk app' : 'Pasted') }, { h: 'Tries', f: r => r.attempts, num: true }], rq.requests, { onRow: r => go(`#/money/payment/faucet/${r.id}`), none: 'No requests yet.' }), s.requests?.uncertain ? el('p', {}, el('button', { class: 'btn alt sm', onclick: async () => { try { await call('POST', '/admin/api/faucet/reconcile'); toast('Checked.'); render(); } catch (e) { toast(e.message, true); } } }, 'Check uncertain payments')) : null)));
  };
  const configCard = (s, cfg, pol) => {
    const get = (a, b) => cfg[a] ?? s[b]; const isSuper = me.roles.includes('super_admin');
    const fields = [
      ['globalBudgetShannons', 'Total distribution budget', 'The most the faucet will ever hand out in total.', inCkb(String(get('globalBudgetShannons', 'globalBudgetShannons') ?? 0)), 'ckb'],
      ['perRequestMaxShannons', 'Largest single request', 'Requests above this are refused with a clear message.', inCkb(String(get('perRequestMaxShannons', 'perRequestMaxShannons') ?? 0)), 'ckb'],
      ['perUserDailyMaxShannons', 'Daily allowance per person', 'Per rolling 24 hours. 0 means no daily limit.', inCkb(String(get('perUserDailyMaxShannons', 'perUserDailyMaxShannons') ?? 0)), 'ckb'],
      ['perUserTotalMaxShannons', 'Lifetime allowance per person', 'Leave at 0 for no permanent limit.', inCkb(String(get('perUserTotalMaxShannons', 'perUserTotalMaxShannons') ?? 0)), 'ckb'],
      ['minReserveShannons', 'Protected reserve', 'Sending liquidity the faucet must never go below.', inCkb(String(get('minReserveShannons', 'minReserveShannons') ?? 0)), 'ckb'],
      ['cooldownSeconds', 'Wait between requests', 'Seconds a person waits before the next request. 0 for none.', String(cfg.cooldownSeconds ?? s.cooldownSeconds ?? 0), 'sec'],
    ];
    const rows = fields.map(([key, label, help, value, unit]) => {
      const input = el('input', { type: 'text', inputmode: 'decimal', value, 'aria-label': label, style: 'max-width:150px' }); const effect = el('div', { class: 'small mut', style: 'margin-top:4px' });
      let timer; const patch = () => ({ [key]: unit === 'ckb' ? toShannons(input.value) : String(Math.max(0, Math.floor(Number(input.value) || 0))) });
      const preview = async () => { try { const r = await call('POST', '/admin/api/faucet/preview', patch()); effect.replaceChildren(`With this setting the faucet could send ${r.effectiveSpendableShannons === null ? 'an unknown amount (the sending node cannot be read)' : `up to ${ckb(r.effectiveSpendableShannons)}`} more${r.requestsAtMax ? ` (about ${r.requestsAtMax} requests of the maximum size)` : ''}.${r.warnings.length ? ' ' : ''}`, ...r.warnings.map(w => el('b', { style: 'color:var(--warn)' }, `${w} `))); } catch (e) { effect.textContent = e.message; } };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(preview, 350); });
      const save = el('button', { class: 'btn sm', disabled: !isSuper, title: isSuper ? '' : 'Only the owner can change limits', onclick: () => { let body; try { body = patch(); } catch (e) { toast(e.message, true); return; } change({ title: `Save “${label}”`, hint: `New value: ${input.value}${unit === 'ckb' ? ' CKB' : ' seconds'}. Only this setting changes.`, reason: `Updating ${label.toLowerCase()}`, send: b => call('POST', '/admin/api/faucet/config', { ...body, ...b }) }); } }, 'Save');
      return el('div', { class: 'perm' }, el('div', { class: 't' }, label), el('div', { style: 'display:flex;gap:8px;align-items:center' }, input, el('span', { class: 'small mut' }, unit === 'ckb' ? 'CKB' : 'sec'), save), el('div', { class: 'd' }, help, effect));
    });
    const prepare = el('button', { class: 'btn alt sm', onclick: async () => { const vals = { globalBudgetShannons: toShannons('200'), perRequestMaxShannons: toShannons('50'), perUserDailyMaxShannons: toShannons('50'), perUserTotalMaxShannons: '0', minReserveShannons: toShannons('100') }; try { const r = await call('POST', '/admin/api/faucet/preview', vals); await ask({ title: 'Recommended testnet settings (not saved)', hint: `Budget 200 CKB · up to 50 CKB per request · 50 CKB per day · no lifetime limit · 100 CKB reserve.\nUsable liquidity after the reserve would be ${ckb(r.usableLiquidityShannons)} of ${ckb(r.liquidityShannons)}.${r.warnings.length ? '\n' + r.warnings.join(' ') : ''}\nSet each value above and save it, or change them first.`, fields: [], confirm: 'OK' }); } catch (e) { toast(e.message, true); } } }, 'Preview recommended settings');
    return card('Limits', el('div', { class: 'bar' }, prepare, el('span', { class: 'small mut' }, 'Each setting saves on its own. Saving asks for your password once, then stays open for 10 minutes.')), rows);
  };

  pages.reviews = async ({ query }) => {
    const status = query.status || 'pending'; const d = await call('GET', `/admin/api/v2/reviews?status=${status}`);
    mount(shell('Evidence reviews', 'Activity evidence submitted for sponsored campaigns.', el('div', { class: 'chips' }, ['pending', 'approved', 'rejected', ''].map(s => el('button', { 'aria-pressed': String(s === status), onclick: () => go(`#/reviews?status=${s}`) }, s || 'All'))),
      card(null, table([{ h: 'Campaign', f: r => r.campaign }, { h: 'Participant', f: r => `@${r.participant}` }, { h: 'Steps', f: r => num(r.steps), num: true }, { h: 'Status', f: r => chip(r.status, statusTone(r.status)) }, { h: 'Waiting', f: r => (r.status === 'pending' ? (r.ageHours >= 24 ? chip(`${r.ageHours} h`, 'warn') : `${r.ageHours} h`) : '—') }, { h: 'Reviewer', f: r => (r.reviewer ? `@${r.reviewer}` : '—') }], d.reviews, { none: 'Nothing here.' }), el('p', { class: 'small faint' }, 'Reviewing is done by the campaign sponsor or an approved reviewer in the Walk app. ', d.note))));
  };

  pages.analytics = async ({ query }) => {
    const range = query.range || '30d'; const cohort = query.cohort || ''; const a = await call('GET', `/admin/api/v2/analytics?${new URLSearchParams({ range, cohort })}`);
    mount(shell('Analytics', `Showing ${a.label}.`, filterBar(range, cohort, 'analytics'), coverageNote(a.coverage),
      el('div', { class: 'grid g4' }, stat(num(a.acquisition.downloadRequests), 'Download requests', 'link visits, not installs'), stat(num(a.acquisition.registrations), 'Registrations', a.label), stat(num(a.engagement.dau), 'Active, last 24 hours'), stat(num(a.engagement.wau), 'Active, last 7 days', a.coverage.wauComplete ? null : 'partial coverage'), stat(num(a.engagement.mau), 'Active, last 30 days', a.coverage.mauComplete ? null : 'partial coverage'), stat(num(a.engagement.returning), 'Returning people')),
      a.activeSeries ? card(`People active ${a.label}`, bars(a.activeSeries, 'People active')) : null,
      el('div', { class: 'grid g2', style: 'margin-top:12px' }, a.funnels.map(f => card(f.name, funnel(f)))),
      card('Download requests by source', table([{ h: 'Source', f: r => r.source }, { h: 'Requests', f: r => num(r.requests), num: true }], a.acquisition.bySource || [], { none: 'No download requests in this period.' })),
      el('div', { class: 'grid g2' }, card('Most used screens', a.features.length ? table([{ h: 'Screen', f: r => r.screen || '—' }, { h: 'Views', f: r => num(r.views), num: true }, { h: 'People', f: r => num(r.people), num: true }], a.features) : empty('Not measured yet.')),
        card('Community, money and reliability', kv([['Communities created', a.community.communitiesCreated], ['Memberships', a.community.memberships], ['Friendships', a.community.friendships], ['People who received testnet CKB', a.money.receivedTestnet], ['Campaigns funded', a.money.fundedCampaigns], ['Reward claims', a.money.rewardClaims], ['App errors reported', a.reliability.apiErrors ?? 'Not measured'], ['Bug reports', a.reliability.bugReports]]))),
      el('div', { class: 'grid g2', style: 'margin-top:12px' },
        card('Service health, last 24 hours', a.availability ? kv([['Public URL reachable', a.availability.publicUpPercent === null ? 'No samples' : a.availability.publicUpPercent + '% of samples'], ['Last sample', a.availability.lastSample ?? 'none'], ['Downtime by cause (min)', Object.entries(a.availability.minutesByCause).map(([c, m]) => c + ' ' + m).join(', ') || 'none recorded'], ['Recent episodes', a.availability.episodes.slice(0, 5).map(e => e.cause + ' ' + (e.startedAt || '').slice(11, 16) + '–' + (e.endedAt ? e.endedAt.slice(11, 16) : 'ongoing')).join('; ') || 'none']]) : el('p', { class: 'small' }, 'The availability monitor has not reported yet.')),
        card('Payments: reconciliation', kv([...Object.entries(a.payments.summary).map(([k, v]) => [k.replace(/_/g, ' '), 'reconciled ' + v.reconciled + ', pending ' + v.pending + ', uncertain ' + v.uncertain + ', failed ' + v.failed + (v.closed ? ', closed ' + v.closed : '')]), ['Needing attention', a.payments.needsAttention.length ? a.payments.needsAttention.map(x => x.kind + ' ' + x.state).join('; ') : 'nothing'], ['Ledger balanced', a.payments.ledgerBalanced ? 'yes' : 'NO']])),
        card('Onboarding funnel (people or installs, 1.4.10 and later)', kv(Object.entries(a.onboarding).map(([k, v]) => [k.replace(/_/g, ' '), v]))),
        card('Why syncs were refused (reason codes)', a.syncReasons.length ? table([{ h: 'Outcome', f: r => r.outcome }, { h: 'Reason', f: r => r.reason }, { h: 'Count', f: r => num(r.n), num: true }, { h: 'People', f: r => num(r.people), num: true }], a.syncReasons) : el('p', { class: 'small' }, 'No sync attempts recorded since diagnostics began.')),
        card('Downloads and versions', kv([['Download requests (link visits, not installs)', a.downloadRequests.total + ' total, ' + a.downloadRequests.last7d + ' in 7 days'], ['Drive link clicks (not downloads)', a.mirrorClicks.total + ' total, ' + a.mirrorClicks.last7d + ' in 7 days'], ...a.versions.map(v => ['App ' + v.version + (v.build ? ' (' + v.build + ')' : ''), v.installs + ' installs/accounts']), ]))),
      card('How to read these numbers', el('ul', { class: 'small' }, Object.entries(a.definitions).map(([k, v]) => el('li', {}, el('b', {}, k + ': '), v))))));
  };

  pages.adoption = async () => {
    const a = await call('GET', '/admin/api/v2/adoption');
    const ck = s => `${(Number(BigInt(s || '0')) / 1e8).toLocaleString('en-US', { maximumFractionDigits: 4 })} CKB`;
    const ext = k => `${a.fiber[k].external.count} · ${ck(a.fiber[k].external.shannons)} · ${a.fiber[k].external.people} people`;
    const split = k => `founder ${a.fiber[k].founder.count}, assisted ${a.fiber[k].assisted.count}, synthetic ${a.fiber[k].synthetic.count}`;
    const row = (label, k) => [label, `${ext(k)}  (excluded: ${split(k)})`];
    mount(shell('Adoption', 'External people only. Founder and synthetic accounts are never counted here.', null,
      el('div', { class: 'grid g4' }, stat(num(a.groups.external), 'External accounts', `${a.groups.founder} founder, ${a.groups.synthetic} synthetic (excluded)`), stat(`${num(a.activeDays.fourPlusDays)} / ${a.goal.people}`, 'People active on 4+ days', 'goal: 15 people'), stat(num(a.conversion.recordedActivity), 'Recorded activity', `of ${a.conversion.registered} registered`), stat(num(a.conversion.returned), 'Came back on a second day')),
      el('div', { class: 'grid g2', style: 'margin-top:12px' },
        card('Distinct days active', kv([['Never opened since tracking began', a.activeDays.neverOpenedSinceTracking], ['1 day', a.activeDays.oneDay], ['2 days', a.activeDays.twoDays], ['3 days', a.activeDays.threeDays], ['4 or more days', a.activeDays.fourPlusDays]])),
        card('Registration to activation', kv([['Registered (external)', a.conversion.registered], ['Connected Health Connect (event)', a.conversion.connectedHealthConnect], ['Recorded activity', a.conversion.recordedActivity], ['Returned on another day', a.conversion.returned], ['Campaign sponsors (external)', a.sponsors.external]]))),
      card('External people active per day, last 14 days', table([{ h: 'Day', f: r => r.day }, { h: 'People', f: r => num(r.externalPeople), num: true }], a.dailyActive)),
      card('Genuine Fiber payments by external people', kv([['Payments', a.genuineExternalFiber.payments], ['Volume', ck(a.genuineExternalFiber.volumeShannons)], ['People paying or receiving', a.genuineExternalFiber.people], ['Unique receiving nodes', 'Not measurable yet']])),
      card('Fiber payments by type (external people; others excluded)', kv([row('Deposits (not faucet)', 'deposits'), row('Withdrawals', 'withdrawals'), row('Direct reward payouts', 'directRewardPayouts'), row('Campaign funding by invoice', 'campaignFundingThroughFiber'), ['Failed withdrawals / payouts (external)', `${a.fiber.failed.withdrawals.external.count} / ${a.fiber.failed.directRewardPayouts.external.count}`]])),
      card('Faucet (Walk paying people; never counted as adoption)', kv([['Payments settled (external)', ext('faucetPayments')], ['Payments settled (founder / synthetic)', split('faucetPayments')], ['Failed', Object.values(a.fiber.failed.faucetPayments).reduce((t, v) => t + v.count, 0)]])),
      card('How to read these numbers', el('ul', { class: 'small' }, Object.entries(a.definitions).map(([k, v]) => el('li', {}, el('b', {}, k + ': '), v))))));
  };

  pages.feedback = async ({ query }) => {
    const d = await call('GET', '/admin/api/feedback');
    const STATES = [['open', 'New'], ['investigating', 'Under investigation'], ['planned', 'Planned improvement'], ['resolved', 'Resolved']]; const label = Object.fromEntries(STATES);
    const filter = query.state || '';
    const counts = Object.fromEntries(STATES.map(([k]) => [k, d.items.filter(i => i.state === k).length]));
    const shown = d.items.filter(i => !filter || i.state === filter);
    const tone = st => ({ open: 'warn', investigating: 'info', planned: 'info', resolved: 'ok' })[st] || 'mute';
    const bar = el('div', { class: 'filters' }, [['', 'All (' + d.items.length + ')'], ...STATES.map(([k, v]) => [k, v + ' (' + counts[k] + ')'])].map(([k, v]) => el('a', { class: 'btn ' + (filter === k ? '' : 'alt') + ' sm', href: '#/feedback' + (k ? '?state=' + k : '') }, v)));
    mount(shell('Feedback', counts.open + ' new', bar, card(null, shown.length ? el('div', {}, shown.map(i => el('div', { class: 'perm' }, el('div', {}, el('div', { class: 't' }, chip(i.category || 'other', 'info'), ' ', chip(label[i.state] || i.state, tone(i.state))), el('div', { style: 'margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere' }, i.message), el('div', { class: 'small faint' }, '@' + i.handle + ' · ' + when(i.created_at) + ' · v' + (i.app_version || '?') + ' · ' + (i.screen || 'unknown screen') + (i.note ? ' · Note: ' + i.note : ''))),
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, STATES.filter(([k]) => k !== i.state).map(([k, v]) => el('button', { class: 'btn alt sm', onclick: () => change({ title: 'Mark as ' + v.toLowerCase(), fields: [{ name: 'note', label: 'Note (optional)', value: i.note || '' }], reason: 'Triage', send: bd => call('POST', '/admin/api/feedback/' + i.id, { state: k, kind: i.kind, note: bd.note }) }) }, v))))) ) : empty('No feedback in this view.'))));
  };

  pages.activity = async () => {
    const d = await call('GET', '/admin/api/audit?limit=200');
    mount(shell('Administrative activity', 'A permanent record of every administrative change. It cannot be edited or deleted.', null, card(null, table([{ h: 'When', f: e => when(e.created_at) }, { h: 'Who', f: e => (e.actor ? `@${e.actor}` : 'Host') }, { h: 'What', f: e => el('span', {}, e.action.replaceAll('_', ' '), e.outcome === 'denied' ? [' ', chip('denied', 'bad')] : null) }, { h: 'Reason', f: e => e.reason || '—' }, { h: 'Change', f: e => (e.after ? el('code', { class: 'small' }, JSON.stringify(e.after).slice(0, 110)) : '—') }], d.entries, { none: 'Nothing recorded yet.' }))));
  };

  pages.settings = async () => {
    const d = await call('GET', '/admin/api/v2/settings'); const s = d.settings; const isOwner = me.roles.includes('super_admin');
    const opt = (key, label, help, options) => el('div', { class: 'perm' }, el('div', { class: 't' }, label), el('select', { 'aria-label': label, disabled: !isOwner && key !== 'x', style: 'min-width:240px', onchange: e => change({ title: `Change “${label}”`, hint: 'Applies to accounts from now on. Individual permissions and restrictions always take priority.', reason: `Changing ${label.toLowerCase()}`, send: b => call('POST', '/admin/api/v2/settings', { patch: { [key]: e.target.value }, ...b }) }).then(render) }, options.map(([v, t]) => el('option', { value: v, selected: v === s[key] }, t))), el('div', { class: 'd' }, help));
    mount(shell('Settings', 'Default policies for new accounts, and who administers Walk.', null,
      card('Default access for new accounts', opt('walletAccess', 'Wallet access', 'Whether people can use Walk Wallet and receive testnet CKB without being approved one by one.', [['approved', 'Only people I approve'], ['everyone', 'Everyone who registers']]),
        opt('campaignAccess', 'Creating sponsored campaigns', 'Who may sponsor a campaign. Sponsors always fund their campaigns for real; no individual allowance is needed.', [['approved', 'Only people I approve'], ['wallet_users', 'Anyone with wallet access'], ['funded_wallets', 'Anyone who has funded their wallet']]),
        opt('rewardParticipation', 'Taking part in rewarded challenges', 'Who can earn rewards from sponsored campaigns.', [['approved', 'Only people I approve'], ['wallet_users', 'Anyone with wallet access']]),
        el('div', { class: 'perm' }, el('div', { class: 't' }, 'Require ownership proof for the faucet'), el('button', { class: 'sw', role: 'switch', 'aria-checked': String(s.faucetRequireTicket), 'aria-label': 'Require ownership proof', onclick: () => change({ title: 'Faucet ownership proof', hint: s.faucetRequireTicket ? 'Pasted invoices will be accepted again.' : 'Only requests opened from inside the Walk app will be paid. This stops anyone who has seen someone else’s invoice from using up their allowance.', reason: 'Changing ownership proof', send: b => call('POST', '/admin/api/v2/settings', { patch: { faucetRequireTicket: !s.faucetRequireTicket }, ...b }) }) }), el('div', { class: 'd' }, 'Stops other people from using up an allowance if they obtain someone’s invoice.')),
        el('p', { class: 'small faint' }, 'Nothing changes for existing accounts and permissions. Widening access needs the owner.')),
      card('Administrators', table([{ h: 'Person', f: a => `@${a.handle}` }, { h: 'Role', f: a => (a.role === 'super_admin' ? 'Owner' : 'Administrator') }], d.admins, { onRow: a => go(`#/users/${a.id}`) })),
      card('Your session', kv([['Signed in as', `@${me.handle}`], ['Recent sign-in confirmation', d.session.stepUpUntil && new Date(d.session.stepUpUntil) > new Date() ? `open until ${when(d.session.stepUpUntil)}` : 'not open — sensitive changes ask for your password once'], ['Idle timeout', '30 minutes'], ['Access', 'Private: this dashboard is available only on the computer running Walk, and over your private network if you set it up.']]))));
  };

  pages.advanced = async () => {
    const a = await call('GET', '/admin/api/v2/advanced');
    const nodes = (name, list) => card(name, list === null ? el('div', { class: 'banner bad' }, 'Not reachable.') : table([{ h: 'Channel', f: (c, i) => `#${list.indexOf(c) + 1}` }, { h: 'State', f: c => chip(c.state, c.state === 'ChannelReady' ? 'ok' : 'warn') }, { h: 'Their side', f: c => ckb(c.remoteShannons), num: true }, { h: 'Our side', f: c => ckb(c.localShannons), num: true }], list, { none: 'No channels.' }));
    mount(shell('Advanced', 'Technical diagnostics. You rarely need this page.', null,
      el('div', { class: 'grid g2' }, nodes('Walk node (backs the wallet)', a.nodes.walk), nodes('Faucet node (sends testnet CKB)', a.nodes.faucet)),
      el('div', { class: 'grid g2' }, card('Database', kv([['Integrity check', a.database.integrity === 'ok' ? chip('OK', 'ok') : chip(a.database.integrity, 'bad')], ['Size', a.database.bytes ? `${(a.database.bytes / 1048576).toFixed(1)} MB` : '—'], ['Latest restart snapshot', a.database.latestSnapshot ? `${a.database.latestSnapshot.file} (${ago(a.database.latestSnapshot.at)})` : 'None found']])),
        card('Service', kv([['API uptime', `${a.process.uptimeMinutes} minutes`], ['Runtime', a.process.node]]))),
      card('Availability, last 24 hours', table([{ h: 'Check', f: c => c.name.replaceAll('_', ' ') }, { h: 'Now', f: c => chip(c.ok ? 'OK' : 'Down', c.ok ? 'ok' : 'bad') }, { h: 'Uptime', f: c => `${c.uptimePercent}%`, num: true }, { h: 'Samples', f: c => c.samples, num: true }, { h: 'Detail', f: c => c.detail || '—' }], a.availability.checks, { none: 'No samples yet.' }), el('p', { class: 'small faint' }, a.availability.note, ' ', a.note))));
  };

  // ---------------------------------------------------------------- routing
  const parseHash = () => { const raw = location.hash.replace(/^#\/?/, ''); const [path, qs = ''] = raw.split('?'); const parts = path.split('/').filter(Boolean).map(decodeURIComponent); return { page: parts[0] || 'overview', args: parts.slice(1), query: Object.fromEntries(new URLSearchParams(qs)) }; };
  async function render() {
    if (!token) return loginView();
    if (!me) { try { me = (await call('GET', '/admin/api/me')).user; } catch (e) { if (token) toast(e.message, true); return; } }
    const r = parseHash(); const page = pages[r.page] || pages.overview; const mine = ++seq; document.body.dataset.ready = '0';
    try { await page(r); } catch (e) { if (mine !== seq) return; mount(shell(e.stale ? 'Please reload' : 'Something went wrong', null, null, el('div', { class: `banner ${e.stale ? 'warn' : 'bad'}`, role: 'alert' }, e.message), el('button', { class: 'btn alt', onclick: e.stale ? () => location.reload() : render }, e.stale ? 'Reload now' : 'Try again'))); }
    if (mine === seq) document.body.dataset.ready = '1';
  }
  async function boot() { me = null; await render(); }
  window.addEventListener('hashchange', render);
  render();
})();
