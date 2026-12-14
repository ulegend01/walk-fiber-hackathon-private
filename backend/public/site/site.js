(()=>{
const rm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const nav=document.getElementById('nav');
const hero=document.querySelector('.hero');
// nav: transparent over the dark hero, solid after
if(nav&&hero){const f=()=>{const past=scrollY>hero.offsetHeight-90;nav.classList.toggle('solid',past);nav.classList.toggle('on-dark',!past)};addEventListener('scroll',f,{passive:true});f()}
const btn=document.querySelector('.menu-btn'),menu=document.getElementById('menu');
if(btn&&menu){btn.addEventListener('click',()=>{const o=menu.classList.toggle('open');btn.setAttribute('aria-expanded',o);if(nav.classList.contains('on-dark'))nav.classList.toggle('solid',o)});menu.addEventListener('click',e=>{if(e.target.closest('a'))menu.classList.remove('open')})}
// reveal
const rv=[...document.querySelectorAll('.reveal')];
if(rm||!('IntersectionObserver'in window))rv.forEach(e=>e.classList.add('in'));else{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.12});rv.forEach(e=>io.observe(e))}
// hero phone parallax (small, capped)
const px=document.querySelector('[data-px]');
if(px&&!rm){let t=0;addEventListener('scroll',()=>{if(t)return;t=requestAnimationFrame(()=>{t=0;if(scrollY<innerHeight*1.2)px.style.setProperty('--py',Math.min(60,scrollY*parseFloat(px.dataset.px)*-1).toFixed(1)+'px')})},{passive:true})}
// sticky demo: swap the screen as each step crosses the middle of the viewport
const steps=[...document.querySelectorAll('.step')],shots=[...document.querySelectorAll('#demo-device img')];
if(steps.length){let cur=-1,t=0;const pick=()=>{t=0;const mid=innerHeight/2;let best=0,bd=1e9;steps.forEach((el,i)=>{const r=el.getBoundingClientRect();const d=Math.abs(r.top+r.height/2-mid);if(d<bd){bd=d;best=i}});if(best!==cur){cur=best;steps.forEach((el,i)=>el.classList.toggle('active',i===best));shots.forEach((im,i)=>im.style.opacity=i===best?1:0)}};addEventListener('scroll',()=>{if(!t)t=requestAnimationFrame(pick)},{passive:true});addEventListener('resize',pick);pick()}
// Live public challenges (read-only, existing public endpoint). Markup is unchanged from the approved design.
// Only joinable states are shown (open, upcoming); full, completed, cancelled and closed never are. Refreshed every 60 s while the tab is
// visible and on tab return. During a backend outage the last good list is kept but re-filtered against today's date every tick, so a challenge
// that ended meanwhile disappears; after 15 minutes without a successful refresh the cards are replaced by the plain 'could not be loaded' note.
const box=document.getElementById('cards');
if(box){let list=null,at=0,shown='',busy=false;const STALE=15*60*1000;
 const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
 const fmt=n=>Number(n).toLocaleString('en');
 const date=s=>new Date(s+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});
 const note=t=>'<p class="note" id="cards-state">'+t+'</p>';
 const render=()=>{let html;
  if(list===null||Date.now()-at>STALE)html=note('Live challenges could not be loaded just now.');
  else{const today=new Date().toISOString().slice(0,10);
   const vis=list.filter(c=>['open','upcoming'].includes(c.lifecycle&&c.lifecycle.state)&&!c.closed&&String(c.endsOn)>=today).slice(0,6);
   html=!vis.length?note('No public challenges are open right now. Start one in the app.'):vis.map(c=>{const ck=Number(c.rewardPerUser||0)/1e8;
    return `<a class="chal" href="/c/${esc(c.id)}"><b>${esc(c.title)}</b><span>${fmt(c.targetSteps)} steps · ${date(c.startsOn)} to ${date(c.endsOn)}</span><span>${ck>0?'Testnet reward up to '+ck+' CKB':'No reward, just the walk'}${c.placesLeft!=null?' · '+c.placesLeft+' places left':''}</span><i>View challenge →</i></a>`}).join('')}
  if(html!==shown){shown=html;box.innerHTML=html}};
 const load=()=>{if(busy)return;busy=true;fetch('/v1/public/campaigns',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(d=>{list=Array.isArray(d.campaigns)?d.campaigns:[];at=Date.now()}).catch(()=>{}).finally(()=>{busy=false;render()})};
 load();setInterval(()=>{if(!document.hidden){render();load()}},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})}
})();
