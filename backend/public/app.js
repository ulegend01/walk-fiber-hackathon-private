const TOKEN_KEY = 'walk.preview.session';
const state = { user: null, challenges: [], communities: [], discovery: false };
const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const token = () => sessionStorage.getItem(TOKEN_KEY);

async function api(path, options = {}) {
  const headers = { 'content-type': 'application/json', ...(token() ? { authorization: `Bearer ${token()}` } : {}), ...options.headers };
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token()) {
      sessionStorage.removeItem(TOKEN_KEY);
      showWorkspace(false);
    }
    throw new Error(payload.error || `Walk returned ${response.status}.`);
  }
  return payload;
}

function setMessage(element, message, success = false) {
  element.textContent = message || '';
  element.classList.toggle('ok', Boolean(success));
}
function showWorkspace(visible) {
  $('#auth-panel').hidden = visible;
  $('#workspace').hidden = !visible;
}
function setBusy(button, busy, label) {
  if (!button) return;
  button.disabled = busy;
  if (label) button.textContent = busy ? 'Please wait…' : label;
}
function date(value) {
  if (!value) return 'Dates to be confirmed';
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function ckb(shannons) {
  const value = Number(shannons ?? 0) / 100_000_000;
  return Number.isFinite(value) ? `${value.toLocaleString(undefined, { maximumFractionDigits: 4 })} CKB` : 'CKB testnet';
}

let registerMode = false;
$('#auth-toggle').addEventListener('click', () => {
  registerMode = !registerMode;
  $('#auth-title').textContent = registerMode ? 'Start your Walk account.' : 'Come on in.';
  $('#auth-copy').textContent = registerMode ? 'A name, handle, email and password are all you need. Your daily steps still stay on your phone.' : 'Sign in to see live funded challenges and community activity. You can look around without linking a wallet.';
  $('#register-fields').hidden = !registerMode;
  $('#display-name').required = registerMode;
  $('#handle').required = registerMode;
  $('#auth-submit').textContent = registerMode ? 'Create account' : 'Sign in';
  $('#auth-toggle').textContent = registerMode ? 'I already have an account' : 'Create an account';
  $('#password').setAttribute('autocomplete', registerMode ? 'new-password' : 'current-password');
  // Length is enforced when creating a password; signing in must never block an existing password.
  if (registerMode) $('#password').setAttribute('minlength', '10'); else $('#password').removeAttribute('minlength');
  setMessage($('#auth-message'), '');
});

$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#auth-submit');
  setBusy(button, true, registerMode ? 'Create account' : 'Sign in');
  setMessage($('#auth-message'), '');
  const fields = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const endpoint = registerMode ? '/v1/auth/register' : '/v1/auth/login';
    const result = await api(endpoint, { method: 'POST', body: JSON.stringify(fields) });
    sessionStorage.setItem(TOKEN_KEY, result.token);
    state.user = result.user;
    await openAccount();
  } catch (error) {
    setMessage($('#auth-message'), error.message);
  } finally { setBusy(button, false, registerMode ? 'Create account' : 'Sign in'); }
});

$('#change-password-toggle').addEventListener('click', () => { const form = $('#password-form'); form.hidden = !form.hidden; setMessage($('#password-message'), ''); });
$('#password-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = Object.fromEntries(new FormData(form));
  try {
    const result = await api('/v1/account/password', { method: 'POST', body: JSON.stringify(fields) });
    sessionStorage.setItem(TOKEN_KEY, result.token);
    form.reset();
    setMessage($('#password-message'), 'Password changed. Every other device and browser was signed out.', true);
  } catch (error) { setMessage($('#password-message'), error.message); }
});

$('#sign-out').addEventListener('click', () => {
  sessionStorage.removeItem(TOKEN_KEY);
  state.user = null;
  showWorkspace(false);
  setMessage($('#auth-message'), 'You are signed out.', true);
});

async function openAccount() {
  const result = await api('/v1/me');
  state.user = result.user;
  $('#welcome-title').textContent = `Hi, ${state.user.displayName.split(/\s+/)[0]}.`;
  $('#user-tag').textContent = `@${state.user.handle}`;
  showWorkspace(true);
  await Promise.all([loadChallenges(), loadCommunities(), loadRewards()]);
}

async function loadChallenges() {
  const list = $('#challenge-list');
  list.innerHTML = '<div class="empty">Finding funded challenges…</div>';
  try {
    const result = await api('/v1/challenges');
    state.challenges = result.challenges || [];
    const active = state.challenges.filter(item => item.phase === 'active');
    const upcoming = state.challenges.filter(item => item.phase === 'upcoming');
    const completed = state.challenges.filter(item => item.phase === 'completed');
    const rows = [...active, ...upcoming, ...completed];
    list.innerHTML = rows.length ? rows.map(challengeCard).join('') : '<div class="empty">No funded challenges are open for this account yet. Free challenges are in the Android app.</div>';
    renderSponsorTools();
  } catch (error) { list.innerHTML = `<div class="empty">${escapeHtml(error.message)} <button class="small-button" data-refresh="challenges">Try again</button></div>`; }
}

function poolExhausted(item) {
  try {
    if (item.funding_status !== 'confirmed' || item.budget_shannons == null) return false;
    return BigInt(item.budget_shannons) - BigInt(item.reserved_shannons ?? 0) - BigInt(item.paid_shannons ?? 0) < BigInt(item.reward_per_user);
  } catch { return false; }
}

function challengeCard(item) {
  const canJoin = item.phase === 'active' && !item.joined && !item.can_manage_funding;
  const exhausted = poolExhausted(item);
  const funding = exhausted ? 'Reward pool fully claimed' : item.funding_status === 'confirmed' ? 'Funded' : item.can_manage_funding ? 'Funding pending' : 'Not open';
  const reward = exhausted ? `All ${ckb(item.budget_shannons)} of testnet rewards have been claimed. You can still walk this challenge for fun, but no further rewards are available.` : item.funding_status === 'confirmed' ? `${ckb(item.reward_per_user)} per eligible finisher` : 'Sponsor funding is not confirmed';
  const statusTone = item.phase === 'upcoming' || item.funding_status !== 'confirmed' ? 'gold' : '';
  return `<article class="item" data-challenge-id="${escapeHtml(item.id)}"><div class="item-top"><div><h4>${escapeHtml(item.title)}</h4><div class="meta">${escapeHtml(item.participant_count ?? 0)} participants · ${escapeHtml(date(item.starts_on))} – ${escapeHtml(date(item.ends_on))}</div></div><span class="pill ${statusTone}">${escapeHtml(funding)}</span></div><p class="copy">${escapeHtml(item.description)}</p><div class="meta">${escapeHtml(Number(item.target_steps).toLocaleString())} recorded steps · ${escapeHtml(reward)}</div>${item.joined ? `<p class="copy">Your approved progress: ${escapeHtml(Number(item.verified_steps ?? 0).toLocaleString())} steps${item.activity_review_status ? ` · ${escapeHtml(item.activity_review_status.replace('-', ' '))}` : ''}.</p>` : ''}<div class="item-actions">${canJoin ? `<button class="small-button primary" data-action="join-challenge" data-id="${escapeHtml(item.id)}">Join challenge</button>` : ''}${item.can_manage_funding && item.funding_status !== 'confirmed' ? `<button class="small-button" data-action="verify-funding" data-id="${escapeHtml(item.id)}">Check funding</button>` : ''}<button class="small-button" data-action="challenge-details" data-id="${escapeHtml(item.id)}">Details & people</button></div><div class="detail" id="challenge-detail-${escapeHtml(item.id)}" hidden></div></article>`;
}

async function showChallengeDetails(challengeId) {
  const slot = $(`#challenge-detail-${CSS.escape(challengeId)}`);
  if (!slot) return;
  if (!slot.hidden) { slot.hidden = true; return; }
  slot.hidden = false;
  slot.textContent = 'Loading the live challenge details…';
  try {
    const detail = await api(`/v1/challenges/${encodeURIComponent(challengeId)}`);
    const challenge = detail.challenge;
    const [participants, eligibility] = await Promise.all([
      challenge.joined || challenge.can_manage_funding
        ? api(`/v1/challenges/${encodeURIComponent(challengeId)}/participants`)
        : Promise.resolve({ participants: [] }),
      challenge.joined ? api(`/v1/challenges/${encodeURIComponent(challengeId)}/eligibility`) : Promise.resolve(null),
    ]);
    const claim = eligibility?.eligible
      ? `<form data-claim-challenge="${escapeHtml(challengeId)}" class="inline-form"><div class="field"><label>CKB testnet receive invoice</label><input name="payoutInvoice" type="text" autocomplete="off" spellcheck="false" required></div><div class="form-actions"><button class="small-button primary" type="submit">Claim testnet reward</button></div><p class="message" data-claim-message role="status"></p></form>`
      : challenge.joined && eligibility?.claimStatus
        ? `<p class="footnote">Reward claim state: ${escapeHtml(eligibility.claimStatus)}. See Reward history for the receipt.</p>`
        : challenge.joined && eligibility?.reason
          ? `<p class="footnote">${escapeHtml(eligibility.reason)}</p>`
          : '';
    slot.innerHTML = `<p class="copy">${escapeHtml(challenge.description)}</p><p class="meta">${escapeHtml(Number(challenge.target_steps).toLocaleString())} steps between ${escapeHtml(date(challenge.starts_on))} and ${escapeHtml(date(challenge.ends_on))} · ${escapeHtml(ckb(challenge.budget_shannons))} pool · ${escapeHtml(ckb(challenge.paid_shannons))} paid</p>${challenge.can_manage_funding && challenge.funding_invoice ? `<p class="meta">Sponsor invoice · <code>${escapeHtml(challenge.funding_invoice)}</code></p><button class="small-button" data-action="copy-invoice" data-value="${escapeHtml(challenge.funding_invoice)}">Copy sponsor invoice</button>` : ''}${participants.participants.length ? `<h4 style="margin:14px 0 3px">People walking</h4>${participants.participants.map((person,index)=>`<div class="member-row"><span class="rank">${index+1}</span><div class="member-copy"><b>${escapeHtml(person.display_name)}</b><small>@${escapeHtml(person.handle)} · ${escapeHtml(Number(person.verified_steps ?? 0).toLocaleString())} approved steps</small></div></div>`).join('')}` : '<p class="copy">You will see participants here after you join.</p>'}<p class="footnote">Step activity is collected in the Android app from Health Connect. Manual entry is not eligible for rewards.</p>`;
    slot.insertAdjacentHTML('beforeend', claim);
    slot.querySelector('[data-claim-challenge]')?.addEventListener('submit', submitRewardClaim);
  } catch (error) { slot.textContent = error.message; }
}

function renderSponsorTools() {
  const host = $('#sponsor-tools');
  if (state.user?.role !== 'sponsor') { host.hidden = true; return; }
  host.hidden = false;
  if (state.challenges.some(item => item.can_manage_funding && item.funding_status === 'confirmed')) {
    host.innerHTML = '<div class="empty">Your funded testnet challenge is live. This sponsor grant is already allocated to its reward pool.</div>';
    return;
  }
  host.innerHTML = `<div class="inline-form"><h4 style="margin:0 0 10px">Sponsor a testnet challenge</h4><form id="sponsor-form"><div class="form-grid"><div class="field full"><label>Challenge name</label><input name="title" minlength="3" maxlength="80" required></div><div class="field full"><label>Short description</label><textarea name="description" maxlength="500" rows="2"></textarea></div><div class="field"><label>Step target</label><input name="targetSteps" type="number" min="1" max="10000000" value="10000" required></div><div class="field"><label>Reward per person (CKB testnet)</label><input name="rewardCkb" type="number" step="0.00000001" min="0.00000001" value="0.1" required></div><div class="field"><label>Pool budget (CKB testnet)</label><input name="budgetCkb" type="number" step="0.00000001" min="0.00000001" value="0.1" required></div><div class="field"><label>Start date</label><input name="startsOn" type="date" required></div><div class="field"><label>End date</label><input name="endsOn" type="date" required></div></div><div class="form-actions"><button class="small-button primary" type="submit">Create challenge & invoice</button></div><p class="message" id="sponsor-message" role="status"></p></form></div>`;
  $('#sponsor-form').addEventListener('submit', createSponsoredChallenge);
}

async function createSponsoredChallenge(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const toShannons = value => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1) throw new Error('The testnet sponsor cap is 1 CKB.');
    return BigInt(Math.round(amount * 100_000_000)).toString();
  };
  try {
    const result = await api('/v1/sponsor/challenges', { method: 'POST', body: JSON.stringify({ title: data.title, description: data.description, targetSteps: Number(data.targetSteps), startsOn: data.startsOn, endsOn: data.endsOn, rewardPerUser: toShannons(data.rewardCkb), budgetShannons: toShannons(data.budgetCkb) }) });
    setMessage($('#sponsor-message'), 'Challenge saved. Pay the displayed CKB testnet invoice, then refresh funding status.', true);
    await loadChallenges();
    const item = state.challenges.find(challenge => challenge.id === result.id);
    if (item) await showChallengeDetails(item.id);
  } catch (error) { setMessage($('#sponsor-message'), error.message); }
}

async function submitRewardClaim(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const challengeId = form.dataset.claimChallenge;
  const button = form.querySelector('button[type="submit"]');
  setBusy(button, true, 'Claim testnet reward');
  try {
    const data = Object.fromEntries(new FormData(form));
    await api(`/v1/challenges/${encodeURIComponent(challengeId)}/claim`, { method: 'POST', body: JSON.stringify({ payoutInvoice: data.payoutInvoice }) });
    setMessage(form.querySelector('[data-claim-message]'), 'Claim queued. Fiber will confirm the payment and receipt.', true);
    await Promise.all([loadChallenges(), loadRewards()]);
  } catch (error) { setMessage(form.querySelector('[data-claim-message]'), error.message); }
  finally { setBusy(button, false, 'Claim testnet reward'); }
}

async function loadCommunities(discover = false) {
  state.discovery = discover;
  const list = $('#community-list');
  list.innerHTML = '<div class="empty">Loading communities…</div>';
  try {
    const result = await api(discover ? '/v1/community-discovery' : '/v1/communities');
    state.communities = result.communities || [];
    list.innerHTML = state.communities.length ? state.communities.map(item => communityCard(item, discover)).join('') : `<div class="empty">${discover ? 'No public communities to discover right now.' : 'You have not joined a community yet. Discover a public circle or create a private one.'}</div>`;
    if (discover) $('#discover-communities').textContent = 'Your communities';
  } catch (error) { list.innerHTML = `<div class="empty">${escapeHtml(error.message)} <button class="small-button" data-refresh="communities">Try again</button></div>`; }
}

function communityCard(item, discovery = false) {
  const joined = discovery ? Boolean(item.joined) : true;
  return `<article class="item"><div class="item-top"><div><h4>${escapeHtml(item.name)}</h4><div class="meta">${plural(item.member_count ?? 0, "member")} · ${escapeHtml(item.visibility)} circle</div></div><span class="pill">${joined ? 'Member' : 'Discover'}</span></div><p class="copy">${escapeHtml(item.description || 'A place to keep moving together.')}</p><div class="item-actions">${discovery && !joined ? `<button class="small-button primary" data-action="join-community" data-id="${escapeHtml(item.id)}">Join circle</button>` : ''}${joined ? `<button class="small-button" data-action="community-details" data-id="${escapeHtml(item.id)}">Members & weekly movement</button>` : ''}</div><div class="detail" id="community-detail-${escapeHtml(item.id)}" hidden></div></article>`;
}

$('#new-community').addEventListener('click', () => {
  const formSlot = $('#community-create');
  formSlot.hidden = !formSlot.hidden;
  if (formSlot.hidden) return;
  formSlot.innerHTML = `<form id="community-form"><div class="form-grid"><div class="field"><label>Community name</label><input name="name" minlength="3" maxlength="60" required></div><div class="field"><label>Who can find it?</label><select name="visibility"><option value="private">Invite only</option><option value="public">Public</option></select></div><div class="field full"><label>Short description</label><input name="description" maxlength="300"></div></div><div class="form-actions"><button class="small-button primary" type="submit">Create community</button></div><p class="message" id="community-message" role="status"></p></form>`;
  $('#community-form').addEventListener('submit', createCommunity);
});

async function createCommunity(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  try { await api('/v1/communities', { method: 'POST', body: JSON.stringify(data) }); await loadCommunities(false); $('#community-create').hidden = true; }
  catch (error) { setMessage($('#community-message'), error.message); }
}

$('#discover-communities').addEventListener('click', () => { void loadCommunities(state.discovery); });
$('#accept-invite-global').addEventListener('click', async () => {
  await acceptInvitation($('#invite-token'), $('#invite-message'));
  $('#invite-token').value = '';
});

async function showCommunityDetails(communityId) {
  const slot = $(`#community-detail-${CSS.escape(communityId)}`);
  if (!slot) return;
  if (!slot.hidden) { slot.hidden = true; return; }
  slot.hidden = false;
  slot.textContent = 'Loading member activity…';
  try {
    const [community, members] = await Promise.all([
      api(`/v1/communities/${encodeURIComponent(communityId)}`),
      api(`/v1/communities/${encodeURIComponent(communityId)}/members`),
    ]);
    const leaderMap = new Map((community.leaderboard || []).map(row => [row.user_id, row]));
    const invitation = community.role === 'owner' || community.role === 'moderator' ? `<button class="small-button" data-action="invite-community" data-id="${escapeHtml(communityId)}">Create invitation</button>` : '';
    const inviteForm = `<div class="row" style="margin:12px 0"><div class="field"><label>Have an invite?</label><input data-invite-input placeholder="Paste invite code"></div><button class="small-button" data-action="accept-invite">Join with code</button></div>`;
    slot.innerHTML = `<p class="copy">${escapeHtml(community.description || 'Walking together, at your own pace.')}</p><p class="meta">${escapeHtml(community.visibility)} circle · ${plural(members.members.length, "member")}</p>${members.members.map(member=>{const board=leaderMap.get(member.user_id);return `<div class="member-row"><span class="rank">${escapeHtml(board?.rank ?? '–')}</span><div class="member-copy"><b>${escapeHtml(member.display_name)}</b><small>@${escapeHtml(member.handle)} · ${escapeHtml(member.role)}</small></div><b class="meta">${escapeHtml(Number(board?.steps ?? 0).toLocaleString())} steps</b></div>`}).join('')||'<p class="copy">No members yet.</p>'}<div class="item-actions">${invitation}</div>${inviteForm}<p class="message" data-community-message role="status"></p>`;
  } catch (error) { slot.textContent = error.message; }
}

async function createInvitation(communityId) {
  const response = await api(`/v1/communities/${encodeURIComponent(communityId)}/invitations`, { method: 'POST', body: JSON.stringify({ maxUses: 1 }) });
  const shareText = `Join my Walk community: ${response.token}`;
  try { await navigator.clipboard.writeText(response.token); alert('A one-use invitation code was copied. Share it with someone you know.'); }
  catch { window.prompt('Copy this one-use Walk invitation code:', shareText); }
}

async function acceptInvitation(input, message) {
  try { await api('/v1/invitations/accept', { method: 'POST', body: JSON.stringify({ token: input.value.trim() }) }); setMessage(message, 'You joined the community.', true); await loadCommunities(false); }
  catch (error) { setMessage(message, error.message); }
}

async function loadRewards() {
  const list = $('#reward-list');
  list.innerHTML = '<div class="empty">Loading reward history…</div>';
  try {
    const result = await api('/v1/claims');
    const claims = result.claims || [];
    list.innerHTML = claims.length ? claims.map(claim => `<article class="item"><div class="item-top"><div><h4>${escapeHtml(claim.status === 'paid' ? 'Reward received' : 'Reward claim')}</h4><div class="meta">${escapeHtml(date(String(claim.created_at).slice(0,10)))} · ${escapeHtml(ckb(claim.amount_shannons))}</div></div><span class="pill ${claim.status === 'failed' ? 'gold' : ''}">${escapeHtml(claim.status)}</span></div><p class="copy">${claim.status === 'paid' ? 'Fiber confirmed this testnet payment.' : claim.status === 'paying' ? 'Fiber is checking payment status. Walk will not send a second payment if the first result is uncertain.' : claim.failure_reason ? escapeHtml(claim.failure_reason) : 'Your claim is in the reward queue.'}</p>${claim.fiber_payment_hash ? `<p class="meta">Receipt · <code>${escapeHtml(claim.fiber_payment_hash)}</code></p>` : ''}</article>`).join('') : '<div class="empty">No claims yet. When an eligible sponsored challenge has an approved activity record, the claim and payment receipt appear here.</div>';
  } catch (error) { list.innerHTML = `<div class="empty">${escapeHtml(error.message)} <button class="small-button" data-refresh="rewards">Try again</button></div>`; }
}

document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(tab => tab.setAttribute('aria-selected', String(tab === button)));
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== `view-${button.dataset.view}`; });
}));

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (button.dataset.refresh === 'challenges') await loadChallenges();
    else if (button.dataset.refresh === 'communities') await loadCommunities(false);
    else if (button.dataset.refresh === 'rewards') await loadRewards();
    else if (action === 'join-challenge') { setBusy(button, true, 'Join challenge'); await api(`/v1/challenges/${encodeURIComponent(id)}/join`, { method: 'POST', body: '{}' }); await loadChallenges(); }
    else if (action === 'verify-funding') { setBusy(button, true, 'Check funding'); await api(`/v1/challenges/${encodeURIComponent(id)}/verify-funding`, { method: 'POST', body: '{}' }); await loadChallenges(); }
    else if (action === 'challenge-details') await showChallengeDetails(id);
    else if (action === 'join-community') { setBusy(button, true, 'Join circle'); await api(`/v1/communities/${encodeURIComponent(id)}/join`, { method: 'POST', body: '{}' }); await loadCommunities(true); }
    else if (action === 'community-details') await showCommunityDetails(id);
    else if (action === 'invite-community') await createInvitation(id);
    else if (action === 'accept-invite') { const slot = button.closest('.detail'); await acceptInvitation(slot.querySelector('[data-invite-input]'), slot.querySelector('[data-community-message]')); }
    else if (action === 'copy-invoice') { await navigator.clipboard.writeText(button.dataset.value); button.textContent = 'Copied'; }
  } catch (error) { setMessage($('#workspace-message'), error.message); }
  finally { if (button.isConnected && button.disabled) button.disabled = false; }
});

async function start() {
  if (new URLSearchParams(location.search).has('invite')) {
    $('#auth-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setMessage($('#auth-message'), 'Sign in, then paste the invitation code into the community detail.');
  }
  if (!token()) return;
  try { await openAccount(); }
  catch { sessionStorage.removeItem(TOKEN_KEY); showWorkspace(false); }
}
function plural(count, word) { const n = Number(count) || 0; return n + ' ' + word + (n === 1 ? '' : 's'); }

// Give every label an association to its control so assistive technology announces field names.
let labelCounter = 0;
function linkLabels(root) {
  root.querySelectorAll?.('.field > label:not([for])').forEach(label => {
    const control = label.parentElement.querySelector('input, select, textarea');
    if (!control) return;
    if (!control.id) control.id = 'field-auto-' + (++labelCounter);
    label.setAttribute('for', control.id);
  });
}
new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType === 1) linkLabels(node); })))
  .observe(document.body, { childList: true, subtree: true });
linkLabels(document);
void start();
