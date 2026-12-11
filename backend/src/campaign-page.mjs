/** Public campaign page: what a person sees after scanning a share image or opening a shared link. Server-rendered HTML, no scripts, no private data.
 *  Everything comes from the same public campaign card the app uses, so the page, the app and the share image agree. */
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ckb = shannons => { const n = BigInt(shannons ?? 0); const whole = n / 100000000n; const frac = (n % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return `${whole.toLocaleString('en-US')}${frac ? '.' + frac : ''} CKB`; };
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const COVERS = {
  walking: ['#2C5A49', '#DDF58A', 'M8 4c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5zm8 6c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5z'],
  community: ['#1F4E79', '#CFE6FF', 'M9 11a3 3 0 100-6 3 3 0 000 6zm7 1a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3 19c0-3 3-5 6-5s6 2 6 5zm12 0c0-1.500-.5-2.700-1.400-3.600C15 15 21 15.500 21 19z'],
  milestones: ['#F0D9A3', '#5C3D08', 'M7 4h10v5a5 5 0 01-10 0zM4 5h3v3a2 2 0 01-3-2zm16 0h-3v3a2 2 0 003-2zM11 14h2v3h3v2H8v-2h3z'],
  workplace: ['#B7D7D9', '#0F4C55', 'M4 8h16v11H4zM9 8V5h6v3M4 13h16'],
  personal: ['#D9CCF0', '#3E2A6B', 'M12 20s-8-5-8-11a4.500 4.500 0 018-2.500A4.500 4.500 0 0120 9c0 6-8 11-8 11z'],
  sponsored: ['#F3B38C', '#7A3B14', 'M4 9h16v4H4zM6 13h12v7H6zM12 9v11M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0'],
};
const coverKey = card => (COVERS[card.cover] ? card.cover : card.milestoneMode ? 'milestones' : 'sponsored');
const STATUS_TONE = { open: '#2E7D32', upcoming: '#8A5D12', full: '#8A5D12', ended_claims: '#56655E', completed: '#56655E', closed: '#56655E', cancelled: '#A43E2D' };

export function campaignPage(card, id, { origin = '' } = {}) {
  const base = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#153D30">`;
  const css = `<style>*{box-sizing:border-box}body{margin:0;background:#F4F3EC;color:#112A22;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.45}main{max-width:520px;margin:0 auto;padding:18px 16px 40px}
.top{display:flex;justify-content:space-between;align-items:center;margin:4px 2px 14px}.brand{font-weight:900;font-size:22px;color:#153D30;letter-spacing:-.5px}.chip{font-size:11px;font-weight:800;letter-spacing:.08em;padding:5px 10px;border-radius:999px;background:#DDF58A;color:#153D30}
.hero{background:#153D30;color:#fff;border-radius:22px;padding:20px}.row{display:flex;gap:14px;align-items:center}.tile{flex:none;width:56px;height:56px;border-radius:17px;display:grid;place-items:center}.tile svg{width:30px;height:30px;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.st{font-size:11px;font-weight:800;letter-spacing:.09em;text-transform:uppercase}h1{font-size:26px;line-height:1.15;margin:4px 0 0;letter-spacing:-.6px;overflow-wrap:anywhere}.by{color:#B9CCC2;font-size:13px;margin-top:4px}.desc{color:#DAE4DE;font-size:15px;margin:14px 0 0;overflow-wrap:anywhere}
.pool{margin-top:18px;padding-top:16px;border-top:1px solid #385E4F}.lab{font-size:11px;font-weight:800;letter-spacing:.12em;color:#B9CCC2}.big{font-size:44px;font-weight:900;letter-spacing:-1.5px;color:#DDF58A;line-height:1.05;margin-top:2px}.sub{color:#DAE4DE;font-size:14px;margin-top:4px}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}.fact{background:#fff;border:1px solid #DEE4DC;border-radius:16px;padding:13px}.fact b{display:block;font-size:11px;letter-spacing:.09em;color:#56655E;text-transform:uppercase}.fact span{display:block;font-size:16px;font-weight:700;margin-top:3px}.wide{grid-column:1/-1}
.card{background:#fff;border:1px solid #DEE4DC;border-radius:18px;padding:16px;margin:12px 0}.card h2{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#56655E;margin:0 0 10px}
.ms{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #EEF1EC}.ms:first-of-type{border-top:0}.dot{flex:none;width:30px;height:30px;border-radius:50%;background:#EAF0D7;color:#153D30;font-weight:800;display:grid;place-items:center;font-size:13px}.ms .t{flex:1;font-weight:600}.ms .r{font-weight:800;color:#566B31}
.cta{display:block;text-align:center;text-decoration:none;font-weight:800;font-size:17px;padding:16px;border-radius:16px;margin:10px 0}.p{background:#153D30;color:#fff}.s{background:#fff;color:#153D30;border:2px solid #153D30}.note{font-size:13px;color:#56655E;text-align:center;margin:6px 8px}
.banner{border-radius:14px;padding:12px 14px;font-weight:700;font-size:14px;background:#F6E9C9;color:#5C3D08;margin:12px 0}details{border-top:1px solid #EEF1EC;padding:10px 0}details:first-of-type{border-top:0}summary{cursor:pointer;font-weight:700}details p{margin:8px 0 0;color:#3B4E45;font-size:14px}
.fine{font-size:12px;color:#56655E;text-align:center;margin-top:18px}</style>`;
  if (!card) {
    return `${base}<title>Walk campaign</title>${css}</head><body><main><div class="top"><span class="brand">walk.</span><span class="chip">TEST NETWORK</span></div><div class="card"><h1 style="font-size:22px">This campaign is not available</h1><p>The link may be mistyped, or the campaign is private, not funded yet or has been removed.</p></div><a class="cta p" href="/">About Walk</a><a class="cta s" href="/download/android">Download Walk for Android</a></main></body></html>`;
  }
  const life = card.lifecycle ?? { label: 'Open', state: 'open', joinNote: '', canJoin: true };
  const key = coverKey(card); const [bg, fg, path] = COVERS[key];
  const pool = card.rewardPool ?? {};
  const poolText = pool.known ? ckb(pool.poolShannons) : ckb(card.rewardPerUser);
  const perPerson = pool.known ? ckb(pool.maxPerPerson) : ckb(card.rewardPerUser);
  const places = pool.known ? (['open', 'upcoming'].includes(life.state) ? `${pool.placesLeft} of ${pool.places} left` : `${pool.places} places`) : 'Open to everyone';
  const ms = card.milestoneMode ? card.milestones : [];
  const goal = card.rewardSummary?.kind === 'milestones' ? `${card.rewardSummary.headline}` : `${Number(card.targetSteps).toLocaleString('en-US')} steps${card.windowMinutes ? ` within ${card.windowMinutes} minutes of joining` : ''}`;
  const how = card.milestoneMode ? (card.rewardSummary?.cumulative ? 'Every milestone you reach pays its own reward, once.' : 'Only the highest milestone you reach is paid.') : 'Reach the step goal to earn the reward.';
  const url = `${origin}/c/${esc(id)}`;
  const ogDesc = `${poolText} test reward pool · ${pool.known ? `${pool.places} places · up to ${perPerson} each · ` : ''}${day(card.startsOn)} to ${day(card.endsOn)}`;
  const og = `<title>${esc(card.title)} · Walk</title><meta name="description" content="${esc(ogDesc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Walk"><meta property="og:title" content="${esc(card.title)}"><meta property="og:description" content="${esc(ogDesc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${origin}/img/cover-${key}.png"><meta name="twitter:card" content="summary_large_image">`;
  const cta = life.state === 'upcoming'
    ? `<div class="banner">Joining opens on ${esc(day(card.startsOn))}. Places cannot be reserved early.</div><a class="cta p" href="walklab://challenges/${esc(id)}">Open in Walk</a>`
    : ['open'].includes(life.state) && life.canJoin !== false
      ? `<a class="cta p" href="walklab://challenges/${esc(id)}">Open in Walk to join</a>`
      : `<div class="banner">${esc(life.joinNote || life.label)}</div><a class="cta p" href="walklab://challenges/${esc(id)}">View in Walk</a>`;
  const step = (m, i) => `<div class="ms"><div class="dot">${i + 1}</div><div class="t">${Number(m.target_steps).toLocaleString('en-US')} steps</div><div class="r">${ckb(m.reward_shannons)}</div></div>`;
  return `${base}${og}${css}</head><body><main>
<div class="top"><span class="brand">walk.</span><span class="chip">TEST NETWORK</span></div>
<section class="hero"><div class="row"><div class="tile" style="background:${bg}"><svg viewBox="0 0 24 24" stroke="${fg}"><path d="${path}"/></svg></div><div><div class="st" style="color:${STATUS_TONE[life.state] ? '#DDF58A' : '#DDF58A'}">${esc(life.label)}${card.visibility === 'development' ? ' · DEVELOPMENT TEST' : ''}</div><h1>${esc(card.title)}</h1>${card.organizer ? `<div class="by">by ${esc(card.organizer)}</div>` : ''}</div></div>
${card.description ? `<p class="desc">${esc(card.description)}</p>` : ''}
<div class="pool"><div class="lab">REWARD POOL</div><div class="big">${esc(poolText)}</div><div class="sub">${pool.known ? `${esc(pool.places)} places · up to ${esc(perPerson)} each` : `${esc(perPerson)} for everyone who reaches the goal`}</div></div></section>
<div class="facts"><div class="fact"><b>Dates</b><span>${esc(day(card.startsOn))} – ${esc(day(card.endsOn))}</span></div><div class="fact"><b>Places</b><span>${esc(places)}</span></div><div class="fact wide"><b>Goal</b><span>${esc(goal)}</span></div></div>
${ms.length ? `<section class="card"><h2>Milestone rewards</h2>${ms.map(step).join('')}<p class="note" style="text-align:left;margin:8px 0 0">${esc(how)}</p></section>` : ''}
${cta}
<a class="cta s" href="/download/android?src=c-${esc(String(id).slice(4, 12))}">Download Walk for Android</a>
<p class="note">New to Walk? Install it, create an account, then open this link again. You can also find the campaign under Challenges → Discover.</p>
<section class="card"><details><summary>How it works</summary><p>Join to reserve one of the reward places. Walk reads your steps from Health Connect. ${esc(how)} Rewards are paid into your Walk Wallet.</p></details><details><summary>Rules and review</summary><p>Only steps after you join count. The organizer reviews your submitted activity before rewards are released; this is a human review, not cryptographic proof of movement. ${card.claimDeadline ? `Claim by ${esc(day(card.claimDeadline))}.` : ''}</p></details><details><summary>Test network</summary><p>Rewards are testnet CKB with no real-world value. Walk is an early alpha.</p></details></section>
<p class="fine">Walk · test network · no real-world value</p></main></body></html>`;
}
