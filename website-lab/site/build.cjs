// Generates the static pages: node build.cjs  (output next to this file)
const fs = require('fs'), path = require('path');
const out = (f, s) => fs.writeFileSync(path.join(__dirname, f), s);
const DRIVE = '/go/drive';
const nav = (dark) => `<a class="skip" href="#main">Skip to content</a>
<header class="nav${dark ? ' on-dark' : ' solid'}" id="nav"><div class="nav-in">
<a class="mark" href="/" aria-label="Walk, home">walk.</a>
<button class="menu-btn" aria-expanded="false" aria-controls="menu">Menu</button>
<ul id="menu"><li><a href="/organize">Organise</a></li><li><a href="/sponsors">Sponsor</a></li><li><a href="/space">Live space</a></li><li><a href="/install">Install</a></li><li><a class="go" href="${DRIVE}" rel="noopener">Get Walk</a></li></ul>
</div></header>`;
const foot = `<footer class="foot"><div class="wrap foot-in">
<div><a class="mark" href="/">walk.</a><p style="margin-top:10px;max-width:32ch">Daily steps, shared with the people you walk with.</p></div>
<div><h4>Walk</h4><a href="/organize">Organise a challenge</a><a href="/sponsors">Sponsor a walk</a><a href="/space">Live Walk space</a></div>
<div><h4>Get it</h4><a href="${DRIVE}" rel="noopener">Android (Google Drive)</a><a href="/download/android">Direct download</a><a href="/install">Install help</a></div>
<div><h4>Status</h4><a href="/health">Service status</a></div>
<p class="fine">Walk is an independent project built for the CKB Fiber Product Hackathon. It is an Android alpha. Rewards shown today are testnet demonstrations and have no real-world monetary value. Photographs on this preview site are placeholders.</p>
</div></footer>`;
const head = (title, desc, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#143a2c"><title>${title}</title><meta name="description" content="${desc}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><link rel="preload" href="fonts/BricolageGrotesque.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="site.css">${extra}</head>`;
const tail = (extra = '') => `<script src="site.js" defer></script>${extra}</body></html>`;
const dev = (img, alt, w, cls = '', attrs = '') => `<div class="device ${cls}" style="--w:${w}" ${attrs}><div class="screen"><img src="img/${img}" width="720" height="1500" alt="${alt}" loading="lazy" decoding="async"></div></div>`;
const pic = (name, wFull, wSm, alt, cls = '', sizes = '(max-width:860px) 100vw, 40vw', eager = false) => `<img ${cls ? `class="${cls}" ` : ''}src="img/${name}.webp" srcset="img/${name}-sm.webp ${wSm}w, img/${name}.webp ${wFull}w" sizes="${sizes}" alt="${alt}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;

// ---------- HOME ----------
out('index.html', head('Walk: daily steps, shared with your people', 'Walk is an Android app that turns the walking you already do into goals, streaks and challenges you take on with friends and communities.') + `<body>${nav(true)}
<main id="main">
<section class="hero">
<picture><source media="(max-width:860px)" srcset="img/blur-bw-sm.webp"><img src="img/blur-bw.webp" width="1200" height="800" alt="A runner in profile, motion-blurred in black and white, moving through a city street" fetchpriority="high" decoding="async"></picture>
<div class="hero-in">
<h1 class="disp">Walk with<br><span style="color:var(--lime)">your people.</span></h1>
<p class="sub">The steps you already take, turned into goals, streaks and challenges you share with friends and communities.</p>
<div class="cta"><a class="btn" href="${DRIVE}" rel="noopener">Get Walk for Android</a><a class="link" href="#how">See how it works</a></div>
<p class="meta">Android alpha 1.4.10 · Free · Steps stay on your phone</p>
</div>
<div class="device" data-px=".05"><div class="screen"><img src="img/home.jpg" width="720" height="1500" alt="Walk home screen: today's step ring, streak, distance and the week so far" decoding="async"></div></div>
</section>

<section class="statement"><div class="wrap">
<p class="reveal">Walking is already part of your day. <b>Walk makes it something you do with people.</b></p>
<small class="reveal">Set a daily goal, see your week fill in, then bring a friend, a club or a whole community along. Walk reads your steps from Health Connect and your history stays on your phone.</small>
</div></section>

<section class="demo" id="how">
<div class="wrap">
<div class="head"><h2 class="disp reveal">One day. One week. One challenge.</h2></div>
<div class="demo-grid">
<div class="demo-sticky"><div class="device" id="demo-device" style="--w:clamp(230px,24vw,330px)"><div class="screen">
<img src="img/home.jpg" data-for="0" width="720" height="1500" alt="Walk home screen showing today's steps and goal ring" decoding="async">
<img src="img/activity.jpg" data-for="1" width="720" height="1500" alt="Walk activity screen showing a week of daily steps as a bar chart" style="opacity:0" decoding="async">
<img src="img/challenges.jpg" data-for="2" width="720" height="1500" alt="Walk challenges screen listing personal challenges and the Create and Join with code buttons" style="opacity:0" decoding="async">
</div></div></div>
<div>
<div class="step active" data-step="0"><div class="mini device" style="--w:190px"><div class="screen"><img src="img/home.jpg" width="720" height="1500" alt="Walk home screen showing today's steps and goal ring" loading="lazy" decoding="async"></div></div><div class="n">01 · TODAY</div><h3 class="disp">See where today stands.</h3><p>A single ring shows your steps against your goal, with your streak and distance close by. No feeds, nothing to decode.</p></div>
<div class="step" data-step="1"><div class="mini device" style="--w:190px"><div class="screen"><img src="img/activity.jpg" width="720" height="1500" alt="Walk activity screen showing a week of daily steps as a bar chart" loading="lazy" decoding="async"></div></div><div class="n">02 · THIS WEEK</div><h3 class="disp">Watch the week fill in.</h3><p>Switch between day, week, month and year. A bad Tuesday does not hide a good week.</p></div>
<div class="step" data-step="2"><div class="mini device" style="--w:190px"><div class="screen"><img src="img/challenges.jpg" width="720" height="1500" alt="Walk challenges screen listing personal challenges" loading="lazy" decoding="async"></div></div><div class="n">03 · TOGETHER</div><h3 class="disp">Take it on with others.</h3><p>Join a free challenge, start your own with a code, or follow one a sponsor has funded.</p></div>
</div></div></div></section>

<section class="sec scenes" id="together"><div class="wrap">
<h2 class="disp reveal">Three ways to start walking together.</h2>
<div class="trio">
<article class="scene reveal"><div class="ph">${pic('group-run', 1100, 640, 'A group of friends jogging together along a quiet street')}</div><h3>Friends</h3><p>Make a circle, share a one-use invitation and see the week add up between you.</p><a href="${DRIVE}" rel="noopener">Get Walk</a></article>
<article class="scene reveal"><div class="ph">${pic('group-stretch', 800, 560, 'People stretching together outdoors before a group workout')}</div><h3>Communities</h3><p>A running club, a church group, an office. One goal, one shared total, set by the organiser.</p><a href="/organize">Organise a challenge</a></article>
<article class="scene reveal"><div class="ph">${pic('lagos-street', 900, 640, 'A street scene in Lagos, Nigeria with people on the road in daylight')}</div><h3>Sponsors</h3><p>Fund a walk, review the activity and reward the people who finish. Testnet today.</p><a href="/sponsors">Sponsor a walk</a></article>
</div></div></section>

<section class="sec open" id="open"><div class="wrap">
<h2 class="disp reveal">Open challenges you can join.</h2>
<div class="cards" id="cards" aria-live="polite"><p class="note" id="cards-state">Loading live challenges…</p></div>
<p class="note">These are public challenges currently listed in Walk. Joining and syncing happen in the Android app. Any reward shown is testnet CKB.</p>
</div></section>

<section class="sec band"><div class="wrap band-in">
<div><span class="tag">TESTNET ONLY</span><h2 class="disp reveal">Walking comes first. Rewards are optional.</h2></div>
<p class="reveal">Walk is useful without any incentive at all. Some organisers and sponsors choose to add rewards, and today those run on the CKB testnet through Fiber, so they carry no real-world monetary value. You never need a wallet to walk, join or track progress.</p>
</div></section>

<section class="sec get" id="get"><div class="wrap get-in">
<div><h2 class="disp reveal">Start with the next step.</h2>
<ol class="steps"><li>Download Walk for Android.</li><li>Allow read-only step access in Health Connect.</li><li>Pick a goal, then join a challenge or invite someone.</li></ol>
<div class="acts"><a class="btn" href="${DRIVE}" rel="noopener">Get Walk for Android</a><a class="link" href="/install">Install help</a></div>
<small>Android alpha, installed outside Google Play, so Android will ask you to allow one installation. Steps stay on your phone until you choose to join a shared challenge.</small></div>
<div class="pic">${pic('golden-run', 900, 640, 'A runner moving through warm evening light', '', '(max-width:860px) 100vw, 45vw')}</div>
</div></section>
</main>${foot}${tail()}`);

// ---------- ORGANISE ----------
out('organize.html', head('Organise a challenge · Walk', 'Start a step challenge for a club, community, school or workplace in Walk, set the goal and dates, and watch everyone get there.') + `<body>${nav(false)}
<main id="main">
<section class="page-hero"><div class="wrap"><h1 class="disp">Give your people a goal to share.</h1><p>For clubs, congregations, classes, teams and friends. Pick a target, set the dates and let Walk keep the count.</p>
<div class="cta" style="display:flex;gap:26px;flex-wrap:wrap;align-items:center;margin-top:30px"><a class="btn" href="${DRIVE}" rel="noopener">Get Walk to start one</a><a class="link" href="/space">Open the live space</a></div></div></section>
<div class="wrap"><div class="wide-img reveal">${pic('group-stretch', 800, 560, 'People stretching together outdoors', '', '100vw')}</div></div>
<div class="wrap"><div class="split"><h2 class="disp">How a challenge works</h2>
<ul class="list">
<li><b>Set the goal</b><span>Choose a step target, a start and an end date, and whether it is public or joined with a code.</span></li>
<li><b>Share it</b><span>Every challenge has its own link and QR code. Send it to a group chat, print it on a poster, or give people a code to join.</span></li>
<li><b>Everyone walks their own way</b><span>Steps come from Health Connect on each person's phone. Nobody types numbers in, and typed-in steps do not count.</span></li>
<li><b>Watch it add up</b><span>Members see how close the group is. Only people who chose to join share activity with the challenge.</span></li>
<li><b>Rewards if you want them</b><span>Add a sponsor-funded reward or none at all. Rewards run on testnet for now.</span></li>
</ul></div></div>
<div class="wrap"><div class="split"><h2 class="disp">Good to know</h2>
<div><details><summary>Do my members need a wallet?</summary><p>No. A wallet is needed only to receive a reward, and only if the challenge has one.</p></details>
<details><summary>What about privacy?</summary><p>Walk reads step totals from Health Connect after permission. Shared activity is sent only for challenges a person joins.</p></details>
<details><summary>Which phones work?</summary><p>Android phones with Health Connect. Walk is an alpha, so expect rough edges and tell us about them.</p></details></div></div></div>
</main>${foot}${tail()}`);

// ---------- SPONSORS ----------
out('sponsors.html', head('Sponsor a walk · Walk', 'Fund a challenge, review the activity and reward the people who finish. Sponsor funding runs on the CKB testnet today.') + `<body>${nav(false)}
<main id="main">
<section class="page-hero"><div class="wrap"><h1 class="disp">Back a walk. Reward the finishers.</h1><p>Sponsor a challenge for a community and see who finished it. Today every reward is on testnet and carries no real-world value.</p>
<div style="display:flex;gap:26px;flex-wrap:wrap;align-items:center;margin-top:30px"><a class="btn" href="/space">Open the live space</a><a class="link" href="${DRIVE}" rel="noopener">Get Walk</a></div></div></section>
<div class="wrap"><div class="wide-img reveal">${pic('lagos-street', 900, 640, 'A street in Lagos, Nigeria in daylight', '', '100vw')}</div></div>
<div class="wrap"><div class="split"><h2 class="disp">What sponsoring involves</h2>
<ul class="list">
<li><b>Fund a challenge</b><span>Set the goal, the dates, the reward per finisher and a budget. A challenge opens once it is funded.</span></li>
<li><b>Choose how rewards are earned</b><span>One reward for finishing, or milestones along the way.</span></li>
<li><b>Review the activity</b><span>Eligible activity comes from Health Connect on members' phones. Where a challenge uses review, activity is checked before rewards are released.</span></li>
<li><b>Payouts</b><span>Rewards are paid through Fiber on the CKB testnet. Walk does not hold real money today.</span></li>
</ul></div></div>
<div class="wrap"><div class="split"><h2 class="disp">Honest limits</h2><div><p style="max-width:56ch;color:var(--mute)">This is a hackathon build. Production rewards stay unavailable until a production-grade verifier and distribution policy exist. Treat everything funded here as a demonstration, and never share a wallet key or recovery phrase with anyone.</p></div></div></div>
</main>${foot}${tail()}`);

// ---------- INSTALL ----------
out('install.html', head('Install Walk on Android', 'Install the Walk Android alpha, verify the file and connect Health Connect.') + `<body>${nav(false)}
<main id="main">
<section class="page-hero"><div class="wrap"><h1 class="disp">Install Walk on Android.</h1><p>Walk is an alpha, so it is installed from a file instead of Google Play. It takes about two minutes.</p>
<div style="display:flex;gap:26px;flex-wrap:wrap;align-items:center;margin-top:30px"><a class="btn" href="${DRIVE}" rel="noopener">Download from Google Drive</a><a class="link" href="/download/android">Direct download instead</a></div></div></section>
<div class="wrap"><div class="split"><h2 class="disp">Steps</h2>
<ul class="list">
<li><b>1 · Download</b><span>Use the button above. The Drive link is the main one; the direct download is there if Drive is slow for you.</span></li>
<li><b>2 · Allow the install</b><span>Open the file. Android will ask you to allow installs from your browser or Files app, just for this one.</span></li>
<li><b>3 · Connect Health Connect</b><span>Open Walk and allow read-only step access. Walk does not need anything else to count your steps.</span></li>
<li><b>4 · Pick a goal</b><span>Set a daily target, then join a challenge or invite someone.</span></li>
</ul></div></div>
<div class="wrap"><div class="split"><h2 class="disp">Verify the file</h2><div>
<p style="color:var(--mute);max-width:56ch">Optional. Compare the SHA-256 of the file you downloaded with this value for the current alpha.</p>
<dl class="facts"><dt>Version</dt><dd>1.4.10 alpha 9 (code 20)</dd><dt>Size</dt><dd>54,314,783 bytes</dd><dt>SHA-256</dt><dd>520ea5b696fa977751d7fa9397f9fbf1228738f17c6931b4839fbf97322ffc7d</dd></dl>
<details style="margin-top:26px"><summary>How do I check it?</summary><p>On Windows, open PowerShell and run Get-FileHash on the file. On Android, use a file manager that shows checksums.</p></details>
<details><summary>Is this safe?</summary><p>Do not turn off any device security protection. If Android asks to scan the app with Play Protect, you can allow it.</p></details>
<details><summary>Testnet rewards</summary><p>Rewards in this alpha use the CKB testnet and carry no real-world monetary value.</p></details></div></div></div>
</main>${foot}${tail()}`);

// ---------- LIVE SPACE (existing web account functionality, unchanged markup and script) ----------
const legacy = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'public', 'index.html'), 'utf8');
const space = legacy.slice(legacy.indexOf('<section class="section" id="walk-space">'), legacy.indexOf('<section class="section"><div class="section-head"><div><div class="eyebrow">CLEAR BY DESIGN'));
out('space.html', head('Live Walk space', 'Sign in to see live challenges and communities in Walk.', '<link rel="stylesheet" href="legacy.css"><script src="/assets/walk-web.js" defer></script>') + `<body>${nav(false)}
<main id="main" class="legacy"><section class="page-hero"><div class="wrap"><h1 class="disp">Your Walk space.</h1><p>Sign in on the web to see live challenges and communities. Steps themselves come from the Android app.</p></div></section>
<div class="wrap" style="padding-bottom:100px">${space.replace('<section class="section" id="walk-space">', '<section id="walk-space">').replace(/<div class="section-head">[\s\S]*?<\/p><\/div>\s*(?=<div class="tester-layout">)/,'')}</div></main>${foot}${tail()}`);
console.log('built');
