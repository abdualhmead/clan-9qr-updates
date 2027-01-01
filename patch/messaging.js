"use strict";
// Conversation history, search, typing and an explicit in-memory outbox.
const HISTORY_CAP=400, HISTORY_PAGE=50, OUTBOX_CAP=30;
const msgOutbox=[];
let outboxBusy=false, typingLease=null, typingTarget=null, typingSentAt=0,typingTimer=null,typingExpiry=null,typingAcquireTimer=null;
const typingUsers=new Map();
function scopeQuery(c,q){
  return c.who?q.or(`and(user_id.eq.${c.user},recipient.eq.${c.who}),and(user_id.eq.${c.who},recipient.eq.${c.user})`):q.is("recipient",null).eq("room",c.rm);
}
function mergeRows(...lists){
  const by=new Map();
  for(const list of lists)for(const m of list||[])if(m?.id!=null)by.set(String(m.id),m);
  return [...by.values()].sort((a,b)=>RT.compareIds(a.id,b.id));
}
function historyKey(c){return "9qr.clear."+c.key;}
function cutoff(c){try{return localStorage.getItem(historyKey(c))}catch{return null}}
function visibleRows(c){
  const rows=c.searchResults??(c.history?.length?mergeRows(c.history,c.items):(c.items||[])),last=cutoff(c);
  return last?rows.filter(m=>RT.compareIds(m.id,last)>0):rows;
}
$("hideHistory").onclick=async()=>{
  if(!me||page!=="chat")return;
  const c=conversation(),last=mergeRows(c.items,c.history).at(-1);
  if(!last||!visibleRows(c).length)return say("لا توجد رسائل ظاهرة للمسح");
  if(!await ask("إخفاء سجل هذه المحادثة حتى الآن على هذا الجهاز فقط؟ تقدر تسترجعه من خيارات البحث.")||!current(c))return;
  try{localStorage.setItem(historyKey(c),String(last.id))}catch{return say("تعذّر حفظ المسح على جهازك")}
  clearHistorySearch();
};
$("restoreHistory").onclick=()=>{
  if(!me||page!=="chat")return;
  const c=conversation();
  try{localStorage.removeItem(historyKey(c))}catch{return say("تعذّر الاسترجاع")}
  clearHistorySearch();refreshDetails(c).catch(reportAsync);
};
function resetChatTools(){
  $("chatSearch").value="";$("searchAuthor").value="";$("searchFrom").value="";$("searchTo").value="";
  $("searchStatus").textContent="";$("savedFilter").setAttribute("aria-pressed","false");
}
function updateChatTools(c){
  const active=c.searchResults!=null;
  const last=cutoff(c);$("restoreHistory").hidden=!last;
  $("loadOlder").hidden=active||!!(last&&RT.compareIds(mergeRows(c.history,c.items)[0]?.id??last,last)<=0)||!c.items?.length||c.noOlder;
  $("loadOlder").disabled=!!c.historyPending;
  $("loadOlder").textContent=c.historyPending?"جارٍ التحميل…":((c.history?.length||0)>=HISTORY_CAP?"بلغت حد السجل المؤقت":"تحميل رسائل أقدم");
  if((c.history?.length||0)>=HISTORY_CAP)$("loadOlder").disabled=true;
  if(active)$("searchStatus").textContent=(c.sharedView?"المثبتة للجميع: ":c.savedView?"المحفوظة على هذا الجهاز: ":"نتائج البحث: ")+visibleRows(c).length+(c.searchResults.length>=100?" (أحدث 100)":"");
  else if(!c.searchPending)$("searchStatus").textContent="";
  renderOutbox();
}
async function loadOlder(){
  if(!me||closingSession||page!=="chat")return;
  const c=conversation(),old=mergeRows(c.history,c.items);
  if(!old.length||c.historyPending||c.noOlder||c.searchResults!=null||(c.history?.length||0)>=HISTORY_CAP)return;
  const rev=c.revision,oldest=old[0].id,limit=Math.min(HISTORY_PAGE,HISTORY_CAP-(c.history?.length||0));
  c.historyPending=true;updateChatTools(c);
  try{
    const {data,error}=await scopeQuery(c,db.from("messages").select("*")).lt("id",oldest).order("id",{ascending:false}).limit(limit);
    if(error)throw error;
    if(c.who)await PrivateChat.many(data);
    if(c.user!==me?.user_id||closingSession||conversations.get(c.key)!==c)return;
    if(rev!==c.revision)return;
    const rows=(data||[]).filter(m=>belongs(m,c.user,c.who,c.rm)&&RT.compareIds(m.id,oldest)<0);
    c.history=mergeRows(c.history,rows).slice(-HISTORY_CAP);
    c.noOlder=(data||[]).length<limit;
    if(current(c)){
      const list=$("messages"),previousHeight=list.scrollHeight,previousTop=list.scrollTop;
      paint(c);list.scrollTop=previousTop+Math.max(0,list.scrollHeight-previousHeight);
      if(reading())queueReceipts(rows,true);
      refreshDetails(c).catch(reportAsync);
    }
  }catch(e){if(current(c))say("تعذر تحميل السجل الأقدم");reportAsync();}
  finally{c.historyPending=false;if(current(c))updateChatTools(c);}
}
const escapedLike=s=>String(s).replace(/[\\%_]/g,m=>"\\"+m);
async function searchHistory(saved=false){
  if(!me||closingSession||page!=="chat")return;
  const c=conversation(),seq=++c.searchSeq;
  const term=$("chatSearch").value.trim(),author=$("searchAuthor").value,from=$("searchFrom").value,to=$("searchTo").value;
  if(from&&to&&from>to){say("تاريخ البداية يجب أن يسبق النهاية");return;}
  if(author&&!members.some(m=>m.user_id===author))return;
  c.searchPending=true;$("searchStatus").textContent="جارٍ البحث في هذه المحادثة…";
  try{
    let q=scopeQuery(c,db.from("messages").select("*"));
    if(saved){const ids=getSaved(c);if(!ids.length){c.searchResults=[];c.savedView=true;c.sharedView=false;paint(c);return;}q=q.in("id",ids);}
    if(term&&!saved&&!c.who)q=q.ilike("body","%"+escapedLike(term)+"%");
    if(author&&!saved)q=q.eq("user_id",author);
    if(from&&!saved)q=q.gte("created_at",new Date(from+"T00:00:00").toISOString());
    if(to&&!saved){const end=new Date(to+"T00:00:00");end.setDate(end.getDate()+1);q=q.lt("created_at",end.toISOString());}
    const localSearch=c.who&&term&&!saved;
    const {data,error}=localSearch?await PrivateChat.search(q,term,()=>current(c)&&seq===c.searchSeq):await q.order("id",{ascending:false}).limit(100);
    if(c.who&&!localSearch)await PrivateChat.many(data);
    if(error)throw error;
    if(!current(c)||seq!==c.searchSeq)return;
    c.searchResults=(data||[]).filter(m=>belongs(m,c.user,c.who,c.rm)).reverse();c.savedView=saved;c.sharedView=false;
    paint(c);refreshDetails(c).catch(reportAsync);
  }catch(e){if(current(c)&&seq===c.searchSeq)$("searchStatus").textContent="تعذّر البحث. حاول مرة أخرى.";reportAsync();}
  finally{if(seq===c.searchSeq)c.searchPending=false;}
}
function clearHistorySearch(){
  if(!me||page!=="chat")return;
  const c=conversation();c.searchSeq++;c.searchResults=null;c.searchPending=false;c.savedView=false;c.sharedView=false;resetChatTools();paint(c);
}
function savedKey(c){return "9qr.saved."+c.user;}
function savedMap(c){try{const x=JSON.parse(localStorage.getItem(savedKey(c))||"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}}
function getSaved(c){const items=savedMap(c)[c.key];return Array.isArray(items)?items.filter(x=>/^\d+$/.test(String(x))).slice(-100):[];}
function isSaved(c,id){return getSaved(c).some(x=>sameId(x,id));}
function toggleSaved(m){
  if(!me||page!=="chat")return;
  const c=conversation();if(!belongs(m,c.user,c.who,c.rm))return;
  const map=savedMap(c),ids=getSaved(c);
  map[c.key]=isSaved(c,m.id)?ids.filter(x=>!sameId(x,m.id)):[...ids,String(m.id)].slice(-100);
  const keys=Object.keys(map);while(keys.length>32)delete map[keys.shift()];
  try{localStorage.setItem(savedKey(c),JSON.stringify(map));}catch{say("تعذر حفظ الرسالة محليًا");return;}
  if(c.savedView)searchHistory(true).catch(reportAsync);else paint(c);
}
function updateMentionVisibility(){
  const mention=$("mentionMember");mention.hidden=page!=="chat"||!!peer;mention.disabled=mention.hidden;
  if(mention.hidden)mention.value="";
}
function fillChatPeople(){
  if(!me)return;
  const author=$("searchAuthor"),mention=$("mentionMember"),old=author.value;
  const choices=[["","كل الأعضاء"],...members.map(m=>[m.user_id,m.name])];
  const make=([v,label])=>{const e=el("option",label);e.value=v;return e;};
  author.replaceChildren(...choices.map(make));author.value=members.some(m=>m.user_id===old)?old:"";
  mention.replaceChildren(...[["","@ إشارة إلى عضو"],...members.filter(m=>m.user_id!==me.user_id).map(m=>[m.user_id,m.name])].map(make));updateMentionVisibility();
}
function insertMention(){
  if(page!=="chat"||peer||!me||closingSession){$("mentionMember").value="";return;}
  const target=members.find(m=>m.user_id===$("mentionMember").value);
  if(!target||page!=="chat")return;
  const f=$("text"),token="@"+target.name+" ";
  const start=f.selectionStart??f.value.length,end=f.selectionEnd??start;
  f.value=(f.value.slice(0,start)+token+f.value.slice(end)).slice(0,500);
  $("mentionMember").value="";f.focus();f.setSelectionRange?.(Math.min(start+token.length,f.value.length),Math.min(start+token.length,f.value.length));sendTyping();
}
function isMentioned(body,name){
  if(!name)return false;
  const pattern=String(name).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  return new RegExp("(^|[\\s،,.!؟])@"+pattern+"(?=$|[\\s،,.!؟])","u").test(String(body||""));
}
function typingRender(){
  if(!me||page!=="chat"){$("typingState").textContent="";return;}
  const now=Date.now();for(const [id,until] of typingUsers)if(until<now)typingUsers.delete(id);
  const active=[...typingUsers.keys()].map(id=>names[id]).filter(Boolean);
  $("typingState").textContent=active.length?active.join("، ")+" يكتب الآن…":"";
}
function acceptTyping(payload,expected=null){
  if(!me||closingSession||page!=="chat"||!payload||typeof payload.from!=="string"||payload.from===me.user_id||!names[payload.from])return;
  if(expected){if(peer!==expected||payload.from!==expected||payload.to!==me.user_id)return;}
  else if(peer||payload.to||payload.room!==channelRoom)return;
  if(payload.active===true)typingUsers.set(payload.from,Date.now()+3500);else typingUsers.delete(payload.from);
  typingRender();clearTimeout(typingExpiry);typingExpiry=setTimeout(typingRender,3600);
}
function sendTyping(on=true){
  if(!me||closingSession||page!=="chat"||!typingTarget)return;
  const ch=typingTarget.who?typingLease?.channel:room;
  if(!ch||ch.state!=="joined"||(typingTarget.who&&typingLease?.status!=="SUBSCRIBED"))return;
  const now=Date.now();if(on&&now-typingSentAt<1400)return;
  typingSentAt=now;
  ch.send({type:"broadcast",event:"typing",payload:{from:me.user_id,to:typingTarget.who,room:typingTarget.who?undefined:typingTarget.rm,active:on}}).catch(reportAsync);
  clearTimeout(typingTimer);if(on)typingTimer=setTimeout(()=>sendTyping(false),2800);
}
function typingNavigation(name,who,rm){
  clearTimeout(typingTimer);clearTimeout(typingExpiry);clearTimeout(typingAcquireTimer);
  if(typingTarget&&me&&!closingSession){
    const ch=typingTarget.who?typingLease?.channel:room;
    if(ch?.state==="joined")ch.send({type:"broadcast",event:"typing",payload:{from:me.user_id,to:typingTarget.who,room:typingTarget.who?undefined:typingTarget.rm,active:false}}).catch(()=>{});
  }
  typingLease?.release();typingLease=null;typingTarget=null;typingUsers.clear();typingSentAt=0;
  $("typingState").textContent="";
  if(name!=="chat"||!me||closingSession)return;
  typingTarget={who,rm};
  if(who){const owner=typingTarget,user=me.user_id;typingAcquireTimer=setTimeout(()=>{
    if(typingTarget!==owner||me?.user_id!==user||closingSession)return;
    typingLease=acquireTopic("call:dm:"+[user,who].sort().join(":"),{typing:p=>acceptTyping(p,who)});
  },120);}
}
function enqueueMessage(){
  if(!me||closingSession||page!=="chat")return;
  const field=$("text"),body=field.value.trim(),file=$("shot").files[0]||null;
  if(!body&&!file)throw new Error("اكتب رسالة أو أرفق صورة.");
  if(file&&(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024))throw new Error("اختر صورة PNG أو JPEG أو WebP بحجم لا يتجاوز 5 ميجا.");
  if(msgOutbox.length>=OUTBOX_CAP)throw new Error("قائمة الإرسال ممتلئة. عالج الرسائل المعلقة أولاً.");
  const c=conversation(),entry={id:crypto.randomUUID(),user:me.user_id,who:c.who,rm:c.rm,key:c.key,body,urgent:$("urgent").getAttribute("aria-pressed")==="true",reply:replyingTo?.id||null,file,extra:{},state:"queued",attempted:false,created:Date.now()};
  msgOutbox.push(entry);c.draft="";field.value="";field.focus();clearAttach();clearReply();$("urgent").setAttribute("aria-pressed","false");
  sendTyping(false);renderOutbox();drainOutbox().catch(reportAsync);
}
async function drainOutbox(){
  if(outboxBusy||!me||closingSession||navigator.onLine===false)return;
  outboxBusy=true;
  try{
    while(me&&!closingSession&&navigator.onLine!==false){
      const item=msgOutbox.find(x=>x.user===me.user_id&&x.state==="queued");
      if(!item)break;
      item.state="sending";renderOutbox();
      try{
        if(item.who){
          if(item.attempted&&item.extra.sealed_dm){
            const prev=item.extra.sealed_dm;
            const saved=check(await db.from("messages").select("id").eq("user_id",item.user).eq("recipient",item.who).eq("sealed_dm->>nonce",prev.nonce).maybeSingle());
            if(saved.data){const i=msgOutbox.indexOf(item);if(i>=0)msgOutbox.splice(i,1);renderOutbox();continue}
          }
          item.extra=await PrivateChat.seal(item.body,item.who,item.urgent,item.file,null,item.id);
        }
        else if(item.file&&!item.extra.image){item.extra.image=await upload("shots",item.file);item.file=null;}
        if(me?.user_id!==item.user||closingSession)break;
        item.attempted=true;
        await sendMessage(item.body,item.urgent,item.who,item.extra,item.rm,item.reply);
        const i=msgOutbox.indexOf(item);if(i>=0)msgOutbox.splice(i,1);
      }catch(e){item.state="failed";item.error=e?.privateReason||(!item.attempted&&item.who?"تحقق من توثيق الجهاز والاتصال قبل إعادة المحاولة.":item.attempted?"لم يُؤكَّد حفظ الرسالة؛ تحقق من المحادثة قبل إعادة المحاولة." :"تعذّر تجهيز المرفق.");metrics.errors++;}
      renderOutbox();
      // Limit accidental rapid submissions without retrying ambiguous writes.
      await new Promise(resolve=>setTimeout(resolve,350));
    }
  }finally{outboxBusy=false;renderOutbox();}
}
async function retryOutbox(item){
  if(item.state!=="failed"||item.user!==me?.user_id)return;
  if(item.attempted&&!await ask("ربما وصلت الرسالة رغم تعذّر التأكيد. تحقق من المحادثة أولاً. هل تعيد إرسالها؟"))return;
  item.state="queued";item.error="";renderOutbox();drainOutbox().catch(reportAsync);
}
async function discardOutbox(item){
  if(item.state==="sending")return;
  if(item.attempted&&!await ask("إزالة الرسالة من قائمة الانتظار فقط؟ قد تكون وصلت بالفعل."))return;
  const i=msgOutbox.indexOf(item);if(i>=0)msgOutbox.splice(i,1);renderOutbox();
}
function renderOutbox(){
  const box=$("outbox");
  if(!me||closingSession||page!=="chat"){box.hidden=true;box.replaceChildren();return;}
  const c=conversation(),items=msgOutbox.filter(x=>x.key===c.key);
  box.hidden=!items.length;
  box.replaceChildren(...items.map(item=>{
    const row=el("div","","outbox-item");
    row.append(el("b",item.body||"🖼️ مرفق"),el("small",item.state==="sending"?"جارٍ الإرسال…":item.state==="queued"?"بانتظار الاتصال / الإرسال":item.error));
    if(item.state==="failed")row.append(small("إعادة المحاولة",()=>retryOutbox(item)));
    if(item.state!=="sending")row.append(small("إزالة",()=>discardOutbox(item)));
    return row;
  }));
}
function stopMessaging(){
  clearTimeout(typingTimer);clearTimeout(typingExpiry);clearTimeout(typingAcquireTimer);typingLease?.release();typingLease=null;typingTarget=null;typingUsers.clear();msgOutbox.length=0;stopTopics();
}
$("loadOlder").onclick=()=>loadOlder().catch(reportAsync);
$("searchHistory").onclick=()=>searchHistory().catch(reportAsync);
$("clearSearch").onclick=clearHistorySearch;
$("savedFilter").onclick=()=>{if(!me||page!=="chat")return;const c=conversation();if(c.savedView)clearHistorySearch();else{resetChatTools();$("savedFilter").setAttribute("aria-pressed","true");searchHistory(true).catch(reportAsync);}};
$("mentionMember").onchange=insertMention;
$("text").addEventListener("input",()=>{if($("text").value.trim())sendTyping();else sendTyping(false);});
$("chatSearch").addEventListener("input",()=>{if(!me||page!=="chat")return;const c=conversation();if(c.searchResults!==null||c.searchPending){c.searchSeq++;c.searchResults=null;c.searchPending=false;c.savedView=false;c.sharedView=false;$("savedFilter").setAttribute("aria-pressed","false");paint(c);}});
$("chatSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchHistory().catch(reportAsync);}});
window.addEventListener("online",()=>drainOutbox().catch(reportAsync));
window.addEventListener("beforeunload",e=>{
  if(!closingSession&&msgOutbox.length){e.preventDefault();e.returnValue=true}
});
window.addEventListener("pagehide",e=>{if(!e.persisted)stopMessaging()});

function canPinShared(c){return sharedPinsEnabled&&!!me&&!closingSession&&(!!c.who||canManage());}
async function toggleSharedPin(m){
  if(!me||page!=="chat")return;
  const c=conversation();if(!canPinShared(c)||!belongs(m,c.user,c.who,c.rm))return;
  if(c.sharedPins?.has(String(m.id)))check(await db.from("chat_pins").delete().eq("message_id",m.id));
  else{
    const r=await db.from("chat_pins").insert({message_id:m.id,pinned_by:c.user});
    if(r.error&&r.error.code!=="23505")throw r.error;
  }
  if(current(c)){c.detailTime=0;await refreshDetails(c);if(c.sharedView)await loadSharedPins();}
}
async function loadSharedPins(){
  if(!me||page!=="chat"||!sharedPinsEnabled)return;
  const c=conversation(),seq=++c.searchSeq;c.searchPending=true;
  try{
    resetChatTools();$("searchStatus").textContent="جارٍ تحميل المثبتة…";
    const {data:pins}=check(await db.from("chat_pins").select("message_id").order("created_at",{ascending:false}).limit(300));
    let result=[];
    for(let i=0;i<(pins||[]).length;i+=100){
      const ids=pins.slice(i,i+100).map(p=>p.message_id);
      const {data}=check(await scopeQuery(c,db.from("messages").select("*")).in("id",ids).order("id",{ascending:false}).limit(100));
      if(!current(c)||seq!==c.searchSeq)return;
      if(c.who)await PrivateChat.many(data);
      result.push(...(data||[]).filter(m=>belongs(m,c.user,c.who,c.rm)));
    }
    if(!current(c)||seq!==c.searchSeq)return;
    c.searchResults=mergeRows(result).slice(-100);c.sharedView=true;c.savedView=false;paint(c);refreshDetails(c).catch(reportAsync);
  }catch(e){if(current(c))say("تعذّر تحميل المثبتة.");reportAsync();}
  finally{if(seq===c.searchSeq)c.searchPending=false;}
}
$("sharedPinFilter").onclick=()=>loadSharedPins().catch(reportAsync);
