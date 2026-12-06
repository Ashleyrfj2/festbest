import http from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './lib/store.mjs';
const root=dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT||4173);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
const dir=resolve(root,'data');mkdirSync(dir,{recursive:true});
const store=openStore(resolve(dir,'festbest.sqlite'));
const assets=new Map([
  ['/', ['public/index.html','text/html; charset=utf-8']],
  ['/app.mjs',['public/app.mjs','text/javascript; charset=utf-8']],
  ['/styles.css',['public/styles.css','text/css; charset=utf-8']],
  ['/lib/domain.mjs',['lib/domain.mjs','text/javascript; charset=utf-8']]
]);
function send(res,status,data,contentType='application/json; charset=utf-8'){
  res.writeHead(status,{'Content-Type':contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
  res.end(contentType.startsWith('application/json')?JSON.stringify(data):data);
}
async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw Error('JSON required');
  let chunks=[],size=0;
  for await(const chunk of req){size+=chunk.length;if(size>128*1024)throw Error('Request is too large');chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('Invalid JSON');}
}
const server=http.createServer(async(req,res)=>{
  const permitted=['127.0.0.1:'+port,'localhost:'+port];
  if(!permitted.includes(req.headers.host)){send(res,403,{error:'Local host required'});return;}
  const origin=req.headers.origin;
  if(origin&&!permitted.some(h=>origin==='http://'+h)){send(res,403,{error:'Cross-origin access denied'});return;}
  try{
    const url=new URL(req.url,'http://127.0.0.1:'+port);
    const method=req.method;
    const asset=assets.get(url.pathname);
    if(method==='GET'&&asset){send(res,200,readFileSync(resolve(root,asset[0])),asset[1]);return;}
    const parts=url.pathname.split('/').filter(Boolean);
    if(parts[0]!=='api'||parts[1]!=='trips'){send(res,404,{error:'Not found'});return;}
    if(parts.length===2){
      if(method==='GET'){send(res,200,store.listTrips());return;}
      if(method==='POST'){send(res,201,store.createTrip(await body(req)));return;}
    }
    const id=parts[2];
    if(parts.length===3){
      if(method==='GET'){send(res,200,store.getTrip(id));return;}
      if(method==='PUT'){send(res,200,store.updateTrip(id,await body(req)));return;}
      if(method==='DELETE'){await body(req);store.deleteTrip(id);send(res,200,{ok:true});return;}
    }
    if(parts[3]==='records'){
      const kind=parts[4],recordId=parts[5];
      if(parts.length===5&&method==='POST'){send(res,201,store.saveRecord(id,kind,await body(req)));return;}
      if(parts.length===6&&method==='PUT'){send(res,200,store.saveRecord(id,kind,await body(req),recordId));return;}
      if(parts.length===6&&method==='DELETE'){await body(req);store.deleteRecord(id,kind,recordId);send(res,200,{ok:true});return;}
    }
    send(res,404,{error:'Not found'});
  }catch(e){send(res,400,{error:e.message||'Request failed'});}
});
server.listen(port,'127.0.0.1',()=>console.log('FestBest: http://127.0.0.1:'+port));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{store.close();process.exit(0);}));
