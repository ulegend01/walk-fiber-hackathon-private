// Copies the built website into backend/public/site (what the API serves). Only runtime files; sources stay in website-lab/site.
const fs=require('fs'),path=require('path');
const src=__dirname,dst=path.resolve(__dirname,'..','..','backend','public','site');
fs.rmSync(dst,{recursive:true,force:true});fs.mkdirSync(dst,{recursive:true});
const files=['index.html','organize.html','sponsors.html','install.html','space.html','site.css','legacy.css','site.js'];
for(const f of files)fs.copyFileSync(path.join(src,f),path.join(dst,f));
const used=new Set([...files.filter(f=>f.endsWith('.html')||f.endsWith('.css')||f==='site.js').flatMap(f=>[...fs.readFileSync(path.join(src,f),'utf8').matchAll(/(?:img|fonts)\/[A-Za-z0-9._-]+\.(?:webp|jpg|woff2)/g)].map(m=>m[0]))]);
for(const u of used){fs.mkdirSync(path.dirname(path.join(dst,u)),{recursive:true});fs.copyFileSync(path.join(src,u),path.join(dst,u))}
console.log('published',files.length,'pages/styles and',used.size,'assets to',dst);
