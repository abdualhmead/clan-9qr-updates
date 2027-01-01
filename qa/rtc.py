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
let names=Object.fromEntries(Array.from({length:15},(_,i)=>['u'+i,'test'+i]));
let sent=0,errors=0,issues=0;
const reportAsync=e=>{errors++;console.log('diagnostic',e?.name||'event')},say=msg=>{if(msg.startsWith('تعذّر إعداد الاتصال'))issues++};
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
  await p.add_script_tag(path='qa/board-fixture.js')
  x,y=await p.evaluate('pick')
  await p.mouse.move(x,y)
 await asyncio.gather(*(prepare(p) for p in ps))
 await asyncio.sleep(7)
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
    assert points==shown and len(points.split())>=90
    if author!=s['uid'] and s['first'][id]>=starts[author]:
     times.append(s['first'][id]-starts[author])
  assert len(times)==len(ps)*(len(ps)-1),len(times)
  print('Round, remote pairs, median, p95 ms and identical coordinates',test+1,len(times),round(statistics.median(times)),round(sorted(times)[int(.95*len(times))]),flush=True)
 await asyncio.gather(*(p.evaluate('dropBoard()') for p in ps))

async def run():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/google-chrome'),args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-dev-shm-usage'])
  context=await browser.new_context(service_workers='block')
  await context.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body=body) if r.request.resource_type=='document' and r.request.url.startswith("http://localhost/") else r.abort())
  errors=[]
  async def page(i):
   p=await context.new_page()
   p.on('console',lambda e:print(e.text,flush=True) if e.text.startswith("diagnostic") else None)
   p.on('pageerror',lambda e:errors.append(str(e)[:65]))
   await p.goto('http://localhost/'+str(i))
   await p.add_script_tag(content=setup)
   for filename in ['runtime','topics','voice','call']:
    await p.add_script_tag(path=str(base/(filename+'.js')))
   await p.evaluate("()=>{ICE.iceServers=[];voicePrefs.mode='open'}")
   return p
  ps=[]
  for i in range(0,n,3):ps.extend(await asyncio.gather(*(page(j) for j in range(i,min(i+3,n)))))
  for p in ps:
   assert await p.evaluate("async()=>{await joinCall();return !!call?.capture?.stream?.active}"),errors[:2]
   await asyncio.sleep(.34)
  async def sample():
   r=list(map(sum,zip(*(await asyncio.gather(*(p.evaluate(stats) for p in ps))))))
   print('SDP,connected,active inbound audio,packets,signals,internal errors,negotiation errors',r,flush=True)
   return r
  expected=n*(n-1)
  for i in range(int(os.getenv('ATTEMPTS','20'))):
   await asyncio.sleep(2)
   r=await sample()
   if r[1]==r[2]==expected:break
  if os.getenv('DRAW'):
   await draw_all(ps)
  await asyncio.sleep(3)
  f=await sample()
  await asyncio.gather(*(p.evaluate("()=>hangUp()") for p in ps))
  await asyncio.sleep(.8)
  assert all(await asyncio.gather(*(p.evaluate("()=>!call&&!$('audios').childElementCount&&!topicPool.size") for p in ps)))
  await browser.close()
  assert not errors,errors[:2]
  assert f[0]==f[1]==f[2]==expected and f[3]>r[3] and not f[-2] and not f[-1],f
  print('PASS group audio, packet growth and cleanup',n,flush=True)
asyncio.run(run())
