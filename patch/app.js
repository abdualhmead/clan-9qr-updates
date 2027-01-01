"use strict";
const $ = id => document.getElementById(id);
let sayTimer;
const say = t => { clearTimeout(sayTimer); $("msg").textContent = t || ""; if (t) sayTimer=setTimeout(() => { $("msg").textContent = ""; }, 6000); };
const RT=ClanRuntime;
const {sameId,belongs,metrics}=RT;
const reportAsync=()=>{metrics.errors++;};
const reading=()=>!document.hidden&&document.hasFocus();
const remembered = () => localStorage.getItem("clan.keep") === "1";
const authStore = (() => {
 const transient=new Map(),rev=new Map(),enc=new TextEncoder();
 let pendingKey;
 function key(){
   if(!pendingKey)pendingKey=(async()=>{
     const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
     return new Promise((resolve,reject)=>{
       const r=indexedDB.open('clan-session',1);
       r.onupgradeneeded=()=>r.result.createObjectStore('keys');
       r.onerror=r.onblocked=()=>reject(Error('storage'));
       r.onsuccess=()=>{
         const d=r.result;
         try{
           const tx=d.transaction('keys','readwrite'),s=tx.objectStore('keys'),a=s.get('local');
           a.onsuccess=()=>{if(!a.result)s.add(candidate,'local')};
           tx.oncomplete=()=>resolve(a.result||candidate);
           tx.onabort=()=>reject(Error('transaction'));
         }catch(e){reject(e)}finally{d.close()}
       };
     });
   })().catch(e=>{pendingKey=null;throw e});
   return pendingKey;
 }
 function removeItem(k){
   rev.set(k,(rev.get(k)||0)+1);transient.delete(k);
   localStorage.removeItem(k);sessionStorage.removeItem(k);
 }
 async function setItem(k,v){
   const n=(rev.get(k)||0)+1;rev.set(k,n);
   const target=remembered()?localStorage:sessionStorage;
   transient.set(k,v);
   try{
     const iv=crypto.getRandomValues(new Uint8Array(12));
     const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(k)},await key(),enc.encode(v));
     if(rev.get(k)!==n)return;
     target.setItem(k,'c1.'+btoa(String.fromCharCode(...iv,...new Uint8Array(body))));
     (target===localStorage?sessionStorage:localStorage).removeItem(k);
     transient.delete(k);
   }catch{
     if(rev.get(k)!==n)return;
     localStorage.removeItem(k);sessionStorage.removeItem(k);
     say('تعذّر حفظ الجلسة بأمان. سجّل دخولك مجددًا بعد إغلاق التطبيق.');
   }
 }
 async function getItem(k){
   if(transient.has(k))return transient.get(k);
   const target=remembered()?localStorage:sessionStorage,v=target.getItem(k);
   if(!v)return null;
   if(!v.startsWith('c1.')){await setItem(k,v);return transient.get(k)??(target.getItem(k)?v:null)}
   const n=rev.get(k);
   try{
     const b=Uint8Array.from(atob(v.slice(3)),c=>c.charCodeAt(0));
     const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:enc.encode(k)},await key(),b.slice(12));
     return rev.get(k)===n&&target.getItem(k)===v?new TextDecoder().decode(bytes):getItem(k);
   }catch{say('تعذّر فتح الجلسة المحفوظة. سجّل الدخول مجددًا.');return null}
 }
 return {getItem,setItem,removeItem};
})();
const db = supabase.createClient(CONFIG.url, CONFIG.key,{auth:{storage:authStore},global:{fetch:RT.boundedFetch(fetch.bind(window))}});
let starting=null, startedUser=null, closingSession=false;
const check = r => { if (r.error) throw r.error; return r; };
let channelRoom = "general", room, ringer, ringFrom, me, members = [], names = {}, peer = null, page = "chat", online = new Set(), unread = {};
let presenceReady = false;
let replyingTo = null, chatCache = [], chatReceipts = [], chatReactions = [];
let saveLastSeen = async (force=false) => {
    if(!force&&Date.now()-lastSeenAt<12000)return true;};
const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];
let soundContext = null;
function getSoundContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!soundContext) soundContext = new Ctx();
  if (soundContext.state === "suspended") soundContext.resume().catch(() => {});
  return soundContext;
}
// نغمة رسائل أصلية قصيرة وناعمة (نقرتان لحظيتان)، وليست نسخة من ملف واتساب.
function playMessageSound() {
  try {
    const ctx = getSoundContext(); if (!ctx) return;
    const now = ctx.currentTime;
    [[880, 0], [1175, 0.105]].forEach(([hz, delay]) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.setValueAtTime(hz, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.045, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.13);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now + delay); osc.stop(now + delay + 0.14);
    });
  } catch (_) {}
}
// الفزعة تستخدم نفس تسجيل الصقر الموجود في شاشة دخول التطبيق.
let urgentAudio;
function playUrgentSound() {
  try {
    const audio=urgentAudio ||= new Audio("falcon-user-v2.mp3");
    audio.pause();audio.currentTime=0;audio.volume=.35;
    audio.play()?.catch(reportAsync);
  } catch(e){reportAsync(e)}
}
const rankOf = m => (m?.is_admin || m?.rank==="leader") ? "leader" : (m?.rank === "deputy" ? "deputy" : "member");
const canPlan=m=>!!m&&(rankOf(m)!=="member"||m.planner===true);
const roleName=m=>({leader:"القائد",deputy:"نائب القائد",member:canPlan(m)?"محنك":"عضو"}[rankOf(m)]);
const isLeader = () => rankOf(me) === "leader";
const isDeputy = () => rankOf(me) === "deputy";
const canManage = () => isLeader() || isDeputy();
const canEditAlertPermission = m => !!me && !!m && m.user_id !== me.user_id &&
  m.rank === "member" && !m.is_admin && (isLeader() || (isDeputy() && !m.can_alert));
const canSeeAudit = () => isLeader();

function el(tag, text, cls) { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
// نافذة تأكيد داخل التطبيق: نافذة confirm الأصلية تعلّق حقول الكتابة في برنامج ويندوز.
const PASSWORD_MIN = 6;
function validateNewPassword(value) {
  if (Array.from(value).length < PASSWORD_MIN) throw new Error("كلمة السر يجب أن تكون 6 أحرف على الأقل.");
  if (new TextEncoder().encode(value).length > 72) throw new Error("كلمة السر أطول من 72 بايت.");
  return value;
}
function ask(text, input = null) {
  return new Promise(resolve => {
    const d = document.createElement("dialog"), f = el("form"), yes = el("button", "تأكيد", "primary"), no = el("button", "إلغاء");
    f.method = "dialog"; no.type = "button";
    f.append(el("p", text));
    let field = null;
    if (input) { field = el("input"); Object.assign(field, input); f.append(field); }
    f.append(yes, no); d.append(f); document.body.append(d);
    let result = null;
    f.onsubmit = () => { result = field ? field.value : true; };
    no.onclick = () => d.close();
    d.onclose = () => { d.remove(); resolve(result); };
    d.showModal();
    (field || yes).focus();
  });
}
function small(label, fn) {
  const b = el("button", label, "mini"); b.type = "button";
  b.onclick = async () => { try { await fn(); } catch (e) { say(e.message); } };
  return b;
}
const chatDateFormat=new Intl.DateTimeFormat("en-GB",{dateStyle:"short",timeStyle:"short",hourCycle:"h23"});
const when = at => "\u2066"+(Number.isFinite(new Date(at).getTime())?chatDateFormat.format(new Date(at)):"—")+"\u2069";
async function remove(table, id, reload) {
  if (!await ask("أكيد تبي تحذف؟")) return;
  check(await db.from(table).delete().eq("id", id));
  await reload();
}
async function fn(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (error) { const d = await error.context?.json?.().catch(() => null); throw new Error(d?.error || "تعذر تنفيذ الطلب"); }
  return data;
}
async function notify(body) {
  try {
    const result = await fn("push", body);
    if (result?.failed) say(`وصل طلب الإشعار، لكن تعذر التسليم إلى ${result.failed} جهاز.`);
    else if (result?.sent === 0) say("انحفظت الرسالة، لكن لا يوجد جهاز مستلم مفعّل للإشعارات حالياً. على كل عضو تفعيلها من جهازه.");
    return result;
  } catch (e) {
    say("انحفظت الرسالة، لكن تعذر إرسال الإشعار: " + e.message);
    return null;
  }
}

function open_(name, who = null, nextRoom=channelRoom) {
  if(!me||closingSession)return;
  if(!["chat","roster","alerts","audit","orders","settings","ranks"].includes(name))return;
  if(name==="chat"&&who&&!names[who])return;
  if (name === "audit" && !canSeeAudit()) { say("السجل متاح للقائد فقط."); return; }
  if (name === "ranks" && !canManage()) { say("هذه الصفحة متاحة للقائد ونائبه فقط."); return; }
  const changing = name !== page || who !== peer || (name==="chat"&&!who&&nextRoom!==channelRoom);
  const switchStart = performance.now();
  closeReactionMenu();
  if(changing)closeImageViewer();
  if(changing){
    if(page==="chat"&&me){const old=conversation();old.draft=$("text").value;old.searchSeq++;old.searchResults=null;old.searchPending=false;old.savedView=false;old.sharedView=false;}
    if(name==="chat"&&!who)channelRoom=nextRoom;
    resetChatTools();
    $("text").value=name==="chat"?(conversation(who,channelRoom).draft||""):"";
    clearAttach();
    $("urgent").setAttribute("aria-pressed","false");
  }
  page = name; peer = who; if(changing)clearReply();
  updateMentionVisibility();
  if(changing||!typingTarget)typingNavigation(name,who,channelRoom);
  $("app").classList.add("open");
  document.querySelectorAll("section").forEach(s => s.hidden = s.id !== name);
  $("title").textContent = name === "chat" ? (who ? names[who] : ROOMS[channelRoom]) : { roster: "أعضاء الكلان", alerts: "ابي فزعه!", audit: "سجل التغييرات", orders: "التوجيه", settings: "الإعدادات", ranks: "الرتب والصلاحيات" }[name];
  $("call").hidden = name !== "chat";
  if (name === "chat") { unread[who || channelRoom] = 0; if(showConversation())metrics.lastSwitchMs=Math.round((performance.now()-switchStart)*10)/10; }
  if(name==="settings"){showDiagnostics();refreshAudioDevices(false).catch(reportAsync);}
  updateNavState();
  drawChats(); onPage(name);
}

// The conversation status represents its recipient, never the current account.
function presenceIsCurrent() {
  return presenceReady && connected && navigator.onLine !== false && room?.state === "joined";
}
function renderPeerPresence() {
  const pill = $("peerPresence"), context = $("headerContext");
  const privateChat = !!(me && !closingSession && page === "chat" && peer);
  const contextText = privateChat ? "محادثة خاصة" : page === "chat" ? "محادثة الكلان" : "";
  if(page!=="chat"){
    context.hidden=false;
    context.textContent=({roster:"حالة الأعضاء والملفات الشخصية",settings:"تخصيص المظهر والصوت والتنبيهات وإعدادات الحساب",audit:"تاريخ الأنشطة والتعديلات داخل الكلان",alerts:"إرسال نداءات الفزعة وإدارة الردود",orders:"التوجيهات والإعلانات الرسمية لأعضاء الكلان",ranks:"إدارة الأعضاء وتعيين الرتب والصلاحيات"})[page];
    pill.hidden=true;
    return;
  }
  context.hidden=false;
  if (context.textContent !== contextText) context.textContent = contextText;
  let text = "", state = "unknown";
  if (privateChat) {
    const member = members.find(m => m.user_id === peer);
    const current = presenceIsCurrent();
    if (member && current && online.has(member.user_id)) {
      text = "متصل الآن"; state = "online";
    } else {
      const seen = member?.last_seen;
      const valid = !!seen && Number.isFinite(new Date(seen).getTime());
      state = current && member ? "offline" : "unknown";
      text = valid ? (current ? "آخر ظهور: " : "آخر ظهور مسجّل: ") + when(seen)
        : current && member ? "لا يوجد ظهور مسجّل" : "الحالة غير متاحة";
    }
  }
  if (pill.textContent !== text) pill.textContent = text;
  if (pill.dataset.state !== state) pill.dataset.state = state;
  pill.hidden = !privateChat;
}
const normalizeRoom=value=>String(value||"").normalize("NFKD").replace(/[\u0640\u064B-\u065F]/g,"").trim().toLowerCase();
$("roomFilter").oninput=()=>drawChats();
$("onlyUnread").onclick=()=>{
  const button=$("onlyUnread");
  button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));
  drawChats();
};
$("roomFilter").onkeydown=e=>{
  if(e.key==="Escape"){$("roomFilter").value="";$("onlyUnread").setAttribute("aria-pressed","false");drawChats();}
  if(e.key==="Enter")$("chats").querySelector("li[role=button]")?.click();
};
function drawChats() {
  if(!me||closingSession)return;
  renderPeerPresence();
  const leader=members.find(m=>rankOf(m)==='leader');
  const label=$('leaderStatus');
  label.hidden=!leader||leader.user_id===me.user_id;
  if(!label.hidden){
    const live=presenceIsCurrent()&&online.has(leader.user_id);
    label.replaceChildren(el('b',leader.name+' · القائد'),el('small',live?'متصل الآن':presenceIsCurrent()?'غير متصل':'الحالة غير متاحة'));
    label.classList.toggle('live',live);
  }
  const rows = [...Object.entries(ROOMS).map(([key, name]) => ({ id: null, key, name })), ...members.filter(m => m.user_id !== me.user_id).map(m => ({ id: m.user_id, key: m.user_id, name: m.name }))];
  $("availableNow").textContent=presenceIsCurrent()?"متصل الآن · "+members.filter(m=>online.has(m.user_id)).length:"";
  const term=normalizeRoom($("roomFilter").value);
  const filtered=rows.filter(r=>normalizeRoom(r.name).includes(term)&&($("onlyUnread").getAttribute("aria-pressed")!=="true"||unread[r.key]));
  if(!filtered.length){$("chats").replaceChildren(el("li",term?"ما لقينا نتائج":"كل الرسائل مقروءة","room-empty"));return;}
  $("chats").replaceChildren(...filtered.map(r => {
    const li = el("li", "", r.id ? "private-room" : "general-room");
    const avatar = el("span", r.id ? (Array.from(String(r.name || "?").trim())[0] || "?") : "#", "chat-avatar");
    avatar.setAttribute("aria-hidden","true");
    const left = el("span", "", "chat-identity");
    left.append(el("b", r.name || "عضو", "chat-name"));
    if (r.id) {
      const fresh = presenceIsCurrent(), active = fresh && online.has(r.id);
      const status = el("small", active ? "متصل الآن" : fresh ? "غير متصل" : "الحالة غير متاحة", "chat-status");
      status.dataset.state = active ? "online" : fresh ? "offline" : "unknown";
      left.append(status);
    }
    li.append(avatar, left);
    if (unread[r.key]) li.append(el("span", String(unread[r.key]), "badge"));
    // Keep the room identity class (general-room/private-room) while marking the active row.
    const selected = page === "chat" && peer === r.id && (r.id || channelRoom === r.key);
    if (selected) { li.classList.add("on"); li.setAttribute("aria-current","true"); }
    li.setAttribute("role","button"); li.tabIndex = 0;
    li.onkeydown = e => {if(e.key==="Enter"||e.key===" "){e.preventDefault();li.onclick();if(window.innerWidth>760)$("chats").children[filtered.indexOf(r)]?.focus();}};
    li.onpointerenter = () => {
      clearTimeout(warmTimer);
      warmTimer=setTimeout(()=>warmChat(r.id,r.key),90);
    };
    li.onpointerleave = () => clearTimeout(warmTimer);
    li.onclick = () => { open_("chat",r.id,r.id?channelRoom:r.key); };
    return li;
  }));
}

const receiptQueue=new Map(), receiptKnown=new Map();
let receiptTimer,receiptBusy=false;
function queueReceipts(messages,readNow=false){
  messages=messages.filter(m=>!m.locked);
  if(!me||closingSession)return;
  for(const m of messages){
    if(m.id==null||m.user_id===me.user_id||(m.recipient&&m.recipient!==me.user_id))continue;
    const key=String(m.id),level=readNow?2:1;
    if((receiptKnown.get(key)||0)>=level)continue;
    const old=receiptQueue.get(key);
    receiptQueue.set(key,{id:m.id,level:Math.max(level,old?.level||0)});
    if(receiptQueue.size>5000)receiptQueue.delete(receiptQueue.keys().next().value);
  }
  if(receiptQueue.size&&!receiptTimer&&!receiptBusy)receiptTimer=setTimeout(flushReceipts,200);
}
async function flushReceipts(){
  clearTimeout(receiptTimer);receiptTimer=null;
  if(receiptBusy||!me||closingSession||!receiptQueue.size)return;
  if(navigator.onLine===false)return;
  receiptBusy=true;
  const user=me.user_id, batch=[...receiptQueue.values()].slice(0,100);
  for(const x of batch)receiptQueue.delete(String(x.id));
  try{
    const stamp=new Date().toISOString(),ids=batch.map(x=>x.id);
    const {data:existing}=check(await db.from("message_receipts").select("message_id,delivered_at,read_at").eq("user_id",user).in("message_id",ids));
    if(me?.user_id!==user||closingSession)return;
    const found=new Map((existing||[]).map(r=>[String(r.message_id),r]));
    const missing=batch.filter(x=>!found.has(String(x.id))).map(x=>({message_id:x.id,user_id:user,delivered_at:stamp,read_at:x.level===2?stamp:null}));
    // Ignore duplicate inserts; another client may already have recorded a read.
    if(missing.length)check(await db.from("message_receipts").upsert(missing,{onConflict:"message_id,user_id",ignoreDuplicates:true}));
    const delivered=batch.filter(x=>found.has(String(x.id))&&!found.get(String(x.id))?.delivered_at).map(x=>x.id);
    if(delivered.length)check(await db.from("message_receipts").update({delivered_at:stamp}).eq("user_id",user).in("message_id",delivered).is("delivered_at",null));
    const read=batch.filter(x=>x.level===2&&!found.get(String(x.id))?.read_at).map(x=>x.id);
    if(read.length)check(await db.from("message_receipts").update({read_at:stamp}).eq("user_id",user).in("message_id",read).is("read_at",null));
    if(me?.user_id!==user||closingSession)return;
    for(const x of batch){
      const k=String(x.id);receiptKnown.set(k,Math.max(x.level,found.get(k)?.read_at?2:0));
      if(receiptKnown.size>3000)receiptKnown.delete(receiptKnown.keys().next().value);
      if((receiptQueue.get(k)?.level||0)<=receiptKnown.get(k))receiptQueue.delete(k);
    }
  }catch(e){
    metrics.errors++;
    if(me?.user_id===user&&!closingSession)for(const x of batch){const k=String(x.id);if(!receiptQueue.has(k)||receiptQueue.get(k).level<x.level)receiptQueue.set(k,x);}
    if(me?.user_id===user&&!closingSession)receiptTimer=setTimeout(flushReceipts,15000);
  }finally{
    receiptBusy=false;
    if(me&&!closingSession&&receiptQueue.size&&!receiptTimer&&navigator.onLine!==false)receiptTimer=setTimeout(flushReceipts,200);
  }
}
// Account-scoped in-memory snapshots. A late response can only update its own conversation.
const conversations=new Map();
let warmTimer,refreshTimer,refreshFirst=0;
const CHAT_MAX_AGE=15000, META_MAX_AGE=30000;
function conversation(who=peer,rm=channelRoom){
  const key=me.user_id+":"+(who?"dm:"+who:"room:"+rm);
  let c=conversations.get(key);
  if(!c)c={who,rm,key,user:me.user_id,items:null,history:[],searchResults:null,searchSeq:0,receipts:[],reactions:[],updated:0,revision:0,meta:0};
  conversations.delete(key);conversations.set(key,c);
  while(conversations.size>16)conversations.delete(conversations.keys().next().value);
  return c;
}
function current(c){
  return !!(me && !closingSession && c.user===me.user_id && page==="chat" && c.who===peer && (peer||c.rm===channelRoom) && conversations.get(c.key)===c);
}
// Group bursts into a single frame. Check account and chat again when it runs.
function queuePaint(c){
  if(c.frameQueued||document.hidden||!current(c))return;
  c.frameQueued=true;
  requestAnimationFrame(()=>{
    c.frameQueued=false;
    if(!document.hidden&&current(c)&&c.renderedItems!==c.items)paint(c);
  });
}
function paint(c){
  if(!current(c)||(!c.items&&c.searchResults==null))return;
  renderChat(visibleRows(c),c.receipts,c.reactions);
  c.lastNames=names;c.lastManager=canManage();c.renderedItems=c.items;c.renderedHistory=c.history;c.renderedSearch=c.searchResults;updateChatTools(c);
}
function showConversation(){
  clearTimeout(warmTimer);clearTimeout(refreshTimer);refreshFirst=0;
  const c=conversation();
  const cached=!!c.items;
  if(cached){metrics.cacheHits++;paint(c);}
  else{metrics.cacheMisses++;
    chatCache=[];chatReceipts=[];chatReactions=[];
    $("messages").replaceChildren(el("li","جارٍ تحميل الرسائل…","chat-loading"));
  }
  updateChatTools(c);loadChat().catch(reportAsync);
  return cached;
}
function warmChat(who,rm){
  if(!me||closingSession||page!=="chat"||(who===peer&&(who!==null||rm===channelRoom)))return;
  const c=conversation(who,rm);
  if(!c.items&&!c.pending)fetchChat(c).catch(reportAsync);
}
// Reuse immutable flat message/receipt rows when a snapshot repeats them.
function sameFields(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
}
function sameList(a,b){
  return a===b||!!a&&!!b&&a.length===b.length&&a.every((r,i)=>sameFields(r,b[i]));
}
async function fetchChat(c){
  if(c.pending)return c.pending;
  const user=c.user,rev=c.revision,{who,rm}=c;
  c.pending=(async()=>{
    const embedded=!c.history.length&&c.searchResults==null&&!c.detailPending&&!sharedPinsEnabled;
    const startMeta=c.meta,generation=c.detailGeneration;
    const query=fields=>scopeQuery(c,db.from("messages").select(fields)).order("id",{ascending:false}).limit(100);
    let result=await query(embedded?"*,message_receipts(message_id,user_id,delivered_at,read_at),message_reactions(message_id,user_id,emoji,created_at)":"*");
    if(embedded&&result.error?.code==="PGRST200")result=await query("*");
    const {data,error}=result;
    if(error)throw error;
    if(who)await PrivateChat.many(data);
    if(me?.user_id!==user||closingSession||conversations.get(c.key)!==c)return;
    if(rev!==c.revision){c.updated=0;return;}
    c.needsReload=false;
    const batch=(data||[]).filter(m=>belongs(m,user,who,rm)).reverse();
    const old=new Map((c.items||[]).map(x=>[x.id,x]));
    const next=batch.map(({message_receipts,message_reactions,...row})=>{
      const prior=old.get(row.id);
      return sameFields(prior,row)?prior:row;
    });
    const joined=embedded&&c.meta===startMeta&&c.detailGeneration===generation&&c.searchResults==null&&!c.history.length&&batch.every(m=>Array.isArray(m.message_receipts)&&Array.isArray(m.message_reactions));
    let detailsChanged=false;
    if(joined){
      const receipts=batch.flatMap(m=>m.message_receipts),reactions=batch.flatMap(m=>m.message_reactions);
      detailsChanged=!sameList(receipts,c.receipts)||!sameList(reactions,c.reactions);
      if(detailsChanged){c.receipts=receipts;c.reactions=reactions}
      c.detailTime=Date.now();c.detailKey=next.map(m=>String(m.id)).join(",");
    }
    c.updated=Date.now();if(!c.history?.length)c.noOlder=(data||[]).length<100;
    if(!sameList(next,c.items)){
      if(c.history?.length&&next.length)c.history=mergeRows(c.history,c.items?.filter(m=>RT.compareIds(m.id,next[0].id)<0)).slice(-HISTORY_CAP);
      c.items=next;if(!joined)c.detailTime=0;paint(c);
    }else if(detailsChanged||c.lastNames!==names||c.lastManager!==canManage())paint(c);
  })().catch(e=>{
    metrics.errors++;
    if(!current(c))return;
    if(!c.items)$("messages").replaceChildren(small("تعذّر التحميل، اضغط لإعادة المحاولة",()=>loadChat(true)));
    else say("تعذّر تحديث المحادثة؛ تعرض آخر بيانات متاحة.");
  }).finally(()=>{
    c.pending=null;
    if(rev!==c.revision&&current(c)&&(!c.items||c.needsReload))loadChat(true).catch(reportAsync);
  });
  return c.pending;
}
async function loadChat(force=false){
  if(!me||closingSession||page!=="chat")return;
  const c=conversation();
  if(c.pending||!c.items||force||Date.now()-c.updated>CHAT_MAX_AGE)await fetchChat(c);
  if(!current(c)||!c.items)return;
  if(!document.hidden){if(c.renderedItems!==c.items||c.renderedHistory!==c.history||c.renderedSearch!==c.searchResults)paint(c);if(reading())queueReceipts(c.items,true);}
  if(c.detailKey!==visibleRows(c).map(m=>String(m.id)).join(",")||Date.now()-(c.detailTime||0)>META_MAX_AGE)refreshDetails(c,true).catch(reportAsync);
}
async function refreshDetails(c,reuse=false){
  if(!current(c)||(!c.items&&c.searchResults==null))return;
  const ids=visibleRows(c).map(m=>m.id),key=ids.map(String).join(",");
  if(!ids.length)return;
  if(c.detailPending){if(!reuse||key!==c.pendingKey)c.detailAgain=true;return c.detailPending;}
  c.pendingKey=key;
  const seq=++c.meta;
  c.detailPending=(async()=>{
    const groups=[];for(let i=0;i<ids.length;i+=100)groups.push(ids.slice(i,i+100));
    const a=[],b=[],pins=[];
    for(const group of groups){
      const [rr,rx,rp]=await Promise.all([...["message_receipts","message_reactions"].map(t=>db.from(t).select("*").in("message_id",group)),sharedPinsEnabled?db.from("chat_pins").select("message_id").in("message_id",group):Promise.resolve({data:[],error:null})]);
      if(!current(c)||seq!==c.meta||key!==visibleRows(c).map(m=>String(m.id)).join(","))return;
      if(rr.error||rx.error){metrics.errors++;return;}
      a.push(...(rr.data||[]));b.push(...(rx.data||[]));if(!rp.error)pins.push(...(rp.data||[]).map(x=>String(x.message_id)));
    }
    c.detailTime=Date.now();c.detailKey=key;
    if(sameList(a,c.receipts)&&sameList(b,c.reactions)&&sameList(pins,[...(c.sharedPins||[])]))return;
    c.receipts=a;c.reactions=b;c.sharedPins=new Set(pins);paint(c);
  })().finally(()=>{
    c.detailPending=null;
    if(c.detailAgain){c.detailAgain=false;if(current(c))refreshDetails(c).catch(reportAsync);}
  });
  return c.detailPending;
}
function scheduleChat(event){
  if(!me||closingSession)return;
  const id=event?.new?.message_id??event?.old?.message_id;
  for(const c of conversations.values())if(!id||visibleRows(c).some(m=>sameId(m.id,id))){c.detailTime=0;c.detailGeneration=(c.detailGeneration||0)+1;}
  if(page!=="chat"||(id&&!chatCache.some(m=>sameId(m.id,id))))return;
  const now=Date.now();refreshFirst ||= now;clearTimeout(refreshTimer);
  refreshTimer=setTimeout(()=>{refreshFirst=0;if(me&&!closingSession&&page==="chat")refreshDetails(conversation()).catch(reportAsync);},Math.max(0,Math.min(180,1000-(now-refreshFirst))));
}
const latestEvent=new Map();
function remoteMessage(row,insert=false){
  if(!row.sealed_dm){applyMessage(row);if(insert)incoming(row);return}
  const token={notify:insert||latestEvent.get(row.id)?.notify},uid=me?.user_id;
  latestEvent.set(row.id,token);
  PrivateChat.many([row]).then(([m])=>{
    if(latestEvent.get(row.id)!==token||uid!==me?.user_id||closingSession)return;
    latestEvent.delete(row.id);applyMessage(m);if(token.notify)incoming(m)
  }).catch(reportAsync)
}
function applyMessage(m){
  if(!me||closingSession||m?.id==null)return;
  for(const old of conversations.values()){
    if(belongs(m,old.user,old.who,old.rm))continue;
    let changed=false;
    for(const k of ["items","history","searchResults"]){if(old[k]?.some(x=>sameId(x.id,m.id))){old[k]=old[k].filter(x=>!sameId(x.id,m.id));changed=true;}}
    if(changed){old.revision++;old.detailTime=0;paint(old);}
  }
  const who=m.recipient?(m.user_id===me.user_id?m.recipient:m.user_id):null;
  if(!belongs(m,me.user_id,who,m.room))return;
  const c=conversation(who,m.room);
  c.revision++;
  if(c.history?.some(x=>sameId(x.id,m.id)))c.history=c.history.map(x=>sameId(x.id,m.id)?m:x);
  if(c.searchResults?.some(x=>sameId(x.id,m.id)))c.searchResults=c.searchResults.map(x=>sameId(x.id,m.id)?m:x);
  if(c.items){
    const ordered=!c.items.length||RT.compareIds(c.items.at(-1).id,m.id)<0;
    const i=ordered?-1:c.items.findIndex(x=>sameId(x.id,m.id));
    if(i>=0&&sameFields(c.items[i],m))return;
    c.items=c.items.slice();
    if(i>=0)c.items[i]=m;
    else if(!c.history?.some(x=>sameId(x.id,m.id))){c.items.push(m);if(!ordered)c.items.sort((a,b)=>RT.compareIds(a.id,b.id));if(c.history?.length&&c.items.length>100)c.history=mergeRows(c.history,c.items.slice(0,-100)).slice(-HISTORY_CAP);c.items=c.items.slice(-100);}
    c.detailTime=0;
    queuePaint(c);
  }else if(current(c)&&!c.pending)loadChat().catch(reportAsync);
}
const rowState=new WeakMap();
function renderChat(messages,receipts,reactions){
  chatCache=messages;chatReceipts=receipts;chatReactions=reactions;
  const search = ($("chatSearch")?.value || "").trim().toLocaleLowerCase("ar");
  const visible = conversation().searchResults!=null?messages:messages.filter(m => !search || [m.body || "", names[m.user_id] || ""].join(" ").toLocaleLowerCase("ar").includes(search));
  const byId = new Map(messages.map(m => [String(m.id), m]));
  const renderedConversation=conversation(),savedIds=new Set(getSaved(renderedConversation).map(String));
  const grouped = records => {const by=new Map();for(const r of records){const k=String(r.message_id);if(!by.has(k))by.set(k,[]);by.get(k).push(r);}return by;};
  const reactionsById=grouped(reactions),receiptsById=grouped(receipts);
  const list=$("messages");
  closeReactionMenu();
  const prev=list.scrollTop;
  const anchor=list.scrollHeight-list.clientHeight-prev>=65&&list.dataset.room===String(peer||channelRoom)&&list.children.length?
     (()=>{
        const y=list.getBoundingClientRect?.().top;if(!Number.isFinite(y))return null;
        let lo=0,hi=list.children.length;
        while(lo<hi){const i=(lo+hi)>>1;if(list.children[i].getBoundingClientRect().bottom<=y)lo=i+1;else hi=i}
        return list.children[lo];
     })():null;
  const oldTop=anchor?.getBoundingClientRect?.().top;
  const bottom=list.scrollHeight-list.clientHeight-prev<65;
  const prior=new Map(Array.from(list.children,n=>[String(n.dataset.id),n]));
  const scope=JSON.stringify([renderedConversation.key,me.name,canManage(),canPinShared(renderedConversation),names]);
  const rows=visible.map(m => {
    const id=String(m.id),old=prior.get(id),state=old&&rowState.get(old);
    // Message updates replace the row object. Skip serialization for unchanged plain rows.
    const plain=!m.reply_to&&!savedIds.has(id)&&!renderedConversation.sharedPins?.has(id)&&!reactionsById.has(id)&&(m.user_id!==me.user_id||!receiptsById.has(id));
    const stamp=plain?m:JSON.stringify([m,byId.get(String(m.reply_to)),savedIds.has(id),renderedConversation.sharedPins?.has(id),reactionsById.get(id),m.user_id===me.user_id?receiptsById.get(id):null]);
    if(state&&state.chat===renderedConversation&&state.scope===scope&&state.stamp===stamp)return old;
    const mine = m.user_id === me.user_id, li = el("li", "", (mine ? "mine " : "") + (m.urgent ? "urgent" : ""));
    li.dataset.id = m.id;
    const meta = el("div", "", "message-meta");
    const author = el("b", names[m.user_id] || "عضو", "message-author");
    const timestamp = el("small", when(m.created_at), "message-time");
    timestamp.dir = "ltr";
    meta.append(author, timestamp);
    if (m.edited_at) meta.append(el("small", "معدّلة", "message-edited"));
    li.append(meta);
    if (m.reply_to && byId.has(String(m.reply_to))) {
      const original = byId.get(String(m.reply_to));
      li.append(el("div", "↪ " + (names[original.user_id] || "عضو") + ": " + (original.body || "مرفق"), "message-quote"));
    }
    if (m.body) {const body=el("div","","message-body");body.append(linkify(m.body));li.append(body);if(!m.recipient&&isMentioned(m.body,me.name))li.classList.add("mention-highlight");}
    extras(li, m);
    const reactions = reactionsById.get(String(m.id))||[];
    if (reactions.length) {
      const strip = el("div", "", "reaction-strip");
      CHAT_REACTIONS.forEach(emoji => {
        const group = reactions.filter(r => r.emoji === emoji);
        if (!group.length) return;
        strip.append(small(emoji + " " + group.length, () => toggleReaction(m.id, emoji)));
      });
      li.append(strip);
    }
    // قائمة التفاعلات تظهر عند كلك يمين، أو ضغط مطوّل على الجوال.
    li.addEventListener("contextmenu", event => {
      event.preventDefault();
      openReactionMenu(m.id, event.clientX, event.clientY);
    });
    let longPressTimer = null;
    li.addEventListener("touchstart", event => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0], x = touch.clientX, y = touch.clientY;
      longPressTimer = setTimeout(() => openReactionMenu(m.id, x, y), 550);
    }, { passive: true });
    li.addEventListener("touchmove", () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
    }, { passive: true });
    ["touchend", "touchcancel"].forEach(type => li.addEventListener(type, () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
    }, { passive: true }));
    const actions=el("div","","message-actions");
    actions.append(small("رد", () => setReply(m)));
    if (mine && m.body&&!m.locked) actions.append(small("تعديل", () => editMessage(m)));
    actions.append(small("نسخ", () => copyMessage(m)));
    actions.append(small(savedIds.has(String(m.id))?"إلغاء حفظ":"📌 حفظ لي",()=>toggleSaved(m)));
    if(renderedConversation.sharedPins?.has(String(m.id)))li.append(el("small","📌 مثبتة للجميع","shared-pin"));
    if(canPinShared(renderedConversation))actions.append(small(renderedConversation.sharedPins?.has(String(m.id))?"إلغاء التثبيت المشترك":"تثبيت للجميع",()=>toggleSharedPin(m)));
    if (mine || (!m.recipient && canManage())) actions.append(small("حذف", () => deleteMessage(m, li)));
    li.append(actions);
    if (mine) {
      const receipts = receiptsById.get(String(m.id))||[];
      const delivered = receipts.filter(r => r.delivered_at);
      const read = receipts.filter(r => r.read_at);
      const statusLines = [];
      read.forEach(r => statusLines.push("👁️ " + (names[r.user_id] || "عضو") + " · شاهدها " + when(r.read_at)));
      delivered.filter(r => !r.read_at).forEach(r => statusLines.push("✓✓ " + (names[r.user_id] || "عضو") + " · استلمها " + when(r.delivered_at)));
      const status = el("small", statusLines.length ? statusLines.join(" | ") : "✓ أُرسلت", "message-receipt");
      status.title = "حالة استلام ومشاهدة الرسالة";
      li.append(status);
    }
    rowState.set(li,{chat:renderedConversation,scope,stamp});
    return li;
  });
  // Row callbacks can outlive this render. Release all links to previous DOM rows.
  prior.clear();
  if(list.insertBefore){
    const keep=new Set(rows);
    for(const node of Array.from(list.children))if(!keep.has(node))node.remove();
    rows.forEach((row,i)=>{if(list.children[i]!==row)list.insertBefore(row,list.children[i]||null)});
  }else list.replaceChildren(...rows);
  if (!visible.length) {
    const label = renderedConversation.searchPending ? "جارٍ البحث…"
      : renderedConversation.savedView ? "لا توجد رسائل محفوظة هنا"
      : renderedConversation.sharedView ? "لا توجد رسائل مثبتة هنا"
      : search || renderedConversation.searchResults!=null ? "لا توجد رسائل تطابق البحث"
      : "لا توجد رسائل في هذه المحادثة";
    const empty = el("li", label, "chat-empty");
    empty.setAttribute("role","status");
    list.append(empty);
  }
  const shift=anchor?.isConnected&&Number.isFinite(oldTop)?anchor.getBoundingClientRect().top-oldTop:0;
  list.scrollTop=bottom||list.dataset.room!==String(peer||channelRoom)?list.scrollHeight:prev+shift;
  list.dataset.room=String(peer||channelRoom);
}

function setReply(m) {
  if(!me||closingSession||page!=="chat"||!belongs(m,me.user_id,peer,channelRoom))return;
  replyingTo = m;
  const box = $("replyPreview");
  box.hidden = false;
  box.replaceChildren(el("span", "رد على " + (names[m.user_id] || "عضو") + ": " + (m.body || "مرفق")));
  box.append(small("إلغاء", () => clearReply()));
  $("text").focus();
}
function clearReply() {
  replyingTo = null;
  const box = $("replyPreview");
  if (box) { box.hidden = true; box.replaceChildren(); }
}
async function editMessage(m) {
  if(!me||closingSession||m.user_id!==me.user_id)return;
  const next = await ask("عدّل نص الرسالة:", { value: m.body || "", maxLength: 500 });
  if (!me||closingSession||m.user_id!==me.user_id||next === null || !String(next).trim() || next === m.body) return;
  const edited=m.sealed_dm?await PrivateChat.seal(String(next).trim(),m.recipient,m.urgent,null,m):{body:String(next).trim()};
  check(await db.from("messages").update({ ...edited, edited_at: new Date().toISOString() }).eq("id", m.id).eq("user_id", me.user_id));
  conversation().updated=0;conversation().detailTime=0;await loadChat(true);
}
async function copyMessage(m) {
  try { await navigator.clipboard.writeText(m.body || ""); say("تم نسخ نص الرسالة."); }
  catch { say("تعذر النسخ من هذا الجهاز."); }
}
let activeReactionMenu = null;
function closeReactionMenu() {
  if (activeReactionMenu) activeReactionMenu.remove();
  activeReactionMenu = null;
}
function openReactionMenu(messageId, x, y) {
  closeReactionMenu();
  const menu = el("div", "", "reaction-context-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "اختر تفاعلاً");
  CHAT_REACTIONS.forEach(emoji => {
    const button = el("button", emoji, "reaction-option");
    button.type = "button";
    button.setAttribute("aria-label", "تفاعل " + emoji);
    button.onclick = async event => {
      event.stopPropagation();
      closeReactionMenu();
      try { await toggleReaction(messageId, emoji); }
      catch (error) { say(error.message); }
    };
    menu.append(button);
  });
  document.body.append(menu);
  const margin = 8, rect = menu.getBoundingClientRect();
  menu.style.left = Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin)) + "px";
  menu.style.top = Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin)) + "px";
  activeReactionMenu = menu;
}
document.addEventListener("pointerdown", event => {
  if (activeReactionMenu && !activeReactionMenu.contains(event.target)) closeReactionMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeReactionMenu();
});
window.addEventListener("scroll", closeReactionMenu, true);

async function toggleReaction(messageId, emoji) {
  if(!me||closingSession||page!=="chat"||!chatCache.some(m=>sameId(m.id,messageId))||!CHAT_REACTIONS.includes(emoji))return;
  const existing = chatReactions.find(r => r.message_id === messageId && r.user_id === me.user_id && r.emoji === emoji);
  if (existing) check(await db.from("message_reactions").delete().eq("message_id", messageId).eq("user_id", me.user_id).eq("emoji", emoji));
  else check(await db.from("message_reactions").insert({ message_id: messageId, user_id: me.user_id, emoji }));
  conversation().updated=0;conversation().detailTime=0;await loadChat(true);
}

async function deleteMessage(m, li) {
  if(!me||closingSession||!(m.user_id===me.user_id||(!m.recipient&&canManage())))return;
  if (!await ask(m.recipient ? "تحذف الرسالة نهائياً من الطرفين؟" : "تحذف الرسالة من الشات للجميع؟")) return;
  if(!me||closingSession||!(m.user_id===me.user_id||(!m.recipient&&canManage())))return;
  check(await db.from("messages").delete().eq("id", m.id));
  messageDeleted({id:m.id});
  li.remove();
  // صورة الرسالة الخاصة تنمسح من التخزين أيضاً
  if(m.sealed_dm?.file)await PrivateChat.remove(m);
  else if (m.recipient && m.image) await db.storage.from("clan").remove([m.image]);
  $("text").focus();
}
function messageDeleted({ id }) {
  if(!me||closingSession||id==null)return;
  if(viewerMessage&&sameId(viewerMessage.id,id))closeImageViewer();
  for(const c of conversations.values()){
    if(c.pending){c.revision++;c.needsReload=true;}
    let removed=false;for(const k of ["items","history","searchResults"]){if(c[k]?.some(m=>sameId(m.id,id))){c[k]=c[k].filter(m=>!sameId(m.id,id));removed=true;}}
    if(removed){c.revision++;c.detailTime=0;paint(c);}
  }
  if(me&&page==="chat"&&!conversation().items)conversation().pending?.then(()=>loadChat()).catch(reportAsync);
}

async function sendMessage(body, urgent, to, extra = {}, rm=channelRoom, reply=replyingTo?.id||null) {
  if(!me||closingSession)throw new Error("الجلسة غير متاحة");
  const user=me.user_id;
  const cleanBody = String(body || "").trim();
  if(to&&!extra.sealed_dm)throw Error("التشفير مطلوب");
  if (!cleanBody && !extra?.image&&!extra.sealed_dm) throw new Error("اكتب رسالة قبل الإرسال.");
  const { data } = check(await db.from("messages")
    .insert({ body: to ? "🔒" : cleanBody, urgent, recipient: to, room: to ? "general" : rm, reply_to: reply, ...extra })
    .select("*").single());
  if(me?.user_id!==user||closingSession)return data;
  if(page==="chat"&&peer===to&&(to||channelRoom===rm)&&sameId(replyingTo?.id||null,reply))clearReply();
  applyMessage(await PrivateChat.open(data));
  // لا نربط تفريغ خانة الكتابة ببطء خدمة الإشعارات أو تعطلها.
  notify({ action: "message", id: data.id }).catch(() => {});
  return data;
}

function incoming(m) {
  if (!me || closingSession || !m || m.user_id === me.user_id || (m.recipient && m.recipient!==me.user_id)) return;
  if (!firstDelivery(m.id)) return;
  queueReceipts([m], page === "chat" && reading() && (peer || channelRoom) === (m.recipient ? m.user_id : m.room));
  const key = m.recipient ? m.user_id : m.room;
  if(!window.clanDesktop?.notify){if (m.urgent) playUrgentSound(); else playMessageSound();}
  desktopNotify((m.recipient?"خاص • ":"")+(m.urgent ? "🆘 ابي فزعه! — " : !m.recipient&&isMentioned(m.body,me.name)?"إشارة إليك من ":"رسالة من ") + (names[m.user_id] || "عضو"), m.recipient ? "افتح التطبيق لقراءة الرسالة الخاصة" : m.body || "🖼️ صورة", { action: "message", from: m.user_id, to: m.recipient, urgent:m.urgent, room:m.room, eventId:"message:"+m.id });
  if (!(page === "chat" && (peer || channelRoom) === key && reading())) { unread[key] = (unread[key] || 0) + 1; refreshPresenceSoon(); }
  if (m.urgent) { say("🆘 ابي فزعه! " + (names[m.user_id] || "") + ": " + m.body); navigator.vibrate?.([90, 60, 90]); }
}

const loadOrders=RT.serialRefresh(async function(){
  if(!me||closingSession)return;
  const user=me.user_id;
  const { data, error } = await db.from("orders").select("id,body,pinned,created_at").order("id", { ascending: false }).limit(50);
  if (error) throw error;
  if(me?.user_id!==user||closingSession)return;
  $("pinned").replaceChildren(...data.filter(o => o.pinned).slice(0, 3).map(o => el("div", "📌 " + o.body, "pinned")));
  $("orderList").replaceChildren(...data.map(o => {
    const li = el("li"); li.append(el("small", (o.pinned ? "📌 " : "") + when(o.created_at)), linkify(o.body));
    if (canManage()) li.append(small(o.pinned ? "إلغاء التثبيت" : "تثبيت", async () => { check(await db.from("orders").update({ pinned: !o.pinned }).eq("id", o.id)); await loadOrders(); }));
    if (canManage()) li.append(small("حذف", () => remove("orders", o.id, loadOrders)));
    return li;
  }));
});

function renderMemberLists() {
  const data = members;
  $("memberList").replaceChildren(...data.map(m => {
    const rank = rankOf(m);
    const li = el("li", m.name + " — " + memberRankLabel(m));
    // قائد الكلان ثابت: لا نعرض له قائمة تغيير الرتبة ولا نسمح بنقل القيادة من الواجهة.
    if (canManage() && rank !== "leader" && m.user_id!==me.user_id && (isLeader() || rank==="member")) {
      if(isLeader()){
      const select = el("select");
      [["member", "عضو"], ["deputy", "نائب القائد"]].forEach(([v, label]) => {
        const option = el("option", label); option.value = v; select.append(option);
      });
      select.value = rank;
      select.onchange = async () => {
        const requested = select.value;
        if(!isLeader()||m.user_id===me?.user_id||rankOf(m)==="leader"||!["member","deputy"].includes(requested)){select.value=rank;return;}
        if(rank==="deputy"&&requested==="member"&&!m.planner&&!await ask("تحويل "+m.name+" إلى عضو وحذف تخطيطه في لوتي نهائيًا؟")){select.value=rank;return;}
        select.disabled=true;
        try {
          check(await db.rpc("set_member_rank", { target: m.user_id, new_rank: requested }));
          await loadMembers(); drawChats();
          say("تم حفظ الرتبة بعد تأكيد الخادم.");
        } catch (e) {select.value=rank;say("تعذر حفظ الرتبة: "+e.message);}
        finally{select.disabled=false;}
      };
      select.setAttribute("aria-label","رتبة "+m.name);
      li.append(select);
      }
      if(isLeader()&&rank==="member")li.append(small(m.planner?"سحب محنك":"منح محنك",async()=>{
        if(!isLeader()||!await ask(m.planner?"سحب محنك من "+m.name+" وحذف جميع رسوماته ونصوصه في لوتي نهائيًا؟ دبابيسه تبقى.":"منح رتبة محنك • "+m.name+"؟"))return;
        const q=db.from("clan_planners");
        const op=m.planner?q.delete().eq("user_id",m.user_id):q.insert({user_id:m.user_id});
        check(await op.select("user_id").single());
        await loadMembers();drawChats();say("تم تحديث صلاحية التخطيط.");
      }));
      if(canEditAlertPermission(m)) li.append(small(m.can_alert?"سحب إذن الاستنفار":"منح إذن الاستنفار",async()=>{
        const allowed=!m.can_alert;
        if(!await ask((allowed?"منح ":"سحب ")+"إذن الاستنفار • "+m.name+"؟"))return;
        if(!canEditAlertPermission(m) || allowed!==!m.can_alert)return;
        check(await db.rpc("set_can_alert",{target:m.user_id,allowed}));
        await loadMembers();say("تم تحديث إذن الاستنفار.");
      }));
      if (isLeader() && m.user_id !== me.user_id) li.append(small("كلمة سر جديدة", async () => {
        const password = await ask(`كلمة سر جديدة لـ ${m.name} (6 أحرف أو أكثر)`, { type: "password", minLength: PASSWORD_MIN, required: true, autocomplete: "new-password" });
        if (!password) return;
        validateNewPassword(password);
        const r = await fn("members", { action: "reset_password", user_id: m.user_id, password });
        say(`تم. اسم دخوله: ${r.username} — أرسل له كلمة السر الجديدة.`);
      }));
      if (rank !== "leader" && m.user_id !== me.user_id) li.append(small("حذف العضو", async () => {
        if (!await ask("حذف " + m.name + "؟")) return;
        await fn("members", { action: "remove", user_id: m.user_id }); await loadMembers(); drawChats();
      }));
    }
    return li;
  }));
  if ($("rankList")) $("rankList").replaceChildren(...data.map(m => {
    const li = el("li", `${m.name}: ${roleName(m)}`);
    return li;
  }));
}
// Canonical order shared by permissions, private conversations and the roster.
function compareClanMembers(a,b){
  const priority=m=>rankOf(m)==='leader'?0:rankOf(m)==='deputy'?1:canPlan(m)?2:3;
  const seniority=m=>{
    const t=Date.parse(m.joined_at);
    return Number.isFinite(t)?t:Infinity;
  };
  return priority(a)-priority(b)||seniority(a)-seniority(b)||
    String(a.user_id).localeCompare(String(b.user_id));
}
let membersFetchedAt=0;
const loadMembers=RT.serialRefresh(async function(){
  if(closingSession)return;
  let result=await db.from("members").select("*,clan_planners(user_id)");
  if(result.error?.code==="PGRST200")result=await db.from("members").select("*");
  const data=check(result).data.map(({clan_planners,...row})=>({...row,planner:Array.isArray(clan_planners)?!!clan_planners.length:!!clan_planners}));
  membersFetchedAt=Date.now();
  if(closingSession)return;
  members = data.sort(compareClanMembers); names = Object.fromEntries(members.map(m => [m.user_id, m.name]));
  if (me) {
    const mine = members.find(m => m.user_id === me.user_id);
    if (!mine) { await revokeLocalSession();return; } // انحذف من الكلان
    me = mine; applyRole();fillChatPeople();
    if(page==="alerts")refreshAlertsSoon();
    if (peer && !names[peer]) open_("chat");
  }
  renderMemberLists();
});
function applyRole() {
  const permitted=canManage()||!!me?.can_alert;
  for(const id of ["alarm","urgent","alertForm"])$(id).hidden=!permitted;
  $("alertPermission").hidden=permitted;
  if(!permitted)$("urgent").setAttribute("aria-pressed","false");
  updateMeLabel();
  window.dispatchEvent(new Event("clan-permission"));
  document.querySelectorAll('nav [data-page="ranks"]').forEach(e => e.hidden = !canManage());
  document.querySelectorAll(".admin").forEach(e => e.hidden = !isLeader());
  document.querySelectorAll(".manager").forEach(e => e.hidden = !canManage());
  $("auditNav").hidden = !canSeeAudit();
  $("rankManagement").hidden = !canManage();
  if ((page === "ranks" && !canManage()) || (page === "audit" && !canSeeAudit())) open_("chat");
}

// رنين المكالمة والتطبيق مفتوح
function beep() {
  try {
    const a = getSoundContext(); if (!a) return;
    const o = a.createOscillator(), gain = a.createGain();
    o.type = "sine"; o.frequency.value = 520; gain.gain.setValueAtTime(0.0001, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.07, a.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.16);
    o.connect(gain); gain.connect(a.destination); o.start(); o.stop(a.currentTime + 0.17);

  } catch {}
}
let ringDeadline,ringId;
window.clanDesktop?.onRingDismiss?.(id=>{if(id&&id===ringId)stopRing()});
function stopRing() { clearTimeout(ringDeadline);if(ringId)window.clanDesktop?.stopRing?.(ringId);ringId=null; clearInterval(ringer); ringer = null; $("ring").hidden = true; window.clanDesktop?.setUpdateBusy?.(!!(typeof call!=="undefined"&&call||typeof joining!=="undefined"&&joining)); }
function ring({ from, to }, clicked=false) {
  if (!me || closingSession || !from || from === me.user_id || (to && to !== me.user_id) || call) return;
  if(!clicked && ringer && ringFrom === (to ? from : null)) return;
  if(clicked){if(ringer)$("ring").hidden=false;return;}
  stopRing(); ringFrom = to ? from : null;
  ringId="ring:"+from+":"+Date.now();
  desktopNotify("📞 مكالمة", (names[from] || "عضو") + " يتصل",{action:"call",from,to,expires:Date.now()+15000,eventId:ringId});
  $("ringtext").textContent = "📞 " + (names[from] || "عضو") + (to ? " يتصل عليك" : " بدأ مكالمة الكلان");
  $("ring").hidden = false;
  if(!window.clanDesktop)beep();
  ringer = setInterval(() => { if(!window.clanDesktop)beep(); navigator.vibrate?.([70]); }, 2600);
  ringDeadline=setTimeout(stopRing,15000);
  window.clanDesktop?.setUpdateBusy?.(true);
}

// الإشعارات
async function pushOn(ask) {
  if (!("PushManager" in window) || !("Notification" in window) || !navigator.serviceWorker) {
    if (ask) say("هذا الجهاز لا يدعم إشعارات الويب. ثبّت التطبيق أو استخدم نسخة ويندوز.");
    return;
  }
  if (ask && Notification.permission !== "granted") await Notification.requestPermission();
  if (Notification.permission !== "granted") {
    if (ask) say("فعّل الإشعارات من إعدادات الجهاز ثم أعد المحاولة.");
    return;
  }
  const reg = await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error("تعذّر تشغيل خدمة الإشعارات")),12000))]);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await fn("push", { action: "key" });
    const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
  }
  const saved = await fn("push", { action: "subscribe", sub: sub.toJSON() });
  if (!saved?.ok) throw new Error("لم يتم حفظ اشتراك الإشعارات على الخادم.");
  $("bell").hidden = true;
  $("pushState").textContent="تم حفظ اشتراك هذا الجهاز على الخادم";
  if (ask) {
    await reg.showNotification("CLAN 9QR", { body: "تجربة محلية لإشعارات هذا الجهاز.", icon: "icon-192.png", tag: "clan-push-ready", renotify: false, dir: "rtl", lang: "ar" });
    say("تم تفعيل الإشعارات على هذا الجهاز.");
  }
}
function updateMeLabel() {
  if(!me)return;
  const rank=rankOf(me),role=roleName(me);
  $("me").replaceChildren(el("b",me.name),document.createTextNode(" · "),el("span",role));
  $("railName").textContent=me.name;
  $("railRole").textContent=rank==="leader"?"♛":role;$("railRole").title=role;
}

async function start(user) {
  if(startedUser===user.id)return;
  if(starting)return starting;
  starting=startSession(user).catch(async e=>{
    startedUser=null;clearInterval(window.__clanLastSeenTimer);endSync();stopFeatures();stopMessaging();stopVoiceTest();
    for(const ch of [liveChannel,room])if(ch)db.removeChannel(ch).catch(()=>{});
    liveChannel=room=null;me=null;
    window.clanDesktop?.resetNotifications?.();
    $("roomFilter").value="";$("onlyUnread").setAttribute("aria-pressed","false");$("app").hidden=true;$("login").hidden=false;$("splash").hidden=true;
    throw e;
  }).finally(()=>{starting=null;});
  return starting;
}
async function startSession(user){
  await Promise.all([loadMembers(),db.realtime.setAuth()]);
  me = members.find(m => m.user_id === user.id);
  if (!me) { await db.auth.signOut(); $("login").hidden = false; return say("حسابك ما عنده إذن دخول."); }
  PrivateChat.start(user.id);
  beginSync();
  startedUser=user.id;
  // Save a real, confirmed last-seen value. Selecting the updated row is
  // important: PostgREST can return no error when RLS updates zero rows.
  let lastSeenSaving = false, lastSeenAt=0;
  saveLastSeen = async (force=false) => {
    if(!force&&Date.now()-lastSeenAt<12000)return true;
    if (!me || lastSeenSaving || navigator.onLine===false || closingSession) return false;
    const userId=me.user_id;
    lastSeenSaving = true;
    const stamp = new Date().toISOString();
    try {
      const { data, error } = await db.from("members")
        .update({ last_seen: stamp })
        .eq("user_id", userId)
        .select("user_id, last_seen")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("لم تسمح صلاحيات قاعدة البيانات بتحديث آخر ظهور للعضو.");
      if(me?.user_id!==userId||closingSession)return false;
      lastSeenAt=Date.now();me.last_seen = data.last_seen || stamp;
      const own = members.find(m => m.user_id === me.user_id);
      if (own) own.last_seen = me.last_seen;
      if (page === "roster"&&!document.hidden) refreshPresenceSoon();
      return true;
    } catch (error) {
      console.warn("CLAN last_seen update failed:", error);
      return false;
    } finally {
      lastSeenSaving = false;
    }
  };
  saveLastSeen();
  if (window.__clanLastSeenTimer) clearInterval(window.__clanLastSeenTimer);
  window.__clanLastSeenTimer = setInterval(() => { if (me && (!presenceIsCurrent() || Date.now()-lastSeenAt>=90000)) saveLastSeen(); }, 30000);
  $("login").classList.add("login-exit");
  $("app").classList.add("app-arrive");
  $("login").hidden = true; $("app").hidden = false;
  const entryVideo = $("entryVideo"); if (entryVideo) { entryVideo.pause(); entryVideo.hidden = true; entryVideo.querySelector("source")?.remove?.(); entryVideo.load?.(); }
  requestAnimationFrame(() => requestAnimationFrame(() => $("app").classList.remove("app-arrive")));
  setTimeout(() => $("login").classList.remove("login-exit"), 420);
  renderMemberLists();
  $("displayname").value = me.name || "";
  $("newusername").value = $("newusername").defaultValue = (user.email || "").split("@")[0].replace(/[^a-z0-9_]/gi, "").toLowerCase();
  updateMeLabel();
  applyRole();fillChatPeople();
  liveChannel = db.channel("data")
    .on("postgres_changes", { event: "*", schema: "public", table: "members" }, onMemberChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "clan_planners" }, refreshMembersSoon)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, p => remoteMessage(p.new,true))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, p => {latestEvent.delete(p.old.id);messageDeleted(p.old)})
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, p=>remoteMessage(p.new))
    .on("postgres_changes", { event: "*", schema: "public", table: "message_receipts" }, scheduleChat)
    .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, scheduleChat)
    .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refreshOrdersSoon)
    .subscribe(linkStatus);
  room = db.channel("online", { config: { private: true, presence: { key: me.user_id } } });
  const presenceRoom = room;
  room.on("broadcast",{event:"typing"},({payload})=>acceptTyping(payload)).on("broadcast", { event: "ring" }, ({ payload }) => {if(me&&!closingSession&&payload?.from)ring(payload);})
    .on("presence", { event: "sync" }, () => {
      if(closingSession || room !== presenceRoom)return;
      online = new Set(Object.keys(presenceRoom.presenceState()));
      presenceReady = true; window.dispatchEvent(new Event("clan-audience"));renderPeerPresence(); refreshPresenceSoon();
    })
    .subscribe(s => {
      if(closingSession || room !== presenceRoom)return;
      if(s === "SUBSCRIBED") presenceRoom.track({}).catch(reportAsync);
      else {presenceReady = false;renderPeerPresence();refreshPresenceSoon();}
    });
  conversations.clear();open_("chat"); $("app").classList.remove("open");
  refreshOrdersSoon(); featuresStart();
  setupNotifications();
  if (DESKTOP) $("bell").hidden = true;
  else pushOn(false).catch(pushFailure);
  const q = new URLSearchParams(location.search);
  if (q.get("n")) { pendingNotif = { action: q.get("n"), from: q.get("from"), to: q.get("to") }; history.replaceState({}, "", location.pathname); }
  if (pendingNotif) { openFromNotif(pendingNotif); pendingNotif = null; }
}
// الضغط على الإشعار يفتح الصفحة المطلوبة بدون إعادة تحميل التطبيق.
let liveChannel, pendingNotif = null;
function openFromNotif(d) {
  if(closingSession||!d)return;
  if (!me) { pendingNotif = d; return; }
  const from = d.from && names[d.from] && d.from !== me.user_id ? d.from : null;
  if (d.action === "settings") {open_("settings");if(d.kind==="voice")document.querySelector('[data-panel="voicePanel"]').click();return;}
  if (d.to && d.to !== me.user_id) return;
  if (d.action === "message") { if(d.to&&!from){const uid=me.user_id;loadMembers().then(()=>{if(me?.user_id===uid&&!closingSession&&names[d.from])openFromNotif(d);}).catch(reportAsync);return;} open_("chat",d.to?from:null,d.to?channelRoom:ROOMS[d.room]?d.room:"general"); }
  else if (d.action === "alert") open_("alerts");
  else if (d.action === "notice") open_("orders");
  else if (d.action === "call" && from) { if(d.expires && Date.now()>d.expires)return say("انتهت مهلة الاتصال"); ring({ from, to: d.to ? me.user_id : null },true); }
}
navigator.serviceWorker?.addEventListener("message", e => { if (e.data?.type === "notif") openFromNotif(e.data.data || {}); });

function onSubmit(id, run) {
  $(id).addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $(id).querySelector("button:not([type=button])");
    if(btn.disabled||closingSession)return;
    btn.disabled = true; say("");
    try { await run(); } catch (err) { say(err.message||"تعذر تنفيذ الطلب"); }
    finally { btn.disabled = false; }
  });
}
onSubmit("login", async () => {
  let v = $("email").value.trim().toLowerCase();
  if (!v.includes("@")) v += "@clan.invalid";
  localStorage.setItem("clan.keep",$("remember").checked?"1":"0");
  const { data, error } = await db.auth.signInWithPassword({ email: v, password: $("pass").value });
  if (error) throw new Error("تعذر الدخول. تأكد من اسم المستخدم وكلمة السر.");
  $("pass").value = "";
  await start(data.user);
});
$("chatSearch")?.addEventListener("input", () => {
  if (page === "chat") renderChat(chatCache,chatReceipts,chatReactions);
});
onSubmit("send", async () => enqueueMessage());
onSubmit("post", async () => {
  if(!canManage())throw new Error("هذه الصلاحية للقائد والنائب فقط.");
  const body = $("order").value;
  check(await db.from("orders").insert({ body, pinned: $("pinit").checked }));
  $("order").value = "";
  await Promise.all([notify({ action: "notice", text: body }),loadOrders()]);
});
onSubmit("add", async () => {
  if(!canManage())throw new Error("هذه الصلاحية للقائد والنائب فقط.");
  const username = $("uname").value.trim().toLowerCase();
  const clanName = $("dname").value.trim();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("اسم المستخدم يجب أن يكون 3 أحرف على الأقل، وبحد أقصى 20، باستخدام الإنجليزية أو الأرقام أو _.");
  if (!clanName || clanName.length > 30) throw new Error("الاسم في الكلان مطلوب وبحد أقصى 30 حرفًا.");
  validateNewPassword($("upass").value);
  await fn("members", { action: "add", username, name: clanName, password: $("upass").value });
  $("add").reset(); await loadMembers(); drawChats(); say("تمت إضافة العضو.");
});

onSubmit("accountProfile", async () => {
  const displayName = $("displayname").value.trim();
  const username = $("newusername").value.trim().toLowerCase();
  if (!displayName || displayName.length > 30) throw new Error("اسم العرض مطلوب وبحد أقصى 30 حرفًا.");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("اسم الدخول يجب أن يكون 3 إلى 20 حرفًا إنجليزيًا أو رقمًا أو _.");
  check(await db.from("members").update({ name: displayName }).eq("user_id", me.user_id));
  if (username !== $("newusername").defaultValue) {
    await fn("members", { action: "change_username", username });
    await db.auth.refreshSession();
  }
  await loadMembers(); drawChats();
  $("displayname").value = me.name;
  $("newusername").value = $("newusername").defaultValue = username;
  say("تم تحديث اسم الدخول والاسم الظاهر.");
});
onSubmit("change", async () => {
  const password=validateNewPassword($("newpass").value);
  const { error } = await db.auth.updateUser({ password });
  if (error) {
    const message = String(error.message || "");
    if (/minimum.*length|password.*short|at least .+ characters/i.test(message)) {
      throw new Error("اختر كلمة سر أطول تستوفي متطلبات الحساب.");
    }
    throw error;
  }
  $("newpass").value = ""; say("تم تغيير كلمة السر.");
});
document.querySelectorAll("nav button[data-page]").forEach(b => b.onclick = () => open_(b.dataset.page));
$("back").onclick = () => $("app").classList.remove("open");
$("urgent").onclick = () => $("urgent").setAttribute("aria-pressed", String($("urgent").getAttribute("aria-pressed") !== "true"));
$("alarm").onclick = async () => {
  if($("alarm").disabled||!canSendAlert())return;
  if (!await ask("ترسل نداء فزعة لجميع أعضاء الكلان؟")) return;
  if(!canSendAlert())return;
  const button = $("alarm");
  button.disabled = true;noteAlertSend();
  try {
    // الفزعة تسجل في جدول التنبيهات حتى تصل لجميع الأعضاء عبر مسار التنبيه المخصص.
    const { data } = check(await db.from("alerts")
      .insert({ body: encodePriority("critical","🆘 ابي الفزعة! نحتاجكم الآن") })
      .select("id").single());
    document.body.classList.add("fazaa-flash");
    setTimeout(() => document.body.classList.remove("fazaa-flash"), 520);
    notify({ action: "alert", id: data.id }).catch(reportAsync);
    open_("alerts"); // onPage refreshes the list once
    say("تم تسجيل نداء الفزعة وإرسال طلب إشعار لجميع أعضاء الكلان.");
  } catch (e) {
    say("تعذر إرسال الفزعة: " + e.message);
  } finally {
    button.disabled = false;
  }
};
$("answer").onclick = () => { stopRing(); open_("chat", ringFrom); joinCall().catch(e => say(e.message)); };
$("ignore").onclick = stopRing;
$("bell").onclick = () => pushOn(true).catch(e => say(e.message));
$("out").onclick = () => leaveSession("local");
$("outAll").onclick = () => leaveSession("global");
async function leaveSession(scope){
  // Persist the final activity timestamp before the auth session is cleared.
  if(closingSession||$("out").disabled)return;
  if(scope==="global"&&!await ask("تسجيل الخروج من جميع الأجهزة؟ قد تبقى الجلسات الأخرى نشطة حتى انتهاء رمز الدخول."))return;
  if(msgOutbox.length&&!await ask("لديك رسائل معلّقة ستُفقد عند الخروج. هل تريد المتابعة؟"))return;
  if(closingSession||$("out").disabled)return;
  $("outAll").disabled=$("out").disabled=true;
  try {
  await saveLastSeen(true);
  try { const sub = DESKTOP?null:await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
  if (sub) { await fn("push", { action: "unsubscribe", endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } }catch(err){console.warn("Push cleanup failed")}
  const {error}=await db.auth.signOut({scope});
  if(error)throw error;
  closingSession=true;
  stopRing();hangUp();stopFeatures();stopMessaging();stopVoiceTest();endSync();
  clearInterval(window.__clanLastSeenTimer);clearTimeout(receiptTimer);receiptQueue.clear();receiptKnown.clear();
  PrivateChat.stop();closeImageViewer();conversations.clear();imageLinks.clear();window.clanDesktop?.resetNotifications?.();
  localStorage.removeItem("clan.keep");location.reload();
  }catch(e){say("تعذّر تسجيل الخروج. أعد المحاولة عند عودة الشبكة.");$("outAll").disabled=$("out").disabled=false;}
};
// Lifecycle hooks are registered once: save activity on tab hide/return and refresh live data on return.
document.addEventListener("visibilitychange", () => {
  if (!me||closingSession) return;
  saveLastSeen();
  if (!document.hidden) { loadOrders().catch(reportAsync); if (page === "chat") {const c=conversation();if(c.items)paint(c);loadChat().catch(reportAsync);} }
});
// Best-effort final save when the browser is navigating away; the adaptive heartbeat remains the fallback.
window.addEventListener("pagehide", () => { if (me) saveLastSeen(true); });
window.addEventListener("focus",()=>{
  if(!me||closingSession||page!=="chat")return;
  unread[peer||channelRoom]=0;refreshPresenceSoon();loadChat().catch(reportAsync);
});

function playEntryVideo() {
  const video = $("entryVideo");
  if (!video) return;
  if(video.hidden||document.hidden||$("splash").hidden){video.pause();return;}
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { video.pause(); return; }
  video.play()?.catch(() => {});
}
document.addEventListener("visibilitychange", playEntryVideo);
async function play9qrIntro() {
  // Audio file is the user's own supplied falcon recording. Keep it attached to DOM.
  const audio = $("introFalcon");
  if (!audio) return;
  audio.pause(); audio.currentTime = 0; audio.volume = 0.22;
  let playTimer, endTimer, done;
  try {
    await Promise.race([audio.play(),new Promise((_,reject)=>{playTimer=setTimeout(()=>reject(new Error("audio timeout")),800);})]);
    await new Promise(resolve=>{done=resolve;audio.addEventListener("ended",done,{once:true});endTimer=setTimeout(resolve,2600);});
  } catch (_) { /* Audio must not block entry. */ }
  finally {clearTimeout(playTimer);clearTimeout(endTimer);if(done)audio.removeEventListener("ended",done);audio.pause();}
}

// نتصل فوراً في الخلفية حتى توصل الفزعات والرسائل بدون الضغط على شاشة الدخول.
async function connectNow(user) {
  try { await start(user); }
  catch(e) { $("splash").hidden=true; if($("app").hidden)$("login").hidden=false; say(e.message||"تعذر الاتصال"); }
}
window.addEventListener("DOMContentLoaded", async () => {
  $("app").hidden = true;
  $("login").hidden = true;
  $("splash").hidden = false;
  new Image().src="hawk-background.webp";
  $("remember").checked=remembered();
  try {
    const {data:{session}}=await Promise.race([db.auth.getSession(),new Promise((_,reject)=>setTimeout(()=>reject(new Error("تعذر استعادة الجلسة")),5000))]);
    if(session){
      $("splash").hidden=true;
      await connectNow(session.user);
      return;
    }
  } catch (err) { $("splash").hidden=false; say(err.message); /* لا نعرض التطبيق حتى لو تعذر تنظيف جلسة قديمة */ }

  playEntryVideo();
  $("enterApp").addEventListener("click", async () => {
    playEntryVideo();$("enterApp").disabled = true;
    getSoundContext()?.resume().catch(() => {});
    $("enterApp").textContent = "أهلًا بك في 9QR…";
    if ($("banner").hidden) play9qrIntro().catch(console.warn);
    $("splash").classList.add("splash-out");
    setTimeout(() => {
      $("splash").hidden = true;
      $("login").hidden = false;
      $("entryVideo").pause();
      $("email").focus();
      $("enterApp").disabled = false;
    }, 360);
  }, { once: true });
});

const refreshOrdersSoon=RT.debounce(()=>loadOrders(),200,1200);
const refreshMembersSoon=RT.debounce(async()=>{if(!me||closingSession)return;await loadMembers();if(me&&!closingSession){drawChats();if(page==="roster")drawRoster();}},200,1200);
const refreshPresenceSoon=RT.debounce(()=>{if(me&&!closingSession){drawChats();if(page==="roster")drawRoster();}},160,900);
function onMemberChange(event){
  if(!me||closingSession)return;
  const row=event?.new,old=members.find(m=>m.user_id===row?.user_id);
  if(event?.eventType==="UPDATE"&&old&&row&&Object.keys(old).every(k=>k==="planner"||k==="last_seen"||(k in row&&JSON.stringify(old[k])===JSON.stringify(row[k])))){
    old.last_seen=row.last_seen;
    if(me.user_id===old.user_id)me.last_seen=row.last_seen;
    if(page==="roster")refreshPresenceSoon();
    if(page==="chat" && peer===old.user_id)renderPeerPresence();
    return;
  }
  refreshMembersSoon();
}
function diagnosticText(){
  const d=RT.snapshot();
  return ["الإصدار: 4.4.0","الشبكة: "+(navigator.onLine===false?"غير متصلة":"متاحة"),"Realtime: "+(connected?"متصل":"غير متصل"),
    "الطلبات: "+d.requests+" | الجارية: "+d.pending+" | غير الناجحة: "+d.failed,
    "متوسط استجابة الطلب: "+d.averageMs+" ms",
    "وسيط آخر "+d.sampleSize+" طلبًا: "+d.medianMs+" ms • 90% خلال "+d.p90Ms+" ms",
    ...d.groups.map(g=>g.name+" • "+g.count+" طلب • "+g.averageMs+" ms • 95٪ من آخر 100 طلب أو أقل خلال "+g.p95Ms+" ms • فشل "+g.failed),
    "آخر فتح أو تبديل للخريطة حتى العرض: "+(d.mapMs==null?"لم يُقَس بعد":d.mapMs+" ms"),
    "معدل العرض أثناء الفحص: "+(d.fps==null?"لم يُقَس بعد":d.fps+" إطار/ث"),
    "الصوت: "+(call?$("callQuality").textContent:"لا توجد مكالمة"),
    "بث قلم لوتي: "+metrics.inkSent+" مرسل | "+metrics.inkReceived+" مستلم | "+metrics.inkFrames+" مزامنة جماعية",
    "أعلى طلبات متزامنة: "+d.peak,
    "استعادة الاتصال: "+d.reconnects+" | مهلات الشبكة: "+(d.timeouts||0),
    "ذاكرة JavaScript المستخدمة: "+(performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576)+" MB":"غير متاحة"),
    "المحادثات المحفوظة مؤقتاً: "+conversations.size+" / 16",
    "التبديل من الذاكرة: "+(d.lastSwitchMs==null?"لم يُقَس بعد":d.lastSwitchMs+" ms"),
    "الرسائل المستعادة: "+d.replayed,
    "قائمة الإرسال: "+msgOutbox.length+" | قنوات المحادثات: "+[...topicPool.keys()].filter(k=>!k.startsWith("ink:v1:")).length,
    "أخطاء داخلية مرصودة: "+d.errors].join("\n");
}
let samplingFrames=false;
function showDiagnostics(){
  const box=$("diagnostics");
  box.textContent=diagnosticText();readSystemMetrics().catch(reportAsync);
  if(samplingFrames||document.hidden||!box.getClientRects().length)return;
  samplingFrames=true;
  let first=null,count=0;
  function sample(t){
    if(document.hidden||!box.isConnected||!box.getClientRects().length){samplingFrames=false;return}
    if(first===null)first=t;else count++;
    if(t-first<1000){requestAnimationFrame(sample);return}
    samplingFrames=false;
    metrics.fps=Math.round(count*1000/(t-first));box.textContent=diagnosticText();
  }
  requestAnimationFrame(sample);
}
$("refreshDiagnostics").onclick=showDiagnostics;
new MutationObserver(()=>{
 if(!$("diagnosticsPanel").hidden&&$("diagnostics").getClientRects().length)showDiagnostics();
}).observe($("diagnosticsPanel"),{attributes:true,attributeFilter:["hidden"]});
$("copyDiagnostics").onclick=async()=>{try{await navigator.clipboard.writeText(diagnosticText());say("تم نسخ تقرير الأداء.");}catch{say("تعذر نسخ التقرير.");}};
window.addEventListener("error",()=>{metrics.errors++;});
window.addEventListener("unhandledrejection",()=>{metrics.errors++;});
