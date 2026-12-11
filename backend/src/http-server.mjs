import { Buffer } from 'node:buffer';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { recordDownload, recordEvents } from './analytics.mjs';
import { clientKey, handlePlatform } from './platform-routes.mjs';

const IMG_DIR = resolve(import.meta.dirname, '..', 'public', 'img');

export function createHttpServer({ service, allowedOrigins = [], publicHtml = '', publicScript = '', androidApkPath = '', requireHttps = false, admin = null, faucet = null, platformSecret = 'walk', adminLoopbackOnly = false }) {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://walk.local');
      applyCors(request, response, allowedOrigins);
      const directLocal = !request.headers['x-forwarded-for'] && !request.headers['x-forwarded-proto'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket?.remoteAddress);
      if (requireHttps && !directLocal && request.headers['x-forwarded-proto'] !== 'https' && url.pathname !== '/health') return send(response, 426, { error: 'HTTPS is required.' });
      if (request.method === 'OPTIONS') return send(response, 204, null);
      // Credentials and payment secrets must never travel in a URL (they end up in histories and logs).
      if (SENSITIVE_QUERY_KEY.test(decodeQueryKeys(url))) return send(response, 400, { error: 'Sensitive values are never accepted in a URL.' });
      if (['GET', 'HEAD'].includes(request.method) && url.pathname === '/' && publicHtml) return sendHtml(response, publicHtml);
      if (['GET', 'HEAD'].includes(request.method) && ['/app.js', '/assets/walk-web.js'].includes(url.pathname) && publicScript) return sendScript(response, publicScript);
      const shared = /^\/c\/(chl_[a-z0-9-]{8,80})$/.exec(url.pathname);
      if (shared && ['GET', 'HEAD'].includes(request.method)) { const card = service.publicCampaignCard(shared[1]); return sendHtml(response, campaignPage(card, shared[1]), card ? 200 : 404); }
      const image = /^\/img\/([a-z0-9-]{1,40})\.png$/.exec(url.pathname);
      if (image && ['GET', 'HEAD'].includes(request.method)) {
        const file = resolve(IMG_DIR, `${image[1]}.png`);
        if (!existsSync(file)) return send(response, 404, { error: 'Not found.' });
        const bytes = readFileSync(file);
        response.writeHead(200, { 'content-type': 'image/png', 'content-length': bytes.length, 'cache-control': 'public, max-age=3600' });
        return response.end(request.method === 'HEAD' ? undefined : bytes);
      }
      if (['GET', 'HEAD'].includes(request.method) && url.pathname === '/download/android') {
        if (!androidApkPath || !existsSync(androidApkPath)) return send(response, 404, { error: 'The Android package is not currently available.' });
        // Counted as a download REQUEST only (not an install); the visitor is stored as a salted hash.
        if (request.method === 'GET') try { recordDownload(service.db, { clientClass: /android/i.test(String(request.headers['user-agent'] ?? '')) ? 'android' : 'other', visitor: clientKey(request), secret: platformSecret, source: url.searchParams.get('src') }); } catch { /* counting must never block a download */ }
        const stats = statSync(androidApkPath);
        response.statusCode = 200;
        response.setHeader('content-type', 'application/vnd.android.package-archive');
        response.setHeader('content-length', stats.size);
        response.setHeader('content-disposition', 'attachment; filename="Walk-Android.apk"');
        response.setHeader('cache-control', 'no-cache');
        if (request.method === 'HEAD') { response.end(); return; }
        createReadStream(androidApkPath).pipe(response);
        return;
      }
      if (['GET', 'HEAD'].includes(request.method) && url.pathname === '/health') return send(response, 200, { status: 'ok' });

      if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/faucet') || url.pathname === '/v1/events') {
        const handled = await handlePlatform({ request, response, url, readBody: () => readJson(request), service, admin, faucet, secret: platformSecret, adminLoopbackOnly });
        if (handled) return;
      }
      const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) ? await readJson(request) : {};
      /** Server-observed usage events (what the API actually did), so figures cover every app version. Never stores request content. */
      const observe = (userId, name) => { try { /* polling must not look like engagement: one event per person per kind per 15 minutes */ if (userId && service.db.prepare("SELECT 1 FROM analytics_events WHERE user_id=? AND name=? AND ts>? AND props_json LIKE '%server%' LIMIT 1").get(userId, name, new Date(Date.now() - 15 * 60_000).toISOString())) return; recordEvents(service.db, { userId, events: [{ name, props: { source: 'server' } }] }); } catch { /* analytics never affects a request */ } };
      if (request.method === 'POST' && url.pathname === '/v1/auth/register') { const result = service.register(body); observe(result.user?.id ?? null, 'account_created'); return send(response, 201, result); }
      if (request.method === 'POST' && url.pathname === '/v1/auth/login') { const result = service.login(body); observe(result.user?.id ?? null, 'signed_in'); return send(response, 200, result); }
      if (request.method === 'POST' && url.pathname === '/v1/account/password') return send(response, 200, service.changePassword(service.authenticate(bearer(request)), body));

      const user = service.authenticate(bearer(request));
      const eventFor = (method, path) => (method === 'GET' && path === '/v1/wallet' ? 'wallet_opened' : method === 'POST' && path === '/v1/wallet/deposits' ? 'deposit_created' : method === 'GET' && /^\/v1\/wallet\/deposits\/[^/]+$/.test(path) ? 'deposit_reopened' : method === 'POST' && /^\/v1\/wallet\/(deposits|campaigns)\/[^/]+\/faucet-link$/.test(path) ? 'faucet_opened' : method === 'POST' && path === '/v1/communities' ? 'community_created' : method === 'POST' && /^\/v1\/communities\/[^/]+\/join$/.test(path) ? 'community_joined' : method === 'POST' && path === '/v1/friends/requests' ? 'friend_request_sent' : method === 'POST' && path === '/v1/sponsor/challenges' ? 'challenge_created' : method === 'POST' && /^\/v1\/(challenges|free-challenges)\/[^/]+\/join$/.test(path) ? 'challenge_joined' : method === 'POST' && path === '/v1/feedback' ? 'feedback_sent' : null);
      { const name = eventFor(request.method, url.pathname); if (name) response.on('finish', () => { if (response.statusCode < 300) observe(user.id, name); }); }
      if (request.method === 'GET' && url.pathname === '/v1/me') return send(response, 200, { user });
      if (request.method === 'GET' && url.pathname === '/v1/communities') return send(response, 200, { communities: service.listCommunities(user) });
      if (request.method === 'POST' && url.pathname === '/v1/communities') return send(response, 201, service.createCommunity(user, body));
      if (request.method === 'GET' && url.pathname === '/v1/community-discovery') return send(response, 200, { communities: service.discoverCommunities(user) });
      if (request.method === 'POST' && url.pathname === '/v1/invitations/accept') return send(response, 200, service.acceptInvitation(user, body.token));
      if (request.method === 'POST' && url.pathname === '/v1/activity/nonce') return send(response, 201, service.issueActivityNonce(user));
      if (request.method === 'POST' && url.pathname === '/v1/activity/sync') {
        return send(response, 200, await service.syncActivity(user, body, request.headers['x-walk-attestation']));
      }
      let demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/challenges\/([^/]+)\/activity\/nonce$/);
      if (request.method === 'POST' && demoMatch) return send(response, 201, service.issueTestnetDemoActivityNonce(user, demoMatch[1]));
      demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/challenges\/([^/]+)\/activity$/);
      if (request.method === 'POST' && demoMatch) return send(response, 201, service.submitTestnetDemoActivity(user, demoMatch[1], body));
      if (request.method === 'GET' && url.pathname === '/v1/testnet-demo/overdue') return send(response, 200, { reviews: service.listOverdueReviews(user) });
      demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/challenges\/([^/]+)\/reviews$/);
      if (request.method === 'GET' && demoMatch) return send(response, 200, { reviews: service.listTestnetDemoActivityReviews(user, demoMatch[1]) });
      demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/reviews\/([^/]+)\/assessment$/);
      if (request.method === 'GET' && demoMatch) return send(response, 200, service.assessTestnetDemoEvidence(user, demoMatch[1]));
      demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/reviews\/([^/]+)\/action$/);
      if (request.method === 'POST' && demoMatch) return send(response, 200, service.recordTestnetDemoReviewAction(user, demoMatch[1], body));
      demoMatch = url.pathname.match(/^\/v1\/testnet-demo\/reviews\/([^/]+)$/);
      if (request.method === 'POST' && demoMatch) return send(response, 200, service.reviewTestnetDemoActivity(user, demoMatch[1], body));
      if (request.method === 'GET' && url.pathname === '/v1/challenges') return send(response, 200, { challenges: service.listChallenges(user) });
      if (request.method === 'POST' && url.pathname === '/v1/sponsor/challenges') return send(response, 201, await service.createSponsoredChallenge(user, body));
      if (request.method === 'GET' && url.pathname === '/v1/claims') return send(response, 200, { claims: service.listClaims(user) });

      let match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/invitations$/);
      if (request.method === 'POST' && match) return send(response, 201, service.createInvitation(user, match[1], body));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)$/);
      if (request.method === 'GET' && match) return send(response, 200, service.communityDetail(user, match[1]));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/members$/);
      if (request.method === 'GET' && match) return send(response, 200, { members: service.communityMembers(user, match[1]) });
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/membership$/);
      if (request.method === 'DELETE' && match) return send(response, 200, service.leaveCommunity(user, match[1]));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/members\/([^/]+)$/);
      if (request.method === 'DELETE' && match) return send(response, 200, service.removeCommunityMember(user, match[1], match[2]));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/join$/);
      if (request.method === 'POST' && match) return send(response, 200, service.joinPublicCommunity(user, match[1]));
      if (request.method === 'GET' && url.pathname === '/v1/social/sharing') return send(response, 200, service.socialSharing(user, url.searchParams.get('deviceId')));
      if (request.method === 'POST' && url.pathname === '/v1/social/relink') return send(response, 200, service.relinkSocialDevice(user, body));
      if (request.method === 'PUT' && url.pathname === '/v1/social/sharing') return send(response, 200, service.setSocialSharing(user, body));
      if (request.method === 'PUT' && url.pathname === '/v1/social/steps') return send(response, 200, service.submitSocialSteps(user, body));
      if (request.method === 'POST' && url.pathname === '/v1/feedback') return send(response, 201, service.submitFeedback(user, body));
      if (request.method === 'GET' && url.pathname === '/v1/friends') return send(response, 200, service.listFriends(user));
      if (request.method === 'GET' && url.pathname === '/v1/friends/search') return send(response, 200, service.searchPeople(user, url.searchParams.get('q')));
      if (request.method === 'GET' && url.pathname === '/v1/friends/leaderboard') return send(response, 200, service.friendLeaderboard(user, url.searchParams.get('from'), url.searchParams.get('to')));
      if (request.method === 'PUT' && url.pathname === '/v1/friends/settings') return send(response, 200, service.setFriendSettings(user, body));
      if (request.method === 'POST' && url.pathname === '/v1/friends/requests') return send(response, 201, service.sendFriendRequest(user, body));
      match = url.pathname.match(/^\/v1\/friends\/requests\/([^/]+)\/respond$/);
      if (request.method === 'POST' && match) return send(response, 200, service.respondToFriendRequest(user, match[1], body));
      match = url.pathname.match(/^\/v1\/friends\/([^/]+)$/);
      if (request.method === 'DELETE' && match) return send(response, 200, service.removeFriend(user, match[1]));
      match = url.pathname.match(/^\/v1\/free-challenges\/([^/]+)\/invite$/);
      if (request.method === 'POST' && match) return send(response, 200, service.inviteFriendToFreeChallenge(user, match[1], body));
      if (request.method === 'GET' && url.pathname === '/v1/sponsor/dashboard') return send(response, 200, service.sponsorDashboard(user));
      if (request.method === 'GET' && url.pathname === '/v1/free-challenges') return send(response, 200, { challenges: service.listFreeChallenges(user) });
      if (request.method === 'POST' && url.pathname === '/v1/free-challenges') return send(response, 201, service.createFreeChallenge(user, body));
      if (request.method === 'POST' && url.pathname === '/v1/free-challenges/join-code') return send(response, 200, service.joinFreeChallengeByCode(user, body));
      match = url.pathname.match(/^\/v1\/free-challenges\/([^/]+)(?:\/(join|leave|cancel))?$/);
      if (match && request.method === 'GET' && !match[2]) return send(response, 200, service.freeChallengeDetail(user, match[1]));
      if (match && request.method === 'POST' && match[2] === 'join') return send(response, 200, service.joinFreeChallenge(user, match[1], body));
      if (match && request.method === 'POST' && match[2] === 'leave') return send(response, 200, service.leaveFreeChallenge(user, match[1]));
      if (match && request.method === 'POST' && match[2] === 'cancel') return send(response, 200, service.cancelFreeChallenge(user, match[1]));
      if (request.method === 'GET' && url.pathname === '/v1/test-races') return send(response, 200, { races: service.listTestRaces(user), canCreate: service.canCreateTestRace(user) });
      if (request.method === 'POST' && url.pathname === '/v1/test-races') return send(response, 201, service.createTestRace(user, body));
      match = url.pathname.match(/^\/v1\/test-races\/([^/]+)$/);
      if (request.method === 'GET' && match) return send(response, 200, service.testRaceDetail(user, match[1]));
      match = url.pathname.match(/^\/v1\/test-races\/([^/]+)\/join$/);
      if (request.method === 'POST' && match) return send(response, 200, service.joinTestRace(user, match[1], body));
      match = url.pathname.match(/^\/v1\/test-races\/([^/]+)\/progress$/);
      if (request.method === 'PUT' && match) return send(response, 200, service.reportTestRaceProgress(user, match[1], body));
      if (request.method === 'GET' && url.pathname === '/v1/social/overview') return send(response, 200, service.socialOverview(user, url.searchParams.get('from'), url.searchParams.get('to')));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/movement$/);
      if (request.method === 'GET' && match) return send(response, 200, service.communityMovement(user, match[1], url.searchParams.get('weekStart'), url.searchParams.get('through')));
      match = url.pathname.match(/^\/v1\/test-races\/([^/]+)\/end$/);
      if (request.method === 'POST' && match) return send(response, 200, service.cancelTestRace(user, match[1]));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/goal$/);
      if (request.method === 'PUT' && match) return send(response, 200, service.setCommunityGoal(user, match[1], body));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/social-leaderboard$/);
      if (request.method === 'GET' && match) return send(response, 200, service.socialLeaderboard(user, match[1], url.searchParams.get('from'), url.searchParams.get('to')));
      match = url.pathname.match(/^\/v1\/communities\/([^/]+)\/leaderboard$/);
      if (request.method === 'GET' && match) return send(response, 200, { leaderboard: service.leaderboard(user, match[1], url.searchParams.get('from'), url.searchParams.get('to')) });
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/cancel-unfunded$/);
      if (request.method === 'POST' && match) return send(response, 200, await service.cancelUnfundedCampaign(user, match[1]));
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/verify-funding$/);
      if (request.method === 'POST' && match) return send(response, 200, await service.verifyChallengeFunding(user, match[1]));
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)$/);
      if (request.method === 'GET' && match) return send(response, 200, { challenge: service.challengeDetail(user, match[1]) });
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/join$/);
      if (request.method === 'POST' && match) return send(response, 200, service.joinChallenge(user, match[1]));
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/participants$/);
      if (request.method === 'GET' && match) return send(response, 200, { participants: service.challengeParticipants(user, match[1]) });
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/claim$/);
      if (request.method === 'POST' && match) return send(response, 201, await service.createRewardClaim(user, match[1], body));
      match = url.pathname.match(/^\/v1\/challenges\/([^/]+)\/eligibility$/);
      if (request.method === 'GET' && match) return send(response, 200, service.rewardEligibility(user, match[1]));

      { let match;
      match = url.pathname.match(/^\/v1\/campaigns\/([^/]+)\/manage$/);
      if (request.method === 'GET' && match) return send(response, 200, service.campaigns.describe(user, match[1]));
      match = url.pathname.match(/^\/v1\/campaigns\/([^/]+)\/amend$/);
      if (request.method === 'POST' && match) return send(response, 200, await service.campaigns.amend(user, match[1], body));
      match = url.pathname.match(/^\/v1\/campaigns\/([^/]+)\/cancel$/);
      if (request.method === 'POST' && match) return send(response, 200, await service.campaigns.cancel(user, match[1], body));
      }
      if (url.pathname.startsWith('/v1/wallet')) {
        const wallet = service.wallet;
        if (request.method === 'GET' && url.pathname === '/v1/wallet') return send(response, 200, await wallet.dashboard(user));
        if (request.method === 'POST' && url.pathname === '/v1/wallet/deposits') return send(response, 201, await wallet.createDeposit(user, body));
        if (request.method === 'GET' && url.pathname === '/v1/wallet/faucet-history') { wallet.assertEnabled(user); return send(response, 200, { requests: faucet ? faucet.history(user.id) : [] }); }
        match = url.pathname.match(/^\/v1\/wallet\/(deposits|campaigns)\/([^/]+)\/faucet-link$/);
        if (request.method === 'POST' && match) {
          wallet.assertEnabled(user); if (!faucet) return send(response, 404, { error: 'The faucet is not available.' });
          const row = match[1] === 'deposits' ? service.db.prepare('SELECT payment_hash h FROM wallet_deposits WHERE id=? AND user_id=?').get(match[2], user.id) : service.db.prepare('SELECT funding_payment_hash h FROM sponsored_challenges WHERE id=? AND sponsor_id=?').get(match[2], user.id);
          if (!row) return send(response, 404, { error: 'Request not found.' });
          return send(response, 200, { ticket: faucet.mintTicket(user.id, row.h) });
        }
        match = url.pathname.match(/^\/v1\/wallet\/deposits\/([^/]+)\/dismiss$/);
        if (request.method === 'POST' && match) return send(response, 200, wallet.dismissDeposit(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/deposits\/([^/]+)$/);
        if (request.method === 'GET' && match) return send(response, 200, await wallet.checkDeposit(user, match[1]));
        if (request.method === 'POST' && url.pathname === '/v1/wallet/withdrawals/preview') return send(response, 200, await wallet.previewWithdrawal(user, body));
        if (request.method === 'POST' && url.pathname === '/v1/wallet/withdrawals') return send(response, 201, await wallet.requestWithdrawal(user, body));
        match = url.pathname.match(/^\/v1\/wallet\/close-campaign\/([^/]+)$/);
        if (request.method === 'POST' && match) return send(response, 200, await wallet.closeCampaign(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/claim-milestones\/([^/]+)$/);
        if (request.method === 'POST' && match) return send(response, 201, await wallet.claimMilestones(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/claim\/([^/]+)$/);
        if (request.method === 'POST' && match) return send(response, 201, await wallet.claimToWallet(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/fund\/([^/]+)$/);
        if (request.method === 'POST' && match) return send(response, 200, { challenge: await wallet.fundCampaignFromWallet(user, match[1], body) });
        match = url.pathname.match(/^\/v1\/wallet\/refund\/([^/]+)$/);
        if (request.method === 'POST' && match) return send(response, 200, await wallet.refundUnusedCampaignFunds(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/transactions\/([^/]+)$/);
        if (request.method === 'GET' && match) return send(response, 200, wallet.transactionDetail(user, match[1]));
        match = url.pathname.match(/^\/v1\/wallet\/campaigns\/([^/]+)\/funding$/);
        if (request.method === 'GET' && match) return send(response, 200, await service.campaignFunding(user, match[1]));
      }

      send(response, 404, { error: 'Route not found.' });
    } catch (error) {
      const status = Number(error.status) || 500;
      if (status >= 500) console.error(error);
      send(response, status, { error: status >= 500 ? 'Internal server error.' : error.message, ...(error.code === 'step_up_required' ? { code: error.code, critical: Boolean(error.critical) } : {}) });
    }
  });
}

function bearer(request) {
  const value = String(request.headers.authorization ?? '');
  return value.startsWith('Bearer ') ? value.slice(7) : '';
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 512 * 1024) {
      const error = new Error('Request body is too large.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const error = new Error('Request body must be valid JSON.'); error.status = 400; throw error; }
}

function applyCors(request, response, allowedOrigins) {
  const origin = request.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    response.setHeader('access-control-allow-origin', origin);
    response.setHeader('vary', 'Origin');
    response.setHeader('access-control-allow-headers', 'authorization,content-type,x-walk-attestation');
    response.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
  }
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('cache-control', 'no-store');
}

function send(response, status, value) {
  response.statusCode = status;
  if (value === null) return response.end();
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(value));
}

function sendHtml(response, value, status = 200) {
  response.statusCode = status;
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  response.end(value);
}

function sendScript(response, value) {
  response.statusCode = 200;
  response.setHeader('content-type', 'text/javascript; charset=utf-8');
  response.setHeader('content-security-policy', "default-src 'none'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  response.setHeader('cache-control', 'no-cache');
  response.end(value);
}

const SENSITIVE_QUERY_KEY = /pass(word|wd)?|secret|token|api[_-]?key|authorization|preimage|invoice|seed|mnemonic|private/i;
function decodeQueryKeys(url) {
  return [...url.searchParams.keys()].join('\n');
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ckbText = shannons => { const n = BigInt(shannons ?? 0); const whole = n / 100000000n; const frac = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${whole}${frac ? '.' + frac : ''} CKB`; };
/** Public landing page for a shared campaign link: what it is, how many places remain, how to get Walk, and a button that opens the app. */
function campaignPage(card, id) {
  const head = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Walk campaign</title><style>body{font-family:system-ui,sans-serif;background:#f4f5ef;color:#143d2e;margin:0;padding:24px;max-width:520px;margin:auto}h1{font-size:26px}.card{background:#fff;border-radius:16px;padding:18px;margin:14px 0;box-shadow:0 1px 4px #0001}a.b{display:block;text-align:center;background:#143d2e;color:#fff;padding:14px;border-radius:12px;margin:10px 0;text-decoration:none;font-weight:600}a.l{background:#fff;color:#143d2e;border:2px solid #143d2e}small{color:#5b6b61}</style></head><body>';
  if (!card) return `${head}<h1>This campaign is not available</h1><div class="card">It may have ended, not started, or be private to a community. Open Walk and look under Challenges.</div><a class="b" href="/download/android">Get Walk for Android</a></body></html>`;
  const reward = card.milestoneMode ? `Milestone rewards: ${card.milestones.map(m => `${Number(m.target_steps).toLocaleString('en-US')} steps = ${ckbText(m.reward_shannons)}`).join(', ')}` : `Reward: ${ckbText(card.rewardPerUser)} for everyone who reaches the goal`;
  const life = card.lifecycle ?? { label: 'Open', state: 'open', joinNote: '' };
  const places = card.placesTotal == null ? 'Open to everyone' : life.state === 'full' || card.closed || card.placesLeft === 0 ? (life.reason === 'pool_exhausted' ? 'The reward pool is used up' : 'All reward places are taken') : `${card.placesLeft} of ${card.placesTotal} reward places left`;
  const goal = card.rewardSummary?.kind === 'milestones' ? `${card.rewardSummary.headline}, ${card.rewardSummary.cumulative ? 'every milestone you reach pays' : 'only your highest milestone pays'}; earn up to ${ckbText(card.rewardSummary.maxPerPerson)}` : `${Number(card.targetSteps).toLocaleString('en-US')} steps${card.windowMinutes ? ` within ${card.windowMinutes} minutes of joining` : ''}`;
  return `${head}<small>Walk sponsored challenge (test network, no real-world value)</small><h1>${esc(card.title)}</h1><div class="card"><p>${esc(card.description)}</p><p><b>Status:</b> ${esc(life.label)}${life.state === 'open' || life.state === 'upcoming' ? '' : ` (${esc(life.joinNote)})`}<br><b>Reward pool:</b> ${card.rewardPool?.known ? esc(`${ckbText(card.rewardPool.poolShannons)} in total (${card.rewardPool.places} places, up to ${ckbText(card.rewardPool.maxPerPerson)} each)`) : esc(ckbText(card.rewardPerUser))}<br><b>Goal:</b> ${esc(goal)}<br>${card.organizer ? `<b>Organizer:</b> ${esc(card.organizer)}<br>` : ''}<b>When:</b> ${esc(card.startsOn)} to ${esc(card.endsOn)}<br><b>${esc(reward)}</b><br><b>${esc(places)}</b></p><small>${esc(life.state === 'upcoming' ? life.joinNote + ' ' : '')}Only steps after you join count. The sponsor reviews activity before rewards are released.</small></div><a class="b" href="walklab://challenges/${esc(id)}">Open in Walk</a><a class="b l" href="/download/android">I do not have Walk yet: download it</a><small>After installing, create an account, then open this link again.</small></body></html>`;
}
