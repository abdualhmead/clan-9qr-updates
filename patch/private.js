"use strict";
// New one-to-one messages only. Keys are scoped to an account and origin.
// No code, plaintext attachment, or vault key is sent in an RPC argument.
const PrivateChat=(()=>{
 const S=crypto.subtle,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const ec={name:'ECDH',namedCurve:'P-256'},bucket='qr-private-v1';
 const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),rand=n=>crypto.getRandomValues(new Uint8Array(n));
 const b64=v=>btoa(String.fromCharCode(...new Uint8Array(v)));
 const hex=v=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
 const hash=async s=>hex(await S.digest('SHA-256',enc.encode(s)));
 const rawKey=b=>S.importKey('raw',b,'AES-GCM',false,['encrypt','decrypt']);
 const bind=(...fields)=>JSON.stringify(['9qr-v1',...fields]);
 async function shared(privateKey,pk,ctx,salt){
   const publicKey=await S.importKey('raw',bin(pk),ec,false,[]);
   const bits=await S.deriveBits({name:'ECDH',public:publicKey},privateKey,256);
   const base=await S.importKey('raw',bits,'HKDF',false,['deriveKey']);
   return S.deriveKey({name:'HKDF',hash:'SHA-256',salt:bin(salt),info:enc.encode(ctx)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 async function lock(key,context,data){
   const iv=rand(12);
   const ct=await S.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},key,enc.encode(JSON.stringify(data)));
   return {iv:b64(iv),ct:b64(ct)};
 }
 async function unlock(key,context,box){
   const plain=await S.decrypt({name:'AES-GCM',iv:bin(box.iv),additionalData:enc.encode(context)},key,bin(box.ct));
   return JSON.parse(dec.decode(plain));
 }
 async function identity(){
   const k=await S.generateKey(ec,true,['deriveBits']);
   return {pk:b64(await S.exportKey('raw',k.publicKey)),secret:b64(await S.exportKey('pkcs8',k.privateKey))};
 }
 async function wrap(uid,dev,ring){
   const key=await S.generateKey(ec,false,['deriveBits']),salt=b64(rand(32));
   const epk=b64(await S.exportKey('raw',key.publicKey)),ctx=bind('device',uid,dev.id,dev.pk,epk);
   const token=b64(rand(32));
   const box=await lock(await shared(key.privateKey,dev.pk,ctx,salt),ctx,{ring,token});
   return {id:dev.id,name:dev.name,pk:dev.pk,hash:await hash(token),box:{...box,epk,salt}};
 }
 async function unwrap(uid,local,d){
   if(d.id!==local.id||d.pk!==local.pk)throw Error('device');
   const ctx=bind('device',uid,d.id,d.pk,d.box.epk);
   return unlock(await shared(local.key,d.box.epk,ctx,d.box.salt),ctx,d.box);
 }
 async function localDevice(user){
   const pair=await S.generateKey(ec,false,['deriveBits']);
   const fresh={id:crypto.randomUUID(),key:pair.privateKey,pk:b64(await S.exportKey('raw',pair.publicKey)),name:(window.clanDesktop?'Windows':navigator.platform||'Browser').slice(0,36)};
   return new Promise((resolve,reject)=>{
     const q=indexedDB.open('clan-devices-v1',1);
     q.onupgradeneeded=()=>q.result.createObjectStore('devices');
     q.onerror=q.onblocked=()=>reject(Error('device storage'));
     q.onsuccess=()=>{
       const db=q.result,t=db.transaction('devices','readwrite'),s=t.objectStore('devices'),get=s.get(user);
       get.onsuccess=()=>{if(!get.result)s.add(fresh,user)};
       t.oncomplete=()=>{db.close();resolve(get.result||fresh)};
       t.onabort=()=>{db.close();reject(Error('device storage'))};
     };
   });
 }
 let user,local,state,session,ready,epoch=0,refreshing;
 const media=new Map(),keys=new Map();
 function stop(){
   epoch++;keys.clear();media.clear();user=local=state=session=ready=refreshing=null;
   document.querySelector('#trustPanel')?.close();
 }
 function valid(uid){if(!uid||uid!==user||uid!==me?.user_id||closingSession)throw Error('session')}
 async function request(op,arg={}){
   const uid=user;valid(uid);
   const r=await db.rpc('clan_dm_v1',{op,arg});valid(uid);
   if(r.error)throw Error('تعذر التحقق من الجهاز. حدّث القائمة وحاول مرة أخرى.');
   return r.data;
 }
 async function refresh(){
   if(refreshing)return refreshing;
   const id=epoch,uid=user;
   refreshing=(async()=>{
     const book=await request('read');
     const dev=book?.devices.find(d=>d.id===local.id);
     const unlocked=dev?await unwrap(uid,local,dev):null;
     valid(uid);if(epoch!==id)return;
     if(unlocked&&unlocked.ring[0].pk!==book.publicKey)throw Error('device mismatch');
     if(session&&!unlocked){stop();location.reload();throw Error('revoked')}
     if(!session||state?.publicKey!==book?.publicKey)keys.clear();
     state=book;session=unlocked;
   })().finally(()=>{if(epoch===id)refreshing=null});
   return refreshing;
 }
 function start(uid){
   stop();user=uid;const id=epoch;
   ready=localDevice(uid).then(async dev=>{
     if(id!==epoch)return;
     local=dev;await refresh();
     if(!session)say('لتفعيل الخاص المشفّر افتح الحساب ← الأجهزة الموثوقة');
   }).catch(()=>{if(id===epoch)say('تعذر فتح مفاتيح هذا الجهاز. راجع الأجهزة الموثوقة.')});
   return ready;
 }
 async function backup(ring,code){
   const proof=b64(rand(32)),publicKey=ring[0].pk;
   const box=await lock(await rawKey(code),bind('backup',user,publicKey),{ring,proof});
   return {publicKey,recoverHash:await hash(proof),backup:box};
 }
 const authorization=()=>({actor:local.id,proof:session.token,generation:state.generation});
 async function rotate(exclude,code){
   const uid=user;
   const ring=[await identity(),...(session?.ring||[])];
   const recipients=state?state.devices.filter(d=>d.id!==exclude):[local];
   const devices=await Promise.all(recipients.map(d=>wrap(uid,d,ring)));
   const data=await backup(ring,code);
   valid(uid);
   await request(state?'rotate':'init',{...data,devices,...(state?authorization():{})});
   await refresh();
 }
 async function recover(code){
   if(session||!state)throw Error('state');
   const {ring,proof}=await unlock(await rawKey(code),bind('backup',user,state.publicKey),state.backup);
   if(!ring?.length||ring[0].pk!==state.publicKey)throw Error('backup');
   await request('recover',{device:await wrap(user,local,ring),proof,generation:state.generation});
   await refresh();
 }
 const publicDevice=()=>({id:local.id,pk:local.pk,name:local.name});
 const match=async d=>(await hash(bind('match',user,d.id,d.pk))).slice(0,12).toUpperCase().match(/.{4}/g).join(' ');
 async function pair(d,answer){
   if(answer.trim().toUpperCase().replace(/\s/g,'')!==(await match(d)).replace(/\s/g,''))throw Error('match');
   await request('approve',{...authorization(),device:await wrap(user,d,session.ring)});
   await refresh();
 }
 async function messageKey(m,x){
   const own=user===m.user_id?x.a:x.b,pk=user===m.user_id?x.b:x.a;
   const k=session?.ring.find(e=>e.pk===own);if(!k)throw Error('locked');
   if(!keys.has(own))keys.set(own,S.importKey('pkcs8',bin(k.secret),ec,false,['deriveBits']));
   const ctx=bind('dm',m.user_id,m.recipient,x.a,x.b,x.nonce,x.file||null,!!m.urgent);
   return [await shared(await keys.get(own),pk,ctx,x.salt),ctx];
 }
 function problem(msg){return Object.assign(new Error(msg),{privateReason:msg})}
 // Pin the first recipient key on this device. Never silently follow a
 // directory change. Compare the new fingerprint out of band on rotation.
 async function checkPeer(uid,to,key){
   const address='clan.dm.trust.'+await hash(bind('contact',uid,to));
   const print=(await hash(key)).slice(0,24);
   const prev=localStorage.getItem(address);
   if(prev&&prev!==print){
     const ok=await ask('تغيّرت بصمة '+(names[to]||'الطرف الآخر')+'. قارنها معه خارج التطبيق قبل التأكيد. البصمة الجديدة ⁦'+print+'⁩');
     if(!ok)throw problem('أُوقف الإرسال لحين مطابقة البصمة الجديدة.');
   }
   valid(uid);
   if(!prev||prev!==print)localStorage.setItem(address,print);
 }
 async function seal(body,to,urgent,file=null,old=null,messageId=null){
   const uid=user;await ready;valid(uid);await refresh();
   if(!session)throw problem('وثّق جهازك أولًا من الإعدادات ← الحساب ← الأجهزة الموثوقة');
   const peer=await request('peer',{peer:to});
   if(!peer?.publicKey)throw problem('الطرف الآخر ما فعّل التشفير بعد. أعد المحاولة بعد تفعيله.');
   await checkPeer(uid,to,peer.publicKey);
   const x={a:state.publicKey,b:peer.publicKey,nonce:old?.sealed_dm?.nonce||messageId||crypto.randomUUID(),salt:b64(rand(32)),file:old?.sealed_dm?.file||null};
   let attachment=old?._file||null,encrypted;
   if(file){
     x.file=crypto.randomUUID()+'.bin';
     const bytes=rand(32),iv=rand(12);
     encrypted=await S.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(bind('attachment',uid,to,x.nonce,x.file))},await rawKey(bytes),await file.arrayBuffer());
     attachment={type:file.type,key:b64(bytes),iv:b64(iv)};
   }
   if(x.file&&!attachment)throw problem('افتح المرفق من جهاز موثوق أولًا');
   const [key,ctx]=await messageKey({user_id:uid,recipient:to,urgent},x);
   const box=await lock(key,ctx,{text:body,attachment});
   valid(uid);
   if(encrypted)check(await db.storage.from(bucket).upload(x.file,encrypted,{contentType:'application/octet-stream',upsert:false}));
   valid(uid);
   return {sealed_dm:{...x,...box},body:'🔒'};
 }
 async function open(m){
   if(!m?.sealed_dm)return m;
   const x=m.sealed_dm,uid=user;
   try{
     await ready;valid(uid);
     if(uid!==m.user_id&&uid!==m.recipient)throw Error('recipient');
     const [key,ctx]=await messageKey(m,x);
     const data=await unlock(key,ctx,x);
     if(typeof data.text!=='string'||data.text.length>2000||!!data.attachment!==!!x.file)throw Error('format');
     valid(uid);
     return {...m,body:data.text,image:x.file||null,_file:data.attachment};
   }catch{return {...m,image:null,locked:true,body:'🔒 رسالة مشفّرة • تحقق من توثيق الجهاز وسلامة الرسالة'}}
 }
 async function many(rows){
   if(!rows?.length)return rows;
   if(rows.some(m=>m.sealed_dm)&&session&&rows.some(m=>m.sealed_dm&&!session.ring.some(k=>k.pk===(m.user_id===user?m.sealed_dm.a:m.sealed_dm.b))))await refresh().catch(()=>{});
   for(let i=0;i<rows.length;i+=12)rows.splice(i,12,...await Promise.all(rows.slice(i,i+12).map(open)));
   return rows;
 }
 async function image(m,force){
   if(!m.sealed_dm)return signed(m.image,force);
   const uid=user,x=m.sealed_dm,a=m._file;
   if(!a||!['image/jpeg','image/png','image/webp'].includes(a.type)||!session)return null;
   if(!force&&media.has(x.file))return media.get(x.file);
   const promise=(async()=>{
     const b=check(await db.storage.from(bucket).download(x.file)).data;
     const bytes=await S.decrypt({name:'AES-GCM',iv:bin(a.iv),additionalData:enc.encode(bind('attachment',m.user_id,m.recipient,x.nonce,x.file))},await rawKey(bin(a.key)),await b.arrayBuffer());
     valid(uid);
     return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(new Blob([bytes],{type:a.type}))});
   })().catch(()=>{media.delete(x.file);return null});
   if(media.size>=5)media.delete(media.keys().next().value);
   media.set(x.file,promise);return promise;
 }
 async function remove(m){
   media.delete(m.sealed_dm.file);
   await db.storage.from(bucket).remove([m.sealed_dm.file]);
 }
 async function search(q,term,alive){
   let found=[],before;
   while(alive()){
     const r=await (before?q.lt('id',before):q).order('id',{ascending:false}).limit(100);
     if(r.error)return r;
     await many(r.data);
     found.push(...r.data.filter(m=>!m.locked&&m.body.toLocaleLowerCase().includes(term.toLocaleLowerCase())));
     if(found.length>=100||r.data.length<100)break;
     before=r.data.at(-1).id;
   }
   return {data:found.slice(0,100)};
 }
 function decodeCode(input){
   const s=input.replace(/[\s-]/g,'').toLowerCase();
   if(!/^[a-f0-9]{64}$/.test(s))throw Error('code');
   return Uint8Array.from(s.match(/../g),p=>parseInt(p,16));
 }
 function panel(){
   const d=document.createElement('dialog');d.id='trustPanel';d.dir='rtl';
   const content=el('section'),status=el('p'),close=small('إغلاق',()=>d.close());
   d.append(el('h2','الأجهزة الموثوقة'),content,status,close);document.body.append(d);
   let busy=false,changed=false;
   d.onclose=()=>{d.replaceChildren();d.remove();if(changed){conversations.clear();if(page==='chat')loadChat(true).catch(reportAsync)}};
   d.oncancel=e=>{if(busy)e.preventDefault()};
   async function run(work){
     if(busy)return;
     busy=true;close.disabled=true;content.inert=true;status.textContent='لحظة…';
     try{await work();status.textContent=''}catch(e){status.textContent=e.privateReason||'تعذّرت العملية. راجع الرمز والاتصال ثم حدّث القائمة.'}
     finally{busy=false;close.disabled=false;content.inert=false}
   }
   const btn=(text,work)=>small(text,()=>run(work));
   function prepare(exclude=null){
     const code=rand(32),value=hex(code).toUpperCase().match(/.{8}/g).join('-');
     const field=el('textarea');field.readOnly=true;field.value=value;field.dir='ltr';field.rows=3;field.setAttribute('aria-label','رمز الاسترداد الجديد');
     const confirm=el('input');confirm.placeholder='آخر ٨ خانات من النسخة المحفوظة';confirm.autocomplete='off';confirm.dir='ltr';confirm.maxLength=8;
     content.replaceChildren(el('b',exclude?'إلغاء الجهاز وتغيير المفاتيح':'احفظ رمز الاسترداد في مكان آمن'),
      el('p','هذا الرمز خاص بك. إذا فقدته وفقدت كل الأجهزة الموثوقة لن تستطيع استعادة السجل المشفّر. لا تشاركه حتى مع القائد.'),
      el('p',state?'بعد التأكيد يتوقف الرمز السابق. النسخ التي سبق فكها على جهاز آخر لن تُمسح.':'يشمل التشفير الرسائل الخاصة الجديدة وصورها بعد تفعيل الطرفين. السجل السابق يبقى كما هو.'),
      field,btn('نسخ',()=>navigator.clipboard.writeText(value)),btn('حفظ الرمز',()=>{
        const link=el('a');link.href=URL.createObjectURL(new Blob([value+'\n'],{type:'text/plain'}));link.download='CLAN-9QR-recovery-'+Date.now()+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
      }),confirm,btn('حفظت الرمز • تأكيد',async()=>{
        if(confirm.value.toUpperCase()!==value.slice(-8))throw problem('تأكد من آخر ثماني خانات');
        await rotate(exclude,code);changed=true;await show();
      }),btn('رجوع',show));
   }
   async function show(){
     await ready;
     if(!local)throw Error('storage');
     const had=!!session;await refresh();if(!had&&session)changed=true;
     content.replaceChildren();
     if(!state){content.append(el('p','فعّل التشفير على جهازك الأول. بقية أجهزتك تحتاج موافقتك أو رمز الاسترداد.'),btn('تفعيل التشفير',()=>prepare()));return}
     if(!session){
       const code=el('input');code.type='password';code.autocomplete='off';code.placeholder='رمز الاسترداد';code.dir='ltr';
       const requested=state.pending.some(d=>d.id===local.id&&d.pk===local.pk);
       content.append(el('p','لإضافة هذا الجهاز افتح الأجهزة الموثوقة في جهازك السابق واضغط تحديث القائمة.'),
         requested?el('b','رمز المطابقة  ⁦'+await match(local)+'⁩ • صالح لعشر دقائق'):btn('طلب توثيق هذا الجهاز',async()=>{await request('request',{device:publicDevice()});await show()}),
         btn('تحديث بعد الموافقة',show),el('p','أو استخدم رمز الاسترداد الذي حفظته'),code,
         btn('استرداد',async()=>{await recover(decodeCode(code.value));code.value='';changed=true;await show()}));return
     }
     content.append(el('b','التشفير مفعّل على هذا الجهاز'),el('p','بصمة حسابك  ⁦'+(await hash(state.publicKey)).slice(0,24)+'⁩'));
     if(peer){
       const other=await request('peer',{peer});
       content.append(el('p',other?'بصمة الطرف الآخر في الخاص  ⁦'+(await hash(other.publicKey)).slice(0,24)+'⁩':'الطرف الآخر لم يفعّل التشفير بعد'));
     }
     for(const dev of state.pending){
       content.append(el('p','طلب جديد • '+dev.name),btn('مطابقة وتوثيق',async()=>{
         const reply=await ask('أدخل رمز المطابقة الظاهر على جهازك الجديد فقط',{autocomplete:'off',dir:'ltr'});
         if(reply===null)return;
         await pair(dev,reply);await show()
       }),btn('رفض',async()=>{await request('reject',{...authorization(),target:dev.id});await show()}))
     }
     for(const dev of state.devices){
       const row=el('div');row.append(el('span',dev.name+' · '+dev.id.slice(0,6)+' '));
       row.append(dev.id===local.id?el('b','هذا الجهاز'):btn('إلغاء التوثيق',()=>prepare(dev.id)));content.append(row)
     }
     content.append(btn('تحديث القائمة',show),btn('تغيير رمز الاسترداد',()=>prepare()));
   }
   d.showModal();run(show);
 }
 $('trustedDevices').onclick=panel;
 // Refresh trust on a return to the foreground, independent of the chat list.
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&local&&session&&!closingSession&&!$('trustPanel'))refresh().catch(reportAsync)});
 return {start,stop,seal,open,many,image,remove,search,panel};
})();
