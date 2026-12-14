(()=>{const r=matchMedia('(prefers-reduced-motion:reduce)').matches;
const els=[...document.querySelectorAll('.reveal')];
if(r||!('IntersectionObserver'in window)){els.forEach(e=>e.classList.add('in'))}else{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15});els.forEach(e=>io.observe(e))}
// Parallax: each [data-px] element drifts by (distance of its section from the viewport centre) x factor, capped at 60px.
const px=[...document.querySelectorAll('[data-px]')];
if(!r&&px.length){let t=0;const f=()=>{t=0;px.forEach(e=>{const host=e.parentElement.getBoundingClientRect();if(host.bottom<-100||host.top>innerHeight+100)return;const off=(host.top+host.height/2)-innerHeight/2;const v=Math.max(-60,Math.min(60,off*parseFloat(e.dataset.px)));e.style.setProperty('--py',v.toFixed(1)+'px')})};addEventListener('scroll',()=>{if(!t)t=requestAnimationFrame(f)},{passive:true});addEventListener('resize',f);f()}})();
