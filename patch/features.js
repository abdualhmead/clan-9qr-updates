"use strict";
const ROOMS = { general: "عام" };
const STATUS = { online: "متاح", ingame: "داخل اللعبة", busy: "مشغول" };
const DESKTOP = !!window.clanDesktop?.notify || navigator.userAgent.includes("Electron");
let activeAlert = null;
let featuresChannel,featuresTimer,featuresConnected=false;
const alertRetryTimers=new Set();

function linkify(text) {
  const f = document.createDocumentFragment();
  text.split(/(https?:\/\/\S+)/).forEach((part, i) => {
    if (i % 2) { const a = el("a", part); a.href = part; a.target = "_blank"; a.rel = "noopener noreferrer"; f.append(a); }
    else f.append(part);
  });
  return f;
}
window.clanDesktop?.onOpen?.(openFromNotif);
function desktopNotify(title, body, data = null) {
  if(window.clanDesktop?.notify){
    if(data?.action==="message"&&data?.to&&localStorage.getItem("9qr.notification.hidePrivate")==="1"){title="رسالة خاصة · CLAN 9QR";body="افتح التطبيق لقراءة الرسالة";}
    const kind=data?.kind||(data?.action==='alert'||data?.urgent?'alert':data?.action==='call'?'call':data?.to?'private':'message');
    const volume=Number(localStorage.getItem('9qr.sound.'+kind)??75)/100;
    return window.clanDesktop.notify(title,body,{...data,kind,volume});
  }
  try {
    if (DESKTOP && (document.hidden || !document.hasFocus()) && "Notification" in window && Notification.permission !== "denied") {
      const n = new Notification(title, { body, icon: "icon-192.png" });
      n.onclick = () => { window.clanDesktop?.show?.(); window.focus(); if (data) openFromNotif(data); };
    }
  } catch {}
}
const rows = async (table, q = x => x) => check(await q(db.from(table).select("*"))).data;
const imageLinks=new Map();
function signed(path,force=false){
  if(!me||closingSession)return Promise.resolve(null);
  const key=me.user_id+":"+path,old=imageLinks.get(key);
  if(!force&&old&&Date.now()<old.until)return old.value;
  const value=db.storage.from("clan").createSignedUrl(path,600).then(r=>r.data?.signedUrl).catch(()=>null);
  imageLinks.set(key,{value,until:Date.now()+480000});
  value.then(url=>{if(!url&&imageLinks.get(key)?.value===value)imageLinks.delete(key)});
  if(imageLinks.size>200)imageLinks.delete(imageLinks.keys().next().value);
  return value;
}
async function upload(folder, file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("الصورة أكبر من 5 ميجا.");
  if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("صيغة الصورة غير مدعومة.");
  const path = folder + "/" + crypto.randomUUID() + "." + file.type.split("/")[1];
  check(await db.storage.from("clan").upload(path, file));
  return path;
}

// المرفقات في الشات
function clearAttach() { $("shot").value = ""; $("attach").hidden = true; }
function showAttach(t) { $("attach").hidden = false; $("attach").firstChild.textContent = t; }
$("shot").onchange = () => { if ($("shot").files[0]) showAttach("🖼️ " + $("shot").files[0].name); };
$("attach").querySelector("button").onclick = clearAttach;
let viewerGeneration=0,viewerMessage=null;
function closeImageViewer(){
  viewerGeneration++;viewerMessage=null;
  const viewer=$("imageViewer");if(viewer.open)viewer.close();$("viewerImage").removeAttribute("src");$("viewerImage").hidden=true;$("imageRetry").hidden=true;
}
async function openImageViewer(m,force=false){
  if(!me||closingSession||page!=="chat"||!belongs(m,me.user_id,peer,channelRoom)||!m.image)return;
  const uid=me.user_id,who=peer,rm=channelRoom,seq=++viewerGeneration;
  viewerMessage=m;const viewer=$("imageViewer"),img=$("viewerImage"),status=$("imageStatus");
  if(!viewer.open)viewer.showModal();img.hidden=true;img.removeAttribute("src");$("imageRetry").hidden=true;status.textContent="جارٍ تحميل الصورة…";
  const currentImage=()=>seq===viewerGeneration&&me?.user_id===uid&&!closingSession&&page==="chat"&&peer===who&&channelRoom===rm&&viewer.open;
  const fail=()=>{if(!currentImage())return;img.hidden=true;status.textContent="تعذر فتح الصورة أو انتهت صلاحية الرابط."; $("imageRetry").hidden=false;};
  const url=await PrivateChat.image(m,force);
  if(!currentImage())return;
  if(!url){fail();return;}
  img.onload=()=>{if(currentImage()){img.hidden=false;status.textContent="";}};
  img.onerror=fail;img.src=url;
}
$("imageClose").onclick=closeImageViewer;
$("imageRetry").onclick=()=>{if(viewerMessage)openImageViewer(viewerMessage,true).catch(reportAsync);};
$("imageViewer").addEventListener("cancel",e=>{e.preventDefault();closeImageViewer();});
$("imageViewer").addEventListener("click",e=>{if(e.target===$("imageViewer"))closeImageViewer();});
// A thumbnail only needs an authenticated URL as it approaches the viewport.
// Observe the button, not the still-hidden image. Keep full image clicks independent.
const thumbnails=(()=>{
 const pending=new Map(),queue=new Set();
 let running=0;
 const current=t=>t.btn.isConnected&&me?.user_id===t.owner&&!closingSession;
 const drain=()=>{
   while(running<3&&queue.size){
     const btn=queue.values().next().value,t=pending.get(btn);
     queue.delete(btn);
     if(!t||!current(t)){forget(btn);continue}
     forget(btn);running++;
     PrivateChat.image(t.path).then(url=>{
       if(!url||!current(t))return;
       t.img.loading='eager';t.img.src=url;
     }).catch(reportAsync).finally(()=>{running--;drain()});
   }
 };
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(items=>{
   for(const {target,isIntersecting} of items){
     if(isIntersecting&&pending.has(target))queue.add(target);else queue.delete(target);
   }
   drain();
 },{root:$('messages'),rootMargin:'360px 0px'}):null;
 function forget(btn){observer?.unobserve(btn);pending.delete(btn);queue.delete(btn)}
 new MutationObserver(records=>{
   if(!pending.size)return;
   for(const record of records)for(const node of record.removedNodes){
     if(!node.isConnected&&node.nodeType===1){
       const btn=node.querySelector('.shot-button');if(btn)forget(btn);
     }
   }
 }).observe($('messages'),{childList:true});
 return (btn,img,path,owner)=>{
   pending.set(btn,{btn,img,path,owner});
   if(observer)observer.observe(btn);else{queue.add(btn);queueMicrotask(drain)}
 };
})();
function extras(li,m){
  if(!m.image)return;
  const user=me?.user_id,button=el("button","","shot-button"),img=el("img","","shot"),label=el("small","فتح الصورة");
  button.type="button";button.setAttribute("aria-label","فتح الصورة بالحجم الكامل");
  img.loading="lazy";img.decoding="async";img.alt="صورة مرفقة";img.hidden=true;
  img.onload=()=>{img.hidden=false;};img.onerror=()=>{img.hidden=true;label.textContent="فتح الصورة / إعادة التحميل";};
  button.onclick=()=>openImageViewer(m,true).catch(reportAsync);
  button.append(img,label);li.append(button);
  thumbnails(button,img,m,user);
}

// اللاعبين — بطاقات الأعضاء وحالة الاتصال الفعلية
function memberRankLabel(m) {
  return ({ leader: "👑 القائد", deputy: "🛡️ نائب القائد", member: canPlan(m)?"✎ محنك":"👤 عضو" }[rankOf(m)] || "👤 عضو");
}
function drawRoster() {
  const query = ($("rosterSearch")?.value || "").trim().toLocaleLowerCase("ar");
  const filter = $("rosterFilter")?.value || "all";
  const isOnline = m => online.has(m.user_id);
  const total = members.length;
  const connected = members.filter(isOnline).length;
  const ingame = members.filter(m => m.status === "ingame").length;
  const busy = members.filter(m => m.status === "busy").length;
  $("rosterStats").replaceChildren(
    ...[
      ["إجمالي الأعضاء", total, "roster-stat-total"],
      ["متصلون الآن", connected, "roster-stat-online"],
      ["داخل اللعبة", ingame, "roster-stat-game"],
      ["مشغولون", busy, "roster-stat-busy"]
    ].map(([label, count, cls]) => {
      const card = el("div", "", "roster-stat " + cls);
      card.append(el("small", label), el("b", String(count)));
      return card;
    })
  );
  const filtered = members.filter(m => {
    const haystack = [m.name, m.game_name, m.role_title, m.notes].filter(Boolean).join(" ").toLocaleLowerCase("ar");
    if (query && !haystack.includes(query)) return false;
    if (filter === "online" && !isOnline(m)) return false;
    if (filter === "offline" && isOnline(m)) return false;
    if (filter === "ingame" && m.status !== "ingame") return false;
    if (filter === "busy" && m.status !== "busy") return false;
    return true;
  }); // members is already ordered by effective role and join date.
  $("rosterList").replaceChildren(...filtered.map(m => {
    const li = el("li", "", "member-card");
    const head = el("div", "", "member-card-head");
    const avatar = el("span", (m.name || "?").trim().slice(0, 1), "member-avatar");
    const identity = el("div", "", "member-identity");
    identity.append(el("b", m.name || "عضو"), el("small", memberRankLabel(m)));
    const presence = el("span", isOnline(m) ? "متصل الآن" : "غير متصل", "presence-pill " + (isOnline(m) ? "is-online" : "is-offline"));
    head.append(avatar, identity, presence);
    li.append(head);
    if (m.game_name) li.append(el("div", "🎮 " + m.game_name, "member-game"));
    if (m.role_title) li.append(el("div", "⚔️ " + m.role_title, "member-role"));
    const statusLabel = STATUS[m.status] || "غير محدد";
    li.append(el("div", "الحالة: " + statusLabel, "member-status"));
    if (m.notes) li.append(el("p", m.notes, "member-notes"));
    const seenLabel = isOnline(m) ? "متصل الآن" : (m.last_seen ? when(m.last_seen) : "لم يسجل ظهور سابق");
    li.append(el("small", (isOnline(m) ? "الحالة: " : "آخر ظهور: ") + seenLabel, "member-last-seen"));
    if (m.user_id === me.user_id) li.append(el("small", "هذا ملفك الشخصي", "member-self"));
    return li;
  }));
  if (!filtered.length) $("rosterList").append(el("li", query || filter !== "all" ? "ما لقينا أعضاء يطابقون البحث." : "لا يوجد أعضاء لعرضهم.", "roster-empty"));
}
$("rosterSearch")?.addEventListener("input", drawRoster);
$("rosterFilter")?.addEventListener("change", drawRoster);

onSubmit("profile", async () => {
  check(await db.from("members").update({ game_name: $("gname").value, role_title: $("grole").value, status: $("gstatus").value, notes: $("gnotes").value }).eq("user_id", me.user_id));
  await loadMembers(); me = members.find(m => m.user_id === me.user_id); drawRoster(); say("انحفظ ملفك.");
});

// الاستنفار
function alertChime() { playUrgentSound(); navigator.vibrate?.([90, 60, 90]); }
let alertsSyncedAt=0;
const loadAlerts=ClanRuntime.serialRefresh(async function(){
  if(!me||closingSession||navigator.onLine===false)return;
  const user=me.user_id;
  const result=await db.from("alerts").select("id,body,active,created_at,created_by,receipts(alert_id,user_id,acked,response,at)").order("id",{ascending:false}).limit(30);
  const list=result.error?.code==="PGRST200"?await rows("alerts",q=>q.order("id",{ascending:false}).limit(30)):check(result).data;
  const receipts=list.every(a=>Array.isArray(a.receipts))?list.flatMap(a=>a.receipts):await rows("receipts",q=>q.in("alert_id",list.map(a=>a.id)));
  if(me?.user_id!==user||closingSession)return;
  alertsSyncedAt=Date.now();
  const mine = a => receipts.find(r => sameId(r.alert_id,a.id) && r.user_id === user);
  const open = list.filter(a=>a.active&&a.created_by!==me.user_id&&!alertDismissed(a,mine(a))).sort((a,b)=>decodePriority(b.body).rank-decodePriority(a.body).rank||RT.compareIds(b.id,a.id))[0];
  $("banner").hidden = !open;
  if (open) {
    const priority=decodePriority(open.body);$("bannertext").textContent = "🆘 "+priority.label+" · " + priority.body + " — " + (names[open.created_by] || "");
    if (!sameId(activeAlert,open.id)) {
      activeAlert = open.id; if(!window.clanDesktop)alertChime(); desktopNotify("🆘 فزعة · "+priority.label, priority.body, { action: "alert", eventId:"alert:"+open.id });
    }
    if(!mine(open)){
      const result=await db.from("receipts").upsert({alert_id:open.id,user_id:user,acked:false},{onConflict:"alert_id,user_id",ignoreDuplicates:true});
      if(result.error)ClanRuntime.metrics.errors++;
    }
  } else { activeAlert = null; }
  if(me?.user_id!==user||closingSession)return;
  const activeCount = list.filter(a => a.active).length;
  const totalConfirmed = list.reduce((n, a) => n + receipts.filter(r => sameId(r.alert_id,a.id) && r.acked).length, 0);
  const summary = el("div", "", "alert-summary");
  summary.append(
    el("div", "البلاغات النشطة: " + activeCount),
    el("div", "إجمالي القبول: " + totalConfirmed),
    el("div", "إجمالي الاعتذارات: " + receipts.filter(r=>responseOf(r)==="declined").length)
  );
  document.querySelectorAll(".alert-summary").forEach(node => node.remove());
  $("alertForm").before(summary);
  $("alertList").replaceChildren(...list.map(a => {
    const li = el("li", "", "alert-card"), got = receipts.filter(r => sameId(r.alert_id,a.id) && r.user_id!==a.created_by && members.some(m=>m.user_id===r.user_id));
    const eligible = members.filter(m => m.user_id !== a.created_by);
    const confirmed = got.filter(r => responseOf(r)==="accepted");
    const seen = got.filter(r => responseOf(r)==="seen");
    const declined = got.filter(r => responseOf(r)==="declined");
    const priority=decodePriority(a.body);
    const missing = eligible.filter(m => !got.some(r => r.user_id === m.user_id));
    const who = rows => rows.map(r => names[r.user_id] || "عضو").join("، ") || "لا أحد";
    const percent = eligible.length ? Math.round(confirmed.length / eligible.length * 100) : 0;
    li.classList.add("priority-"+priority.level);
    li.append(el("b", (a.active ? "🔴 " : "") + priority.body),el("span",priority.label,"priority-badge"), el("small", "بواسطة: " + (names[a.created_by] || "عضو") + " · " + when(a.created_at)),
      el("div", "نسبة القبول · " + confirmed.length + " من " + eligible.length + " (" + percent + "%)"),
      el("div", "قبلوا: "+who(confirmed),"accepted-list"),
      el("div", "اعتذروا: "+who(declined),"declined-list"),
      el("div", "وصلهم النداء ولم يردّوا: "+who(seen)),
      el("div", "لم يتأكد وصول النداء: " + (missing.map(m => m.name).join("، ") || "لا أحد")));
    if(a.active&&a.created_by!==user){
      const state=responseOf(mine(a));
      const actions=el("div","","reply-actions");
      for(const [value,label] of [["accepted","أقبل الفزعة"],["declined","أعتذر"]]){
        const button=small(label,()=>answerAlert(a.id,value));
        button.disabled=state===value;button.setAttribute("aria-pressed",String(button.disabled));actions.append(button);
      }
      li.append(actions);
      if(["accepted","declined"].includes(state))li.append(el("small",state==="accepted"?"ردّك: قبلت الفزعة":"ردّك: اعتذرت عن الفزعة","reply-note"));
      else if(hiddenAlertIds().some(id=>sameId(id,a.id)))li.append(el("small","أُخفي التنبيه على هذا الجهاز فقط. لم ترسل ردًا.","muted"));
    }
    if(ownsAlert(a))li.append(small("أعد إرسال الفزعة",async()=>{
      if(!ownsAlert(a)||!canSendAlert())return;
      noteAlertSend();const result=await fn("push",{action:"alert",id:a.id});
      say(result.sent?"أُعيد إرسال التنبيه لمن لم يردّ.":"لم يُرسل تنبيه جديد. لا توجد أجهزة متاحة أو لم ينجح التسليم.");
    }));
    if (a.active && canManage()) li.append(small("إنهاء",async()=>{if(!canManage())return;check(await db.from("alerts").update({active:false}).eq("id",a.id));await loadAlerts();}));
    return li;
  }));
});
$("ack").onclick = async () => {if(activeAlert==null)return;try{await answerAlert(activeAlert,"accepted");}catch(e){say(e.message);}};
onSubmit("alertForm", async () => {
  if(!canSendAlert())return;
  noteAlertSend();const { data } = check(await db.from("alerts").insert({ body: encodePriority($("alertPriority").value,$("atext").value) }).select("id").single());
  $("alertForm").reset();
  document.body.classList.add("fazaa-flash");
  setTimeout(() => document.body.classList.remove("fazaa-flash"), 520);
  const originalUser=me?.user_id;
  // Notification delivery and the retry timer do not depend on the list read.
  await Promise.all([notify({ action: "alert", id: data.id }),loadAlerts().catch(reportAsync)]);
  if(!originalUser||me?.user_id!==originalUser||closingSession)return;
  // إعادة التنبيه لمن لم يقبل أو يعتذر ما دام المرسل متصلاً.
  let retries=0;const user=me.user_id;
  function schedule(){
    const timer=setTimeout(async()=>{
      alertRetryTimers.delete(timer);
      if(me?.user_id!==user||closingSession)return;
      try{const r=check(await db.from("alerts").select("id,active").eq("id",data.id).maybeSingle());if(!r.data?.active)return;await fn("push",{action:"alert",id:data.id});}catch(e){ClanRuntime.metrics.errors++;}
      if(++retries<3&&!closingSession)schedule();
    },60000);
    alertRetryTimers.add(timer);
  }
  schedule();
});


// أدوات المسح الشامل: لا تظهر ولا تعمل إلا للقائد، مع تحقق مستقل داخل قاعدة البيانات.
async function runLeaderClear(button, rpcName, confirmation, afterClear, successText, failureText) {
  if (!isLeader()) { say("هذه الصلاحية للقائد فقط."); return; }
  if (button.disabled) return;
  if (!await ask(confirmation)) return;
  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = "جارٍ المسح…";
  try {
    const result = await db.rpc(rpcName);
    if (result.error) throw result.error;
    const counts = result.data || {};
    await afterClear();
    const deleted = rpcName === "leader_clear_audit_logs"
      ? Number(counts.deleted || 0)
      : Number(counts.alerts_deleted || 0);
    const extra = rpcName === "leader_clear_alerts"
      ? ` وتم حذف ${Number(counts.receipts_deleted || 0)} استجابة.` : "";
    say(deleted > 0 ? `${successText} عدد المحذوف: ${deleted}.${extra}` : "تم تنفيذ العملية، لكن لا توجد سجلات لحذفها.");
  } catch (e) {
    console.error(rpcName, e);
    say(failureText + (e?.message ? " — " + e.message : "") + (e?.code ? " [" + e.code + "]" : ""));
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}
$("clearAudit").onclick = () => runLeaderClear(
  $("clearAudit"), "leader_clear_audit_logs",
  "سيتم حذف جميع سجلات التغييرات نهائياً. لا يمكن التراجع. هل أنت متأكد؟",
  loadAudit, "تم مسح جميع سجلات التغييرات.", "تعذر مسح السجل"
);
$("clearAlerts").onclick = () => runLeaderClear(
  $("clearAlerts"), "leader_clear_alerts",
  "سيتم حذف جميع بلاغات الاستنفار واستجابات الأعضاء نهائياً. لا يمكن التراجع. هل أنت متأكد؟",
  async () => { activeAlert = null; $("banner").hidden = true; await loadAlerts(); },
  "تم مسح جميع بلاغات الاستنفار واستجاباتها.", "تعذر مسح الاستنفار"
);

// سجل التغييرات: لا يُحمّل إلا للقائد، وتتحكم سياسات Supabase بالوصول الفعلي.
async function loadAudit() {
  if (!canSeeAudit()) throw new Error("السجل متاح للقائد فقط.");
  const uid=me.user_id;
  const { data, error } = await db.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error("تعذر تحميل السجل. تأكد من تطبيق ملف تحديث قاعدة البيانات: " + error.message);
  if(closingSession||me?.user_id!==uid||!canSeeAudit()||page!=="audit")return;
  const what = { messages: "رسالة", orders: "توجيه", members: "عضو", alerts: "فزعة" };
  const did = { insert: "جديد", update: "تعديل", delete: "حذف" };
  $("auditList").replaceChildren(...data.filter(item=>item.entity!=="messages"||(!item.details?.recipient&&!item.details?.record?.recipient)).map(item => {
    const li = el("li"), detail = item.details || {}, record = detail.record || {};
    li.dataset.entity=item.entity;
    const author = item.entity === "messages" ? names[detail.user_id] || "عضو محذوف" : "";
    li.append(el("b", `${did[item.action] || item.action} ${what[item.entity] || item.entity}`),
      el("small", [author && "كاتبها: " + author, "بواسطة: " + (names[item.actor_id] || "النظام"), when(item.created_at)].filter(Boolean).join(" · ")),
      el("div", detail.body || detail.name || ""));
    if (item.entity === "messages" && record.image) li.append(small("عرض الصورة", async () => {
      const img = el("img", "", "shot"); const url = await signed(record.image);
      if (!url) throw new Error("الصورة غير متاحة.");
      img.src = url; li.append(img);
    }));
    return li;
  }));
}

const safe = f => f().catch(e => say(e.message));
function onPage(name) {
  if (!me) return;
  const load = { roster: async () => { drawRoster();if(!connected||Date.now()-membersFetchedAt>15000){await loadMembers();if(page==="roster")drawRoster()} },
    alerts: loadAlerts, audit: canSeeAudit() ? loadAudit : null }[name];
  if (load) safe(load);
}
const refreshAlertsSoon=ClanRuntime.debounce(()=>loadAlerts(),200,1200);
function featuresStart() {
  if(featuresChannel)return;
  $("gname").value = me.game_name; $("grole").value = me.role_title; $("gstatus").value = me.status; $("gnotes").value = me.notes;
  $("alertForm").hidden = !(canManage()||!!me.can_alert);
  const c = featuresChannel = db.channel("features");
  const on=table=>c.on("postgres_changes",{event:"*",schema:"public",table},refreshAlertsSoon);
  on("alerts");on("receipts");
  c.subscribe(status=>{if(closingSession||c!==featuresChannel)return;featuresConnected=status==="SUBSCRIBED";if(featuresConnected)refreshAlertsSoon();});
  refreshAlertsSoon();
  let lastPoll=Date.now();
  featuresTimer=setInterval(()=>{
    if(!me||closingSession||navigator.onLine===false)return;
    const interval=featuresConnected&&connected&&c.state==='joined'&&db.realtime.isConnected()
      ? (page==='alerts'||activeAlert?60000:90000) : 20000;
    if(Date.now()-Math.max(lastPoll,alertsSyncedAt)>=interval){lastPoll=Date.now();refreshAlertsSoon();}
  },10000);
}
function stopFeatures(){
  clearInterval(featuresTimer);refreshAlertsSoon.cancel();
  for(const timer of alertRetryTimers)clearTimeout(timer);
  alertRetryTimers.clear();
  if(featuresChannel){db.removeChannel(featuresChannel).catch(()=>{});featuresChannel=null;}
  featuresConnected=false;
}
document.addEventListener("visibilitychange",()=>{if(me&&!closingSession&&!document.hidden)refreshAlertsSoon();});
