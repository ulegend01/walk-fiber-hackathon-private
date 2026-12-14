// Local preview only. Static files with clean URLs. Proxies ONE read-only call (public campaign list) to the local API;
// stubs download links so previewing never writes to live analytics; everything else under /v1 is refused.
const http=require('http'),fs=require('fs'),path=require('path');
const types={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
http.createServer((q,r)=>{
 const u=new URL(q.url,'http://x');let p=u.pathname;
 if(p==='/v1/public/campaigns'&&q.method==='GET'){http.get('http://127.0.0.1:8787'+p,x=>{r.writeHead(x.statusCode,{'content-type':'application/json'});x.pipe(r)}).on('error',()=>{r.writeHead(502);r.end('{}')});return}
 if(p==='/assets/walk-web.js'){r.writeHead(200,{'content-type':'text/javascript'});return fs.createReadStream(path.join(__dirname,'..','..','backend','public','app.js')).pipe(r)}
 if(p==='/go/drive'||p==='/download/android'||p==='/health'||p.startsWith('/c/')){r.writeHead(200,{'content-type':'text/plain'});return r.end('Preview stub: '+p+' is served by the real Walk API.')}
 if(p.startsWith('/v1/')){r.writeHead(503,{'content-type':'application/json'});return r.end('{"error":"Preview has no API."}')}
 if(p==='/')p='/index.html';else if(!path.extname(p))p+='.html';
 const f=path.join(__dirname,p);if(!f.startsWith(__dirname)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('not found')}
 r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-cache'});fs.createReadStream(f).pipe(r)
}).listen(8900,'127.0.0.1');
