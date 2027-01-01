"""Isolated loopback integration test. Only generated identities, fake microphones
and an in-memory broadcast bus. No auth, external ICE servers or production data."""
from playwright.async_api import async_playwright
from pathlib import Path
import asyncio,re,os
base=Path(os.getenv("WEB_DIR","public"))
n=int(os.getenv('PARTICIPANTS','15'))
body=re.sub(r'<script.*?</script>|<link[^>]+>|<meta[^>]+>|<video.*?</video>', '',(base/'index.html').read_text(),flags=re.S)
setup="""
const $=id=>document.getElementById(id),el=(tag,s,c)=>{const e=document.createElement(tag);e.textContent=s||'';e.className=c||'';return e};
let me={user_id:'u'+location.pathname.slice(1)},peer=null,ringer=null,closingSession=false;
let names=Object.fromEntries(Array.from({length:30},(_,i)=>['u'+i,'test'+i]));
let sent=0,errors=0,issues=0;
const reportAsync=e=>{errors++;console.log('diagnostic',e?.name||'event')},say=msg=>{if(msg.startsWith('تعذّر إعداد الاتصال'))issues++;if(!call)console.log('diagnostic',msg)};
const room={send:async()=>'ok'},notify=async()=>{};
const db={realtime:{setAuth:async()=>{}},channel(key){
 const bus=new BroadcastChannel(key),callbacks={};
 bus.onmessage=({data})=>setTimeout(()=>callbacks[data.event]?.(data),key.startsWith('ink:')?60:10);
 return {bus,state:'joined',on(_,o,f){callbacks[o.event]=f;return this},subscribe(f){queueMicrotask(()=>f('SUBSCRIBED'));return this},async send(e){sent++;bus.postMessage(JSON.parse(JSON.stringify(e)));return 'ok'}}
},async removeChannel(c){c.bus.close()}};
"""
stats="""async()=>{
 const peers=Object.values(call.peers);
 const values=await Promise.all(peers.map(async p=>{
   let count=0;const pc=p.pc;
   (await pc.getStats()).forEach(s=>{if(s.type==='inbound-rtp'&&s.kind==='audio')count+=s.packetsReceived||0});
   const growing=count>(p.__lastPacketCount||0);p.__lastPacketCount=count;
   return [+(pc.signalingState==='stable'&&!!pc.remoteDescription),+(pc.connectionState==='connected'),+(growing),count];
 }));
 return [...[0,1,2,3].map(i=>values.reduce((t,v)=>t+v[i],0)),sent,errors,issues]
}"""
async def draw_all(ps):
 import statistics
 async def prepare(p):
  await p.add_script_tag(path=str(base/'atlas.js'))
  await p.add_script_tag(path='qa/frame431.js')
  x,y=await p.evaluate('pick')
  await p.mouse.move(x,y)
 await asyncio.gather(*(prepare(p) for p in ps))
 await asyncio.sleep(2)
 for test in range(3):
  async def runpen(p):
   await p.mouse.down()
   await p.evaluate('stroke()')
   await p.mouse.up()
  await asyncio.gather(*(runpen(p) for p in ps))
  await asyncio.sleep(2.4)
  samples=await asyncio.gather(*(p.evaluate('readInk()') for p in ps))
  starts={s['uid']:s['start'] for s in samples}
  times=[]
  for s in samples:
   assert len(s['strokes'])==len(ps)*(test+1)
   for author,id,points,shown in s['strokes']:
    assert points==shown and len(points.split())>=90,(author,s['uid'],len(points.split()),len((shown or '').split()))
    if author!=s['uid'] and s['first'][id]>=starts[author]:
     times.append(s['first'][id]-starts[author])
  assert len(times)==len(ps)*(len(ps)-1),len(times)
  print('Round, remote pairs, median, p95 ms and identical coordinates',test+1,len(times),round(statistics.median(times)),round(sorted(times)[int(.95*len(times))]),flush=True)
 assert all(await asyncio.gather(*(p.evaluate("pause()") for p in ps)))
 # Resume on just one client, relying only on durable storage for catch-up.
 p=ps[-1]
 await p.evaluate('resumeBoard()')
 await asyncio.sleep(1.5)
 restored=await p.evaluate('readInk()')
 assert len(restored['strokes'])==len(ps)*3
 assert all(points==shown for _,_,points,shown in restored['strokes'])
 print('PASS live mode paused and rejoined, full restored stroke count',len(restored['strokes']),flush=True)
 await asyncio.gather(*(p.evaluate('dropBoard()') for p in ps))

async def run():
 async with async_playwright() as pw:
  async def launch():return await pw.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-dev-shm-usage','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--disable-backgrounding-occluded-windows'])
  browsers=await asyncio.gather(*(launch() for _ in range(3 if n>15 else 2)))
  contexts=[await b.new_context(service_workers='block') for b in browsers]
  import websockets,json
  clients=set()
  async def relay(ws):
   clients.add(ws)
   try:
    async for msg in ws:
     websockets.broadcast(clients-{ws},msg)
   finally:clients.discard(ws)
  from http import HTTPStatus
  def serve_test(conn,request):
   if request.headers.get('Upgrade','').lower()=='websocket':return None
   doc=conn.respond(HTTPStatus.OK,body if request.path[1:].isdigit() else '')
   del doc.headers["Content-Type"]
   doc.headers["Content-Type"]="text/html; charset=utf-8"
   return doc
  server=await websockets.serve(relay,'127.0.0.1',0,compression=None,process_request=serve_test)
  port=server.sockets[0].getsockname()[1]
  origin='http://127.0.0.1:'+str(port)+'/'
  # One relay per browser, native origin-wide BroadcastChannels within it.
  for context in contexts:
   bridge=await context.new_page()
   await bridge.goto(origin+'999')
   await bridge.evaluate("""port=>new Promise((resolve,reject)=>{
    const sock=new WebSocket('ws://127.0.0.1:'+port);
    sock.onopen=()=>resolve(true);sock.onerror=()=>reject(Error('loopback transport'));setTimeout(()=>reject(Error('bus timeout')),8000);
    const channels=new Map();
    for(const k of ['synthetic-frame','call:clan','ink:group:v1']){
      const c=new BroadcastChannel(k);
      channels.set(k,c);c.onmessage=e=>sock.send(JSON.stringify([k,e.data]));
    }
    sock.onmessage=e=>{const [k,data]=JSON.parse(e.data);channels.get(k).postMessage(data)};
   })""",port)
  errors=[]
  async def page(i):
   p=await contexts[i%len(contexts)].new_page()
   p.on('console',lambda e:print(e.text,flush=True) if e.text.startswith("diagnostic") or e.type=="error" else None)
   p.on('pageerror',lambda e:errors.append(str(e)[:65]))
   await p.goto(origin+str(i))
   await p.add_script_tag(content=setup+';window.size='+str(n))
   for filename in ['runtime','topics','voice','call']:
    await p.add_script_tag(path=str(base/(filename+'.js')))
   await p.evaluate("()=>{ICE.iceServers=[];voicePrefs.mode='open';navigator.mediaDevices.getUserMedia=async()=>{const a=new AudioContext(),o=a.createOscillator(),g=a.createGain(),m=a.createMediaStreamDestination();o.connect(g);g.gain.value=0.04;g.connect(m);o.start();await a.resume();window.testSource=a;return m.stream}}")
   return p
  ps=[]
  for i in range(0,n,3):ps.extend(await asyncio.gather(*(page(j) for j in range(i,min(i+3,n)))))
  print("pages ready",len(ps),flush=True)
  if os.getenv("AUDIO"):
   import time
   t=time.monotonic()
   for i in range(0,n,2):
    await asyncio.gather(*(p.evaluate("joinCall()") for p in ps[i:i+2]));await asyncio.sleep(.65)
   async def counts():
    arr=await asyncio.gather(*(p.evaluate(stats) for p in ps))
    return [sum(row) for row in zip(*arr)]
   target=n*(n-1)
   for j in range(38):
    await asyncio.sleep(1)
    a=await counts()
    if j%4==0:print("audio",round(time.monotonic()-t,2),a,flush=True)
    if a[1]==a[2]==target:break
   print("start",round(time.monotonic()-t,2),a,flush=True)
  print('Testing',n,'participants',flush=True)
  await draw_all(ps)
  if os.getenv("AUDIO"):
   for j in range(12):
    b=await counts()
    if b[1]==b[2]==target:break
    print("settling",b,flush=True);await asyncio.sleep(1)
   print("end",b,flush=True)
   assert b[1]==b[2]==target and not b[5] and not b[6]
   await asyncio.gather(*(p.evaluate("hangUp()") for p in ps))
  assert not errors,errors[:2]
  await asyncio.gather(*(b.close() for b in browsers));server.close()
  print('PASS concurrent planning',n)
asyncio.run(asyncio.wait_for(run(),200))
