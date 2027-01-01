"use strict";
function updateNavState(){
  document.querySelectorAll("nav button").forEach(b=>{
    const on=b.dataset.page===page;b.classList.toggle("nav-active",on);
    if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
}
$("hidePreview").checked=localStorage.getItem("9qr.notification.hidePrivate")==="1";
$("hidePreview").onchange=()=>localStorage.setItem("9qr.notification.hidePrivate",$("hidePreview").checked?"1":"0");
function handleShortcut(action){
  if(!me||closingSession)return false;
  if(action==="search"){if(page!=="chat")open_("chat");$("chatSearch").focus();}
  else if(action==="settings")open_("settings");
  else if(action==="escape"){closeImageViewer();closeReactionMenu();}
  else return false;
  return true;
}
window.clanDesktop?.onShortcut?.(handleShortcut);
window.addEventListener("keydown",e=>{
  if(e.defaultPrevented||e.isComposing)return;
  const modifier=e.ctrlKey||e.metaKey;
  const action=modifier&&!e.altKey&&(e.code==="KeyK"||String(e.key).toLowerCase()==="k")?"search":modifier&&!e.altKey&&(e.code==="Comma"||e.key===",")?"settings":e.key==="Escape"?"escape":null;
  if(action&&handleShortcut(action))e.preventDefault();
},true);
// Optional main-process diagnostics. Never serialize device IDs, chat text,
// OS user names, paths or authentication tokens.
async function readSystemMetrics(){
  let v;try{v=await window.clanDesktop?.appMetrics?.();}catch{}
  if(v&&Number.isFinite(v.memoryMb)){
    $("systemMetrics").textContent="ذاكرة عمليات التطبيق: "+v.memoryMb+" MB"+(Number.isFinite(v.cpuPercent)?" · CPU: "+v.cpuPercent+"%":"");
  }else if(performance.memory&&Number.isFinite(performance.memory.usedJSHeapSize)){
    $("systemMetrics").textContent="ذاكرة JavaScript الحالية: "+Math.round(performance.memory.usedJSHeapSize/1048576)+" MB";
  }else $("systemMetrics").textContent="قياسات النظام غير متاحة في هذه البيئة.";
}
$("copyDiagnostics").onclick=async()=>{try{
  await readSystemMetrics();await navigator.clipboard.writeText(diagnosticText()+"\n"+$("systemMetrics").textContent);say("تم نسخ تقرير الأداء.");
}catch{say("تعذر نسخ التقرير.");}};
db.auth.onAuthStateChange?.((event)=>{
  if(event==="SIGNED_OUT"&&me&&!closingSession){
    // Defer to avoid calling another auth method from the SDK's auth callback.
    setTimeout(()=>{
      if(!me||closingSession)return;closingSession=true;closeImageViewer();stopRing();hangUp();stopFeatures();stopMessaging();stopVoiceTest();endSync();
      conversations.clear();imageLinks.clear();receiptQueue.clear();receiptKnown.clear();clearTimeout(receiptTimer);clearInterval(window.__clanLastSeenTimer);
      window.clanDesktop?.resetNotifications?.();localStorage.removeItem("clan.keep");location.reload();
    },100);
  }
});

async function revokeLocalSession(){
  if(closingSession)return;
  closingSession=true;closeImageViewer();stopRing();hangUp();stopFeatures();stopMessaging();stopVoiceTest();endSync();
  conversations.clear();imageLinks.clear();receiptQueue.clear();receiptKnown.clear();clearTimeout(receiptTimer);clearInterval(window.__clanLastSeenTimer);
  $("messages").replaceChildren();$("outbox").replaceChildren();$("replyPreview").replaceChildren();$("app").hidden=true;
  window.clanDesktop?.resetNotifications?.();
  try{await db.auth.signOut({scope:"local"});}catch{}
  // The SDK storageKey belongs to this beta profile; never remove unrelated keys.
  if(typeof db.storageKey==="string"&&db.storageKey.startsWith("sb-"))authStore.removeItem(db.storageKey);
  localStorage.removeItem("clan.keep");location.reload();
}

// Single update action on desktop and web. Checking never reloads an up-to-date client.
const UPDATE_VERSION="4.4.0";
const releaseLabel=v=>String(v||UPDATE_VERSION);
function compareRelease(a,b){
  const valid=v=>typeof v==="string"&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
  if(!valid(a)||!valid(b))throw new Error("Invalid release version");
  const x=a.split(".").map(Number),y=b.split(".").map(Number);
  for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);
  return 0;
}
function createUpdateUI({desktop,fetchVersion,busy,confirm,reload,render}){
  let checking=false,applying=false,state={state:"idle",current:UPDATE_VERSION};
  const update=s=>{
    if(s&&typeof s==="object")state={...state,...s};
    render(state,{checking,applying});
    return state;
  };
  const check=async()=>{
    if(checking||applying||state.state==="checking")return state;
    checking=true;update({state:"checking",notice:""});
    try{
      if(desktop){
        const result=await desktop.checkUpdate();
        const latest=result?.state?result:await desktop.updateInfo();
        if(!latest?.state)throw new Error("Update controller unavailable");
        update(latest);
      }else{
        const v=await fetchVersion();
        const comparison=compareRelease(v,UPDATE_VERSION);
        update({state:comparison>0?"ready":comparison===0?"up-to-date":"ahead",available:comparison>0?v:null,current:UPDATE_VERSION});
      }
    }catch{update({state:"error"});}
    finally{checking=false;update();}
    return state;
  };
  const apply=async()=>{
    if(applying||checking||state.state!=="ready")return false;
    if(busy()){update({notice:"أنه المكالمة أولاً، ثم طبّق التحديث."});return false;}
    applying=true;update({notice:""});
    try{
      if(!await confirm("تطبيق التحديث الآن؟ سيعاد تشغيل التطبيق. احفظ أي رسالة لم ترسلها بعد."))return false;
      // A call may arrive while the confirmation dialog is open.
      if(busy()){update({notice:"بدأت مكالمة؛ طبّق التحديث بعد انتهائها."});return false;}
      if(desktop){
        const applied=await desktop.applyUpdate();
        if(applied===false){update({notice:"تعذر التطبيق الآن. أغلق البرنامج بالكامل وافتحه مجددًا بعد انتهاء المكالمة."});return false;}
      }else await reload();
      return true;
    }catch{update({notice:"تعذر تطبيق التحديث. حاول مجددًا."});return false;}
    finally{applying=false;update();}
  };
  return {update,check,apply};
}
async function fetchWebVersion(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch("version.txt",{cache:"no-store",credentials:"same-origin",signal:controller.signal});
    if(!response.ok)throw new Error("Version unavailable");
    return (await response.text()).trim();
  }finally{clearTimeout(timer);}
}
$("pickShot").onclick=()=>$("shot").click();
const desktopUpdates=window.clanDesktop?.updateInfo&&window.clanDesktop?.checkUpdate&&window.clanDesktop?.applyUpdate?window.clanDesktop:null;
const updateStatusLabel=$("updateState"),updateButton=$("update"),applyUpdateButton=$("applyUpdate");
$("updateHint").textContent=desktopUpdates?"تُنزل التحديثات الموقعة تلقائيًا في الخلفية. تُطبّق عند التشغيل التالي أو بطلبك بعد انتهاء المكالمة.":"يتحقق الموقع من التحديثات تلقائيًا ويعيد التحميل عند الخمول. يمكنك تأجيل التحديث.";
const updateUI=createUpdateUI({
  desktop:desktopUpdates,
  fetchVersion:fetchWebVersion,
  busy:()=>!!(call||joining||ringer),
  confirm:ask,
  reload:async()=>{try{await (await navigator.serviceWorker?.getRegistration())?.update();}catch{} location.reload();},
  render:(s,{checking,applying})=>{
    $("updateVersion").textContent=s.current||UPDATE_VERSION;
    $("updatesPanel").dataset.state=s.state;
    applyUpdateButton.hidden=s.state!=="ready";
    applyUpdateButton.disabled=checking||applying;
    applyUpdateButton.textContent=applying?"جارٍ التطبيق…":desktopUpdates?"إعادة التشغيل وتطبيق التحديث":"فتح الإصدار الجديد";
    updateButton.disabled=checking||applying||s.state==="checking";
    updateButton.hidden=s.state==="ready";
    updateButton.textContent=checking||s.state==="checking"?"جارٍ التحقق…":"تحديث التطبيق";
    updateStatusLabel.textContent=s.notice||(s.state==="ready"?"تحديث "+s.available+" جاهز."
      :s.state==="checking"?"جارٍ التحقق"+(desktopUpdates?" والتنزيل":"")+"…"
      :s.state==="up-to-date"?"تستخدم أحدث إصدار: "+releaseLabel(s.current)
      :s.state==="ahead"?"نسختك أحدث من الإصدار المنشور حاليًا."
      :s.state==="blocked"?"رجعنا للإصدار السابق بعد تعذّر تشغيل التحديث؛ النسخة المستقرة محفوظة بانتظار إصدار أحدث."
      :s.state==="error"?"تعذر التحقق من الإصدار. تأكد من اتصالك ثم أعد المحاولة."
      :"الإصدار الحالي: "+releaseLabel(s.current||UPDATE_VERSION)+(desktopUpdates?" — التحديث التلقائي مفعّل.":""));
  }
});
updateUI.update();
updateButton.onclick=()=>updateUI.check();
applyUpdateButton.onclick=()=>updateUI.apply();
if(desktopUpdates){
  desktopUpdates.onUpdate?.(s=>updateUI.update({...s,notice:""}));
  const initialStatus=()=>$("updatesPanel").dataset.state==="idle";
  desktopUpdates.updateInfo().then(s=>{if(initialStatus())updateUI.update(s?.state?s:{state:"error"});}).catch(()=>{if(initialStatus())updateUI.update({state:"error"});});
}
const pttLabel=$("shortcutPttKey"),pttPicker=$("pttKey");
function syncShortcutLabel(){pttLabel.textContent=pttPicker.value||"F8";}
pttPicker.addEventListener("change",syncShortcutLabel);syncShortcutLabel();

// Avoid interrupting calls, a temporary session, unsent messages or edited forms.
if(typeof window.addEventListener==="function" && typeof document.querySelectorAll==="function"){
  let activity=Date.now(), postpone=false, deadline=0, applyingAuto=false;
  const dirtyForms=new Set();
  const touch=()=>{activity=Date.now();deadline=0;};
  for(const type of ["pointerdown","keydown","input","wheel"])window.addEventListener(type,touch,{passive:true});
  document.addEventListener("input",e=>{
    const form=e.target.form;
    if(form && form.id!=="send" && form.id!=="login")dirtyForms.add(form);
  });
  document.addEventListener("reset",e=>dirtyForms.delete(e.target));
  const isCurrentDraft=c=>page==="chat"&&c.who===peer&&(peer||c.rm===channelRoom);
  function pendingWork(){
    return (!$("login").hidden&&($("email").value||$("pass").value))||call||joining||ringer||closingSession||outboxBusy||msgOutbox.length||[...conversations.values()].some(c=>c.draft&&!isCurrentDraft(c))||
      $("text").value||!$("attach").hidden||replyingTo||document.querySelector("dialog[open]")||
      [...dirtyForms].some(f=>[...f.elements].some(e=>e.type!=="submit" && e.value && e.value!==e.defaultValue));
  }
  const banner=$("releaseNotice");
  $("restartLater").onclick=()=>{postpone=true;banner.hidden=true;};
  $("restartNow").onclick=()=>updateUI.apply();
  async function tickRelease(){
    if(postpone||applyingAuto||$("updatesPanel").dataset.state!=="ready"){banner.hidden=true;return;}
    if(pendingWork()){deadline=0;banner.hidden=true;return;}
    banner.hidden=false;
    if(Date.now()-activity<90000||(desktopUpdates&&me&&!remembered())){
      $("releaseText").textContent="التحديث جاهز وسيطبّق عند إعادة التشغيل";
      deadline=0;return;
    }
    if(!deadline)deadline=Date.now()+20000;
    const seconds=Math.ceil((deadline-Date.now())/1000);
    $("releaseText").textContent=seconds>0?"تطبيق التحديث تلقائيًا خلال "+seconds+" ثانية":"جارٍ تطبيق التحديث…";
    if(seconds>0)return;
    applyingAuto=true;
    try{
      if(desktopUpdates){if(await desktopUpdates.applyUpdate()===false)throw Error();}
      else location.reload();
    }catch{postpone=true;applyingAuto=false;banner.hidden=true;say("تعذّر التطبيق التلقائي. أعد المحاولة من الإعدادات.");}
  }
  setInterval(tickRelease,1000);
  // Retry transient connection failures independently of the four-hour poll.
  let retryDelay=60000, retryAt=0;
  setInterval(()=>{
    if($("updatesPanel").dataset.state!=="error"){retryAt=0;retryDelay=60000;return;}
    if(navigator.onLine===false)return;
    if(!retryAt){retryAt=Date.now()+retryDelay;return;}
    if(Date.now()<retryAt)return;
    retryDelay=Math.min(900000,retryDelay*2);
    retryAt=Date.now()+retryDelay;
    updateUI.check();
  },15000);
  if(!desktopUpdates){
    setTimeout(()=>updateUI.check(),12000);
    setInterval(()=>updateUI.check(),4*3600000);
  }
  window.addEventListener("online",()=>{if($("updatesPanel").dataset.state!=="ready")updateUI.check();});
}

{
  const panel=$("app"), mask=$("concealChat");
  const readPref=k=>{try{return localStorage.getItem("9qr.ui."+k)}catch{return null}};
  const writePref=(k,v)=>{try{localStorage.setItem("9qr.ui."+k,v)}catch{say("تعذّر حفظ تفضيلات العرض على الجهاز.")}};
  for(const [id,property,options] of [["appTone","tone",["gold","ice"]],["chatScale","scale",["regular","large","compact"]]]){
    const input=$(id),stored=readPref(property);
    input.value=panel.dataset[property]=options.includes(stored)?stored:options[0];
    input.onchange=()=>{if(options.includes(input.value)){panel.dataset[property]=input.value;writePref(property,input.value);}};
  }
  mask.checked=readPref("conceal")==="1";
  const conceal=()=>panel.classList.toggle("concealed",mask.checked&&(document.hidden||!document.hasFocus()));
  mask.onchange=()=>{writePref("conceal",mask.checked?"1":"0");conceal();};
  window.addEventListener("blur",()=>panel.classList.toggle("concealed",mask.checked));
  window.addEventListener("focus",conceal);
  document.addEventListener("visibilitychange",conceal);
  conceal();
}
// Confirm a staged release only after the authenticated renderer's modules have loaded.
if(window.clanDesktop?.bootReady&&typeof open_==="function"&&typeof start==="function"){
  const ready=()=>window.clanDesktop.bootReady();
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready,{once:true});else ready();
}

