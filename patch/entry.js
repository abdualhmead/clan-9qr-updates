(()=>{
 async function unpackAtlas(data,edition){
  const base64=data.map(x=>x.payload).join('');
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(base64):decode(base64);
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==edition)throw Error('atlas mismatch');
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const model=await new Response(stream).json();
 function decode(base64){
  const str=atob(base64),bytes=new Uint8Array(str.length);
  for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i);
  return bytes;
 }
  return model;
 }
 if(typeof document==='undefined'){
   self.onmessage=async({data:{data,edition}})=>{
     try{self.postMessage({ok:true,model:await unpackAtlas(data,edition)})}
     catch{self.postMessage({ok:false})}
   };
   return;
 }
 const btn=$('openClanMap'),editions={settlements:['9c74bd9e0292cc4e57d40275c2682731387c4e0e8f97c810e988a4dc068f5bc0',27],looty:['6845cf08c262c3c18ab575627d20a67ebb77d43af31a2a03c2faf98bcf960c1b',27]};
 let loading,cache={},owner,activeDialog,session=0,warm=0;
 const jobs=new Map();
 const canWarm=()=>!document.hidden&&navigator.onLine!==false&&!navigator.connection?.saveData&&!['slow-2g','2g'].includes(navigator.connection?.effectiveType);
 function prepare(uid,key){
   if(!available(uid)||!canWarm())return;
   Promise.all([load(),atlasData(uid,key)]).catch(()=>{});
 }
 // Start on intent. Once maps have been used, warm the signed-in session
 // while idle. No map bytes or member identifiers are written to storage.
 btn.addEventListener('pointerenter',()=>prepare(me?.user_id,'settlements'));
 btn.addEventListener('focus',()=>prepare(me?.user_id,'settlements'));
 function load(){
  if(window.ClanAtlas)return;
  if(!loading)loading=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='atlas.js?v=440';
   script.onload=()=>resolve();script.onerror=()=>{loading=null;script.remove();reject(Error())};document.head.append(script);
  });
  return loading;
 }
 function atlasData(uid,key='settlements'){
  if(cache[key]&&owner===uid)return Promise.resolve(cache[key]);
  const k=session+':'+uid+':'+key;
  if(!jobs.has(k))jobs.set(k,readMap(uid,key,session).finally(()=>jobs.delete(k)));
  return jobs.get(k);
 }
 async function readMap(uid,key,token){
  const [edition,count]=editions[key];
  if(cache[key]&&owner===uid)return cache[key];
  const {error,data}=await db.from('clan_atlas_assets').select('part,payload').eq('edition',edition).order('part',{ascending:true});
  if(error||data.length!==count||data.some((x,i)=>x.part!==i))throw Error('atlas missing');
  if(token!==session||!available(uid))throw Error('inactive');
  const model=await unpack(data,edition);
  if(token!==session||!available(uid))throw Error('inactive');
  if(owner!==uid)cache={};owner=uid;cache[key]=model;return model;
 }
 const workerURL=document.currentScript?.src;
 async function unpack(data,edition){
   if(!workerURL||typeof Worker!=='function')return unpackAtlas(data,edition);
   let worker,timer;
   try{
     worker=new Worker(workerURL);
     const response=await new Promise((resolve,reject)=>{
       timer=setTimeout(()=>reject(Error('worker timeout')),8000);
       worker.onmessage=e=>resolve(e.data);
       worker.onerror=e=>{e.preventDefault();reject(Error('worker unavailable'))};
       worker.postMessage({data,edition});
     });
     if(response.ok)return response.model;
   }catch{}finally{clearTimeout(timer);worker?.terminate()}
   return unpackAtlas(data,edition);
 }
 function available(id){return !!id&&me?.user_id===id&&!closingSession&&!$('app').hidden}
 btn.onclick=async()=>{
  const uid=me?.user_id,previous=page,opening=performance.now();
  if(!available(uid)||activeDialog||btn.disabled)return;
  btn.disabled=true;btn.setAttribute('aria-busy','true');
  try{
   try{localStorage.setItem('9qr.warmMaps','1')}catch{}
   const [,model]=await Promise.all([load(),atlasData(uid)]);
   if(!available(uid)||page!==previous||activeDialog)return;
   const dialog=document.createElement('dialog');
   dialog.id='atlasDialog';dialog.setAttribute('aria-label','خريطة المستوطنات');dialog.dir='rtl';
   document.body.append(dialog);activeDialog=dialog;
   const close=()=>dialog.close();
   const boards=new Map();
   const rail=document.querySelector('#app .rail');
   if(rail){
     const copy=rail.cloneNode(true);
     for(const el of copy.querySelectorAll('[id]'))el.removeAttribute('id');
     const originals=rail.querySelectorAll('button');
     copy.querySelectorAll('button').forEach((node,i)=>{
       const orig=originals[i];node.removeAttribute('data-page');node.removeAttribute('aria-expanded');node.disabled=false;
       node.classList.toggle('nav-active',orig===btn);node.removeAttribute('aria-current');
       if(orig===btn)node.setAttribute('aria-current','page');
       node.onclick=()=>{if(orig!==btn&&!orig.hidden){close();orig.click()}};
     });
     dialog.append(copy);
   }
   let navigation=0;
   async function show(key,data=null){
     const ticket=++navigation,started=data?opening:performance.now();
     if(!boards.has(key)){
       const model=data||await atlasData(uid,key);
       if(ticket!==navigation||!dialog.open||!available(uid))return;
       const host=document.createElement('div');host.className='boardHost';dialog.prepend(host);
       for(const b of boards.values()){b.host.inert=true;b.host.hidden=true}
       const dispose=window.ClanAtlas(host,{db,uid,inkTopic:acquireTopic,stats:metrics,
         roster:()=>members.map(m=>({id:m.user_id,draw:canPlan(m)})),
         viewers:()=>presenceIsCurrent()?Math.max(online.size,2):members.length,
         canDraw:()=>canPlan(me),isLeader:()=>available(uid)&&isLeader(),name:id=>names[id]||'عضو',active:()=>available(uid)&&dialog.open,close,show,key},model);
       boards.set(key,{host,dispose});
     }
     for(const [k,b] of boards){b.host.inert=k!==key;b.host.hidden=k!==key}
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
       if(ticket===navigation&&dialog.open&&!document.hidden)metrics.mapMs=Math.round(performance.now()-started);
     }));
     dialog.setAttribute('aria-label',key==='looty'?'خريطة لوتي':'خريطة المستوطنات');
     boards.get(key).host.shadowRoot.getElementById('mapChoice').focus({preventScroll:true});
   }
   const guard=new MutationObserver(()=>{if(!available(uid)||page!==previous)close()});
   for(const el of [$(previous),$('app')])if(el)guard.observe(el,{attributes:true,attributeFilter:['hidden']});
   dialog.onclose=()=>{guard.disconnect();for(const b of boards.values())b.dispose();dialog.remove();activeDialog=null;btn.setAttribute('aria-expanded','false')};
   dialog.showModal();btn.setAttribute('aria-expanded','true');
   await show('settlements',model);
   // Fetch the other board before the menu is used. On a slow connection
   // or in data saver, only an explicit selection starts this request.
   if(dialog.open)prepare(uid,'looty');
  }catch{activeDialog?.close();if(available(uid))say('تعذّر تحميل الخريطة. تحقّق من الاتصال وأعد المحاولة.')}
  finally{btn.disabled=false;btn.removeAttribute('aria-busy')}
 };
 new MutationObserver(()=>{
   clearTimeout(warm);
   if($('app').hidden){session++;cache={};owner=null;jobs.clear();activeDialog?.close();return}
   const uid=me?.user_id,token=session;
   try{if(!uid||localStorage.getItem('9qr.warmMaps')!=='1')return}catch{return}
   warm=setTimeout(async()=>{
     if(token!==session||!available(uid)||!canWarm())return;
     try{
       await Promise.all([load(),atlasData(uid)]);
       if(session===token)prepare(uid,'looty');
     }catch{}
   },1600+Math.random()*1200);
 }).observe($('app'),{attributes:true,attributeFilter:['hidden']});
})();
