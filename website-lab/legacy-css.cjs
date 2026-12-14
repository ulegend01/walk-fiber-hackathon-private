const fs=require('fs');const h=fs.readFileSync('../backend/public/index.html','utf8');
const css=h.match(/<style>\s*([\s\S]*?)<\/style>/)[1];
// tokenise top-level rules
let i=0,out=[],depth=0,start=0;
for(let k=0;k<css.length;k++){const c=css[k];if(c=='{')depth++;if(c=='}'){depth--;if(depth==0){out.push(css.slice(start,k+1).trim());start=k+1}}}
const skip=/^(:root|\*|html|body|a\b|nav|\.nav|\.mark|\.status|\.dot|\.hero|\.phone|\.avatar|\.promise|\.actions|\.principle|\.number|\.section-head|\.section\b|\.privacy|\.shots|footer|\.steps\b|\.goal|\.track|\.fill|\.week|\.bar|h1|\.eyebrow)/;
const keep=[];const tx=(sel)=>sel.split(',').map(s=>s.trim()).map(s=>'.legacy '+s).join(',');
for(const r of out){const b=r.indexOf('{');const sel=r.slice(0,b).trim();
 if(sel.startsWith('@media')){const inner=r.slice(b+1,-1);const parts=[];let d=0,s=0;for(let k=0;k<inner.length;k++){if(inner[k]=='{')d++;if(inner[k]=='}'){d--;if(!d){parts.push(inner.slice(s,k+1).trim());s=k+1}}}
  const kp=parts.filter(p=>!skip.test(p.split('{')[0].trim())).map(p=>{const bb=p.indexOf('{');return tx(p.slice(0,bb))+p.slice(bb)});if(kp.length)keep.push(sel+'{'+kp.join('')+'}');continue}
 if(skip.test(sel))continue;keep.push(tx(sel)+r.slice(b))}
fs.writeFileSync('site/legacy.css',"/* Existing live-space styles, scoped under .legacy so the new design is not affected. Extracted from backend/public/index.html. */\n"+keep.join('\n')+'\n');
console.log(out.length,keep.length);
