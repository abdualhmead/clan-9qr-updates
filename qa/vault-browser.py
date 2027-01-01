from playwright.async_api import async_playwright
from pathlib import Path
import asyncio,os
async def run():
 async with async_playwright() as w:
  b=await w.chromium.launch(executable_path=os.environ.get("CHROME","/usr/bin/google-chrome"),args=['--no-sandbox'])
  page=await b.new_page()
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  async def route(r):
   path=r.request.url.split('?',1)[0].split('/')[-1] or 'index.html'
   if r.request.url.startswith('http://localhost/') and (Path('public')/path).is_file():await r.fulfill(path='public/'+path)
   else:await r.abort()
  await page.route('**/*',route)
  await page.goto("http://localhost/")
  await page.wait_for_timeout(800)
  assert await page.title()=='CLAN 9QR | 4.4.0'
  assert not errors,errors
  assert await page.evaluate("typeof PrivateChat.seal==='function' && typeof joinCall==='function' && typeof ClanRuntime==='object'")
  print('PASS complete app boots in Chromium with CSP')
  await page.evaluate("""async()=>{
    me={user_id:crypto.randomUUID()};closingSession=false;
    let book=null;
    db.rpc=async(_, {op,arg})=>{
      if(op==="init")book={...arg,pending:[],generation:1};
      return {data:structuredClone(book)};
    };
    await PrivateChat.start(me.user_id);document.querySelector('#trustedDevices').click()
  }""")
  await page.get_by_text('تفعيل التشفير',exact=True).click(timeout=4000)
  suffix=await page.locator('#trustPanel textarea').evaluate("e=>e.value.slice(-8)")
  assert len(suffix)==8
  await page.locator('#trustPanel input').fill(suffix)
  await page.get_by_text('حفظت الرمز • تأكيد',exact=True).click()
  await page.get_by_text('التشفير مفعّل على هذا الجهاز',exact=True).wait_for(timeout=4500)
  assert not errors,errors
  print('PASS real setup dialog and IndexedDB')
  await page.goto('http://localhost/')
  js=Path('public/private.js').read_text().split('const PrivateChat=',1)[1].strip().rstrip(';').replace('return {start,stop,','return {request,rotate,pair,match,publicDevice,refresh,recover,start,stop,').replace('localDevice(uid).then',"localDevice(forget?crypto.randomUUID():uid).then")
  await page.evaluate(Path('qa/trust-test.js').read_text().replace('/*IMPL*/',js))
  print('PASS setup, approval, encrypted file and edit, recovery, rotation, revocation, legacy and tampering')
  await b.close()
asyncio.run(run())
