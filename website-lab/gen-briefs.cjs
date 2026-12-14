const fs=require('fs');
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const cr=(a,b)=>{const x=lum(a),y=lum(b);return ((Math.max(x,y)+.05)/(Math.min(x,y)+.05)).toFixed(1)};
const D={
a:{name:'A · Sports editorial',tag:'The city is your track.',line:'Walk turns every day’s steps into goals, streaks and challenges you take on with friends.',
 head:'Archivo (width axis 62%, weight 800, uppercase)',headCss:'font-family:Archivo;font-stretch:62%;font-weight:800;text-transform:uppercase;letter-spacing:-.005em',headSample:'The city is your track.',
 body:'Hanken Grotesk 400 / 600',bg:'#0b0e0c',fg:'#efede4',
 pal:[['Ink','#0b0e0c','Primary surface, 60%'],['Bone','#efede4','Text and light moments'],['Forest','#123629','Product showcase surface'],['Lime','#d8f37a','Single accent: one word, one button']],
 photos:['blur-bw','runners-bw','blur-city','legs-macro','golden-run','red-track'],
 why:['A single athlete in profile, full-height, motion-blurred black and white: the movement is the subject, the phone is a supporting object.','Condensed uppercase display type gives sportswear-campaign force at a size that still fits a 390 px phone without shrinking.','Lime is limited to one word and one button, so it reads as a signal instead of decoration.','Phone is rotated and cropped by the hero edge, then parallaxes slowly; the showcase shows two devices on an overhead track image zoomed so no brand marks show.'],
 risk:'Closest to existing sportswear language (dark, condensed, uppercase). It is energetic but says least about friends and communities. Needs original photography with Walk’s own clothing and cast to feel ownable.'},
b:{name:'B · Premium lifestyle',tag:'Walk first. The rest follows.',line:'A quiet, daily app for the walking you already do. Set your own goal, watch the week fill in, and bring a few people along.',
 head:'Instrument Serif (regular and italic)',headCss:'font-family:"Instrument Serif";font-weight:400;letter-spacing:-.015em',headSample:'Walk first. <i>The rest</i> follows.',
 body:'Hanken Grotesk 400 / 600',bg:'#efe8dc',fg:'#1c2a23',
 pal:[['Bone','#efe8dc','Primary surface'],['Forest','#153d30','Headlines, product showcase'],['Ink','#1c2a23','Body text'],['Clay','#a85a3a','Italic emphasis only; no lime in this direction']],
 photos:['joy-woman','terracotta','golden-run','group-stretch','blur-city','lagos-street'],
 why:['Arched photo crop and serif display create calm authority; the headline is the largest thing but never shouts.','The phone overlaps the arch edge at a slight tilt, like an object placed on a table next to a photograph.','Lime is removed on purpose. Forest, bone and one clay accent make Walk’s palette feel mature rather than app-store bright.','The showcase pairs a saturated terracotta portrait with two upright devices on forest: the only strong colour is the human.'],
 risk:'The most refined and most distinct, but quiet: it sells a habit, not a movement. Weakest on communities and sponsors unless later sections carry social proof we do not yet have (none is invented here).'},
c:{name:'C · Social movement',tag:'Walk with your people.',line:'Walk is the daily-steps app for friends, communities and teams. Set a goal together and watch everyone get there.',
 head:'Bricolage Grotesque (weight 800, optical size 96)',headCss:'font-family:"Bricolage Grotesque";font-weight:800;letter-spacing:-.028em',headSample:'Walk with your people.',
 body:'Hanken Grotesk 400 / 700',bg:'#f3f1e8',fg:'#10201a',
 pal:[['Paper','#f3f1e8','Primary surface'],['Ink','#10201a','Text'],['Forest','#143a2c','Headline second line, showcase'],['Lime','#d3ee73','Highlighter only, never a fill']],
 photos:['group-run','boy-run','lagos-street','group-stretch','golden-run','blur-city'],
 why:['An uneven photo mosaic puts groups, a candid Lagos street moment and an aerial city in one frame: belonging first, product second.','Three scenes (Friends, Communities, Sponsors) double as the secondary conversion paths for organisers and sponsors.','The headline type has a little character without becoming display for its own sake, and holds at 390 px.','The showcase builds a layered stage from two photographs and one tilted device.'],
 risk:'Closest to the product’s real value. The photographs need work: the African presence is strongest in the street scenes, and we still lack a group of Walk members walking together. Mosaic layout needs care to avoid looking crowded.'}
};
const page=(k)=>{const d=D[k];
const sw=d.pal.map(([n,h,u])=>`<div class="sw"><i style="background:${h}"></i><b>${n}</b><code>${h}</code><span>${u}</span></div>`).join('');
const ph=d.photos.map(p=>`<img src="../photos/${p}.webp" alt="" loading="lazy">`).join('');
const pairs=[[d.fg,d.bg,'Body text on surface']].concat(d.pal.slice(1).map(([n,h])=>[h,d.bg,n+' on surface'])).map(([f,b,l])=>`<tr><td>${l}</td><td><code>${f} / ${b}</code></td><td>${cr(f,b)}:1</td></tr>`).join('');
return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Walk — Direction ${d.name} · brief</title><link rel="stylesheet" href="../shared.css"><style>
body{font:400 16px/1.55 "Hanken Grotesk",sans-serif;background:#f6f5f0;color:#16221c;padding:clamp(20px,4vw,56px);max-width:1200px;margin:auto}
h1{font:800 14px/1 "Hanken Grotesk";letter-spacing:.14em;text-transform:uppercase;color:#5b6a62}
h2{font:700 13px/1 "Hanken Grotesk";letter-spacing:.14em;text-transform:uppercase;color:#5b6a62;margin:46px 0 16px}
.hero-line{font-size:clamp(34px,5vw,64px);line-height:1;margin:14px 0 10px;${d.headCss}}
.mood{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.mood img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:6px}
.sws{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.sw{display:grid;gap:4px}.sw i{height:84px;border-radius:8px;border:1px solid #0001}.sw code{font-size:13px}.sw span{font-size:13px;color:#5b6a62}
.spec{background:${d.bg};color:${d.fg};padding:28px;border-radius:10px}
table{border-collapse:collapse;width:100%;font-size:14px}td{padding:7px 10px 7px 0;border-bottom:1px solid #0001}
ul{padding-left:20px}li{margin:6px 0}
.links a{margin-right:18px;font-weight:700}
@media(max-width:700px){.mood{grid-template-columns:repeat(3,1fr)}.sws{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<h1>Direction ${d.name}</h1>
<div class="hero-line">${d.headSample}</div><p style="max-width:56ch;font-size:18px">${d.line}</p>
<p class="links"><a href="index.html">Open working page →</a><a href="../index.html">All directions</a></p>
<h2>Mood board (candidate stock photography, Unsplash licence)</h2><div class="mood">${ph}</div>
<h2>Colour system</h2><div class="sws">${sw}</div>
<h2>Contrast (WCAG ratios, computed)</h2><table>${pairs}</table>
<h2>Typography</h2><div class="spec"><div style="${d.headCss};font-size:46px;line-height:1">${d.headSample}</div><p style="margin-top:14px;font-size:17px;max-width:46ch">${d.line}</p></div>
<p style="margin-top:10px">Display: ${d.head}. Text: ${d.body}. All typefaces are SIL Open Font License (free for commercial use) and are self-hosted as latin-subset WOFF2.</p>
<h2>Brand message</h2><p style="font-size:20px;max-width:46ch">“${d.tag}”</p>
<h2>Creative decisions</h2><ul>${d.why.map(x=>`<li>${x}</li>`).join('')}</ul>
<h2>Honest weakness</h2><p style="max-width:62ch">${d.risk}</p>
</body></html>`};
for(const k of ['a','b','c']) fs.writeFileSync(k+'/brief.html',page(k));
const hub=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Walk website — three creative directions</title><style>
body{margin:0;font:400 16px/1.55 "Hanken Grotesk",system-ui,sans-serif;background:#f6f5f0;color:#16221c;padding:clamp(20px,4vw,56px)}
@font-face{font-family:"Hanken Grotesk";src:url(fonts/HankenGrotesk.woff2) format("woff2");font-weight:300 800}
h1{font-size:clamp(28px,4vw,48px);line-height:1.05;margin:0 0 8px}p{max-width:64ch}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:32px}
.card{background:#fff;border:1px solid #0001;border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.card .t{display:flex;gap:8px;padding:12px;background:#eee}.card .t img{width:50%;border-radius:6px;object-fit:cover;object-position:top}
.card div.b{padding:16px 18px 22px}.card h2{margin:0;font-size:22px}.card q{display:block;margin:6px 0 10px;color:#3d4c44}.card a{display:inline-block;margin:4px 14px 0 0;font-weight:700}
@media(max-width:900px){.grid{grid-template-columns:1fr}}</style></head><body>
<h1>Walk website: three creative directions</h1><p>Working HTML and CSS, real application screenshots, licensed stock photography as placeholders. Nothing here is deployed. Each direction has a live page and a brief (mood board, colour and type system, message, decisions, honest weakness).</p>
<div class="grid">${['a','b','c'].map(k=>`<div class="card"><div class="t"><img src="shots-out/${k}-desktop.png" alt=""><img src="shots-out/${k}-mobile.png" alt=""></div><div class="b"><h2>${D[k].name}</h2><q>${D[k].tag}</q><a href="${k}/index.html">Live page</a><a href="${k}/brief.html">Brief</a></div></div>`).join('')}</div>
<p style="margin-top:34px"><a href="RESEARCH.md">Research notes</a> · <a href="ASSET-PLAN.md">Asset plan</a> · <a href="photos/CREDITS.md">Photo credits</a></p></body></html>`;
fs.writeFileSync('index.html',hub);
