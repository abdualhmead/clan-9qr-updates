import fs from 'node:fs';
import {createHash,verify} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const keys=['MCowBQYDK2VwAyEANafDnTsOJAvLvmfGNIhHhf+ARQ0i4pRAqmLlQRJm6ls=','MCowBQYDK2VwAyEAY6f5Y6BbXCe/hgh90lbxpVkP1+ZVOH1sWJAPoTbwGr0='];
const hash=b=>createHash('sha256').update(b).digest('hex');
const envelope=JSON.parse(fs.readFileSync('manifest.json'));
const body=Buffer.from(envelope.signed,'base64');
assert(keys.some(k=>verify(null,body,{key:Buffer.from(k,'base64'),type:'spki',format:'der'},Buffer.from(envelope.signature,'base64'))),'Signature rejected');
const m=JSON.parse(body);
assert.equal(m.format,1);
assert.match(m.version,/^\d{1,6}\.\d{1,6}\.\d{1,6}$/);
assert.equal(m.package,'CLAN-9QR-'+m.version+'.json.gz');
assert(!fs.lstatSync(m.package).isSymbolicLink());
const raw=fs.readFileSync(m.package);
assert.equal(hash(raw),m.sha256);
assert.equal(raw.length,m.size);
const {files}=JSON.parse(gunzipSync(raw,{maxOutputLength:96*1024**2}));
const expected=new Map(m.files.map(f=>[f.path,f]));
assert.equal(expected.size,m.files.length);
const web=new Map();
for(const file of files){
 const spec=expected.get(file.path),b=Buffer.from(file.data,'base64');
 assert(spec && spec.size===b.length && spec.sha256===hash(b),'Bad file '+file.path);
 expected.delete(file.path);
 if(!file.path.startsWith('beta/')||file.path==='beta/netlify.toml')continue;
 const n=file.path.slice(5);
 assert(n==='_headers'||/^[a-zA-Z0-9][a-zA-Z0-9_.-]*\.(js|html|webmanifest|txt|css|png|mp3|mp4|webp|svg|woff2)$/.test(n));
 assert(!b.includes('PRIVATE KEY-----') && !/sb_secret_[A-Za-z0-9_-]{12,}/.test(b.toString('latin1')) && b.length<=25*1024**2);
 web.set(n,b);
}
assert.equal(expected.size,0);
for(const n of ['index.html','app.js','ux.js','version.txt','manifest.webmanifest','_headers','sw.js'])assert(web.has(n),n);
assert.equal(web.get('version.txt').toString().trim(),m.version);
assert(web.get('index.html').includes('CLAN 9QR | '+m.version+'<'));
assert(web.get('ux.js').includes('UPDATE_VERSION="'+m.version+'"'));
assert.equal(JSON.parse(web.get('manifest.webmanifest')).name,'CLAN 9QR '+m.version);
web.set('_headers',Buffer.concat([web.get('_headers'),Buffer.from('\n/\n  Cache-Control: no-cache\n/version.txt\n  Cache-Control: no-store\n/manifest.webmanifest\n  Cache-Control: no-cache\n')]));
const mode=process.argv[2]||'build';
if(mode==='build'){
 fs.mkdirSync('public');
 for(const [name,b] of web)fs.writeFileSync('public/'+name,b,{flag:'wx'});
}else{
 const base=mode==='feed'?'https://raw.githubusercontent.com/abdualhmead/clan-9qr-updates/channel-v4/':'https://clan-9qr.pages.dev/';
 async function get(n){
  const r=await fetch(base+n+'?verify='+Date.now(),{redirect:'error',signal:AbortSignal.timeout(45000)});
  assert.equal(r.status,200,n);
  if(!n)assert(r.headers.get('content-security-policy')?.includes("default-src 'none'"));
  return Buffer.from(await r.arrayBuffer());
 }
 if(mode==='feed'){
  const target=fs.readFileSync('manifest.json');
  for(let attempt=0;attempt<23;attempt++){
    if((await get('manifest.json')).equals(target))break;
    assert(attempt<22,'Channel manifest mismatch after retries');
    await new Promise(resolve=>setTimeout(resolve,15000));
  }
  assert.equal(hash(await get(m.package)),m.sha256);
 }else{
  for(const [n,b] of web)if(n!=='_headers')assert((await get(n==='index.html'?'':n)).equals(b),n);
 }
}
console.log('PASS',mode,m.version,web.size,'web files including headers');
