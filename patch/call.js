"use strict";
// WebRTC call signaling through authenticated private Supabase Realtime channels.
// Perfect-negotiation handling avoids simultaneous-offer collisions.
let call = null;
let attempt=0;
const ICE = { iceServers: [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" }
] };
const topic = who => who ? "call:dm:" + [me.user_id, who].sort().join(":") : "call:clan";

function info() {
  if (!call) return;
  const n = Object.values(call.peers).map(p => names[p.id]).filter(Boolean);
  $("callinfo").textContent = n.length ? "📞 معك: " + n.join("، ") : "📞 بانتظار الرد...";
  renderCallPeers();
}
// A group invitation can create dozens of offers, answers and ICE candidates.
// Only recipients advertising v2 get a batch. Private calls and legacy clients
// retain the original signaling protocol and their own private channel.
function schedulePeers(owner){
  if(owner.infoTimer||owner.ended)return;
  owner.infoTimer=setTimeout(()=>{owner.infoTimer=0;if(call===owner)info()},65);
}
async function transmit(owner,to,data){
  if(call!==owner||!me||!owner.channel)return;
  const status=await owner.channel.send({type:"broadcast",event:"signal",payload:{from:me.user_id,to,session:owner.session,...data}});
  if(status!=="ok")throw new Error("تعذر إرسال إشارة المكالمة: "+status);
}
function flushSignals(owner){
  clearTimeout(owner.flushTimer);owner.flushTimer=0;
  const list=owner.outgoing.splice(0);
  if(call!==owner||owner.ended)return;
  let batch=[],size=0;
  function submit(){
    if(!batch.length)return;
    const entries=batch;batch=[];size=0;
    transmit(owner,null,{v:2,entries}).catch(e=>{if(call===owner)say(e.message)});
  }
  for(const item of list){
    if(owner.peers[item.to]!==item.peer)continue;
    if(size+item.size>100000||batch.length>=48)submit();
    batch.push(item.frame);size+=item.size;
  }
  submit();
}
// Request mono Opus with longer packets in large clan calls only.
// Send this preference to the other end without mutating localDescription.
function speechDescription(desc){
 const sdp=desc.sdp;
 const opus=sdp.match(/^a=rtpmap:(\d+) opus\/48000/im);
 if(!opus)return desc;
 const prefix='a=fmtp:'+opus[1]+' ';
 const lines=sdp.split('\r\n').map(line=>{
   if(line==='a=ptime:20')return 'a=ptime:40';
   if(!line.startsWith(prefix))return line;
   const parts=line.slice(prefix.length).split(';').filter(x=>!/^\s*(maxaveragebitrate|usedtx|stereo)=/.test(x));
   return prefix+[...parts,'maxaveragebitrate=28000','usedtx=1','stereo=0'].join(';');
 });
 if(!lines.some(x=>x.startsWith('a=ptime:')))lines.splice(lines.length-1,0,'a=ptime:40');
 return {type:desc.type,sdp:lines.join('\r\n')};
}
async function signal(to,data,owner=call){
  if(!owner||call!==owner||!me||!owner.channel)return;
  if(data.sdp&&!owner.who&&Object.keys(owner.peers).length>=7)data={...data,sdp:speechDescription(data.sdp)};
  if(!owner.who && to && owner.modern.has(to) && owner.peers[to] && (data.sdp||data.candidate)){
    const frame={to,...data},size=JSON.stringify(frame).length;
    owner.outgoing.push({to,frame,size,peer:owner.peers[to]});
    if(owner.outgoing.length>=48)flushSignals(owner);
    else if(!owner.flushTimer)owner.flushTimer=setTimeout(()=>flushSignals(owner),64);
    return;
  }
  return transmit(owner,to,!owner.who&&(data.join||data.sdp)?{...data,v:2}:data);
}
function receiveSignal(owner,s){
  if(call!==owner||!me||closingSession||!s||typeof s.from!=="string"||
     !Object.hasOwn(names,s.from)||s.from===me.user_id||(s.to&&s.to!==me.user_id)||
     (owner.who&&s.from!==owner.who))return;
  const id=s.from;
  if(s.v===2&&s.sdp&&!owner.who)owner.modern.add(id);
  if(s.join){
    if(s.v===2&&!owner.who)owner.modern.add(id);else owner.modern.delete(id);
  }
  let list;
  if(s.entries!==undefined){
    if(owner.who||s.v!==2||!Array.isArray(s.entries)||s.entries.length>48)return;
    list=s.entries.filter(e=>e?.to===me.user_id&&(e.sdp||e.candidate))
      .map(e=>({from:id,session:s.session,to:me.user_id,sdp:e.sdp,candidate:e.candidate}));
    if(!list.length)return;
    owner.modern.add(id);
  }else list=[s];
  // Serialize each peer's async descriptions. Other peers remain independent.
  const prev=owner.receiving.get(id)||Promise.resolve();
  const task=prev.then(async()=>{
    for(const msg of list){
      if(call!==owner||owner.ended)return;
      try{await onSignal(msg)}catch(e){if(call===owner)say("تعذّر إعداد الاتصال: "+e.message)}
    }
  }).finally(()=>{if(owner.receiving.get(id)===task)owner.receiving.delete(id)});
  owner.receiving.set(id,task);
}

function connect(id) {
  const owner=call;
  if(owner.peers[id]) return owner.peers[id];
  const pc = new RTCPeerConnection(ICE);
  const p = { id, pc, ice: [], makingOffer: false, ignoreOffer: false,
    polite: me.user_id.localeCompare(id) > 0, audio: document.createElement("audio") };
  p.audio.autoplay = true; p.audio.playsInline = true;p.volume=peerVolume(id);applyPeerVolume(p,owner); $("audios").append(p.audio);
  routeSpeaker(p.audio).catch(reportAsync);
  call.stream.getTracks().forEach(t => pc.addTrack(t, call.stream));
  pc.ontrack = e => { p.audio.srcObject = e.streams[0]||new MediaStream([e.track]); routeSpeaker(p.audio).finally(()=>{if(call===owner&&owner.peers[id]===p)p.audio.play().catch(()=>{});}); };
  pc.onicecandidate = e => { if (e.candidate) signal(id, { candidate: e.candidate },owner).catch(err => say("تعذر إرسال بيانات الاتصال: " + err.message)); };
  pc.onconnectionstatechange = () => {
    if(call!==owner)return;
    if (pc.connectionState === "connected"){p.reconnectAttempts=0;p.reconnectWait=0;clearTimeout(p.reconnectTimer);say("تم الاتصال الصوتي.");}
    if (pc.connectionState === "failed") scheduleIceRecovery(owner,p,500);
    if (pc.connectionState === "disconnected"){say("انقطع الاتصال مؤقتاً، نحاول استعادته...");scheduleIceRecovery(owner,p,2000);}
  };
  pc.oniceconnectionstatechange = () => {
    if (pc.iceConnectionState === "failed") scheduleIceRecovery(owner,p,500);
  };
  call.peers[id] = p; schedulePeers(owner);
  // Give ICE a chance to finish before any retry, even for simultaneous joins.
  scheduleIceRecovery(owner,p,24000+Math.random()*3200);
  return p;
}
function scheduleIceRecovery(owner,p,delay=1200){
  if(call!==owner||owner.peers[p.id]!==p||closingSession)return;
  clearTimeout(p.reconnectTimer);
  // Each pair has a deterministic first responder. Its partner waits for
  // recovery before trying a second restart. Never race a pending description.
  const large=!owner.who&&Object.keys(owner.peers).length>=10;
  const stagger=(p.polite?3600:0)+Math.random()*(large?1900:420);
  if(large&&p.pc.connectionState==="disconnected")delay=Math.max(4000,delay);
  p.reconnectTimer=setTimeout(async()=>{
    if(call!==owner||owner.peers[p.id]!==p||closingSession||p.pc.connectionState==="connected")return;
    if(owner.receiving.has(p.id)||performance.now()-(p.negotiatedAt??-Infinity)<6000){
      scheduleIceRecovery(owner,p,3000);return;
    }
    if(navigator.onLine===false||owner.channel?.state!=="joined"){scheduleIceRecovery(owner,p,4000);return;}
    if((p.reconnectAttempts||0)>=4){say("تعذر استعادة صوت "+(names[p.id]||"عضو")+". قد يلزم TURN أو إعادة الاتصال.");return;}
    if(p.makingOffer||p.pc.signalingState!=="stable"){
      p.reconnectWait=(p.reconnectWait||0)+1;
      if(p.reconnectWait>=5){say("تعذر إكمال استعادة الاتصال. أعد المكالمة.");return;}
      if(!p.makingOffer&&p.pc.signalingState==="have-local-offer"&&p.reconnectWait>=2){
        try{await p.pc.setLocalDescription({type:"rollback"});}catch{}
      }
      scheduleIceRecovery(owner,p,2000);return;
    }
    p.reconnectWait=0;
    p.reconnectAttempts=(p.reconnectAttempts||0)+1;p.makingOffer=true;
    try{const offer=await p.pc.createOffer({iceRestart:true});if(call!==owner||owner.peers[p.id]!==p)return;await p.pc.setLocalDescription(offer);await signal(p.id,{sdp:p.pc.localDescription},owner);}
    catch(e){
      if(owner===call&&owner.peers[p.id]===p&&p.pc.connectionState!=="closed")reportAsync(e);
    }
    finally{p.makingOffer=false;if(call===owner&&owner.peers[p.id]===p&&p.pc.connectionState!=="connected")scheduleIceRecovery(owner,p,Math.min(30000,5000*2**(p.reconnectAttempts-1))+Math.random()*1000);}
  },delay+stagger);
}
window.addEventListener("online",()=>{if(call)for(const p of Object.values(call.peers)){p.reconnectAttempts=0;scheduleIceRecovery(call,p,750);}});
function drop(id) {
  const p = call?.peers[id]; if (!p) return;
  clearTimeout(p.offerTimer);clearTimeout(p.repairTimer);clearTimeout(p.reconnectTimer);p.pc.onicecandidate=null;p.pc.oniceconnectionstatechange=null;p.pc.ontrack=null;p.pc.onconnectionstatechange=null;p.pc.oniceconnectionstatechange=null;p.pc.close();p.audio.pause();p.audio.srcObject=null; p.audio.remove(); delete call.peers[id]; call.modern.delete(id);schedulePeers(call);
}
async function onSignal(s) {
  if (!call || !me || closingSession || !s?.from || !names[s.from] || s.from === me.user_id || (s.to && s.to !== me.user_id) || (call.who&&s.from!==call.who)) return;
  const owner=call;
  if (s.join) {
    // A reload can leave a working-looking peer with an obsolete transport.
    if(typeof s.session==="string" && s.session.length===36){
      const previous=owner.sessions.get(s.from);
      if(previous && previous!==s.session){drop(s.from);if(s.v===2)owner.modern.add(s.from)}
      owner.sessions.set(s.from,s.session);
    }
    if(!owner.who && s.v===2 && !s.deferred && me.user_id.localeCompare(s.from)>0){
      // Prefer a single initiator. A late arrival may have missed our join,
      // so keep a cancellable fallback outside the per-peer receive queue.
      const p=connect(s.from);
      clearTimeout(p.offerTimer);
      if(!p.pc.remoteDescription)p.offerTimer=setTimeout(()=>{
        if(call===owner && owner.peers[s.from]===p&&!p.pc.remoteDescription&&!p.makingOffer)
          receiveSignal(owner,{...s,deferred:true});
      },1400+Math.random()*550);
      return;
    }
    if(!owner.who&&s.v===2&&!owner.peers[s.from]){
      // Spread the initial offers across the room instead of starting every
      // microphone and ICE negotiation at the same instant.
      const ids=Object.keys(names).sort();
      if(ids.length>=7){
        const slot=(ids.indexOf(me.user_id)-ids.indexOf(s.from)+ids.length)%ids.length;
        await new Promise(done=>setTimeout(done,(slot%5)*22));
        if(call!==owner||owner.ended||!names[s.from])return;
      }
    }
    const p = call.peers[s.from] || connect(s.from);
    // Perfect negotiation remains the fallback for older peers.
    if (p.pc.connectionState==="connected")return;
    if (p.pc.signalingState === "stable" && !p.makingOffer) {
      try {
        p.makingOffer = true;
        await p.pc.setLocalDescription(await p.pc.createOffer());
        await signal(s.from, { sdp: p.pc.localDescription },owner);
      } finally { p.makingOffer = false; }
    }
    return;
  }
  if (s.bye) {if(!s.session||!owner.sessions.has(s.from)||owner.sessions.get(s.from)===s.session)drop(s.from);return}
  if (s.session && owner.sessions.has(s.from) && s.session!==owner.sessions.get(s.from))return;
  if(s.session)owner.sessions.set(s.from,s.session);
  const p = call.peers[s.from] || connect(s.from);
  if (s.sdp && ["offer","answer"].includes(s.sdp.type)&&typeof s.sdp.sdp==="string"&&s.sdp.sdp.length<100000) {
    if(s.sdp.type==="answer"&&p.pc.signalingState!=="have-local-offer")return;
    const collision = s.sdp.type === "offer" && (p.makingOffer || p.pc.signalingState !== "stable");
    p.ignoreOffer = !p.polite && collision;
    if (p.ignoreOffer) return;
    if (collision) await p.pc.setLocalDescription({ type: "rollback" });
    await p.pc.setRemoteDescription(s.sdp);
    clearTimeout(p.offerTimer);
    clearTimeout(p.repairTimer);p.repairSdp=null;p.negotiatedAt=performance.now();
    for (const c of p.ice.splice(0)){
      if(c.usernameFragment&&!s.sdp.sdp.includes("a=ice-ufrag:"+c.usernameFragment))continue;
      try{await p.pc.addIceCandidate(c)}catch{reportAsync()}
    }
    if (s.sdp.type === "offer") {
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      await signal(s.from, { sdp: p.pc.localDescription },owner);
    }
  } else if (s.candidate && !p.ignoreOffer) {
    if (p.pc.remoteDescription && (!s.candidate.usernameFragment||p.pc.remoteDescription.sdp.includes("a=ice-ufrag:"+s.candidate.usernameFragment))) await p.pc.addIceCandidate(s.candidate);
    else if(p.ice.length<256)p.ice.push(s.candidate);
  }
}
let joining=false;
async function joinCall(){
 if(joining)return;
 joining=true;window.clanDesktop?.setUpdateBusy?.(true);
 try{await beginCall()}finally{joining=false;window.clanDesktop?.setUpdateBusy?.(!!(call||ringer));}
}
async function beginCall(){
  if(!me||closingSession)return;
  if(call)return say("أنت في مكالمة. أنهها أولاً.");
  const who=peer,user=me.user_id,token=++attempt;
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return say("المتصفح لا يدعم المكالمات الصوتية.");
  stopVoiceTest();$("call").disabled=true;
  let raw,owner;
  try{
    raw=await openMicrophone();
    if(closingSession||me?.user_id!==user||attempt!==token){stopTracks(raw);return;}
    await db.realtime.setAuth();
    if(closingSession||me?.user_id!==user||attempt!==token){stopTracks(raw);return;}
    owner={session:crypto.randomUUID(),sessions:new Map(),who,raw,stream:raw,channel:null,lease:null,peers:Object.create(null),modern:new Set(),receiving:new Map(),outgoing:[],muted:false,deafened:false,statsBusy:false,announced:false};
    call=owner;pttDown=false;
    const capture=await createCapture(raw,owner);
    if(call!==owner||closingSession||attempt!==token){capture.close();return;}
    owner.capture=capture;owner.stream=capture.stream;owner.raw=capture.raw;
    voiceStatus((capture.graph?"المايك المستخدم: ":"المعالجة غير متاحة؛ وضع VAD مغلق. المايك: ")+(raw.getAudioTracks()[0]?.label||"جهاز ويندوز الافتراضي"));
    // Spread diagnostics across clients. Keep the audio graph running at full rate.
    const monitor=async()=>{
      if(call!==owner||owner.ended)return;
      try{await updateCallStats(owner)}catch(e){reportAsync(e)}
      if(call===owner&&!owner.ended)owner.statsTimer=setTimeout(monitor,document.hidden?4500:Object.keys(owner.peers).length>=12?2100:1500);
    };
    owner.statsTimer=setTimeout(monitor,1200+Math.random()*500);
    $("callbar").hidden=false;$("mute").textContent="كتم المايك";$("deafen").textContent="كتم الاستماع";$("deafen").setAttribute("aria-pressed","false");$("applyMic").hidden=false;updatePTT();info();
    refreshAudioDevices(false).catch(reportAsync);
    owner.lease=acquireTopic(topic(who),{
      signal:payload=>receiveSignal(owner,payload),
      status:status=>{
        if(call!==owner||closingSession)return;owner.channel=owner.lease?.channel;
        if(status==="SUBSCRIBED")onCallSubscribed(owner,user).catch(e=>say("تعذّر بدء المكالمة: "+e.message));
        else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")$("callQuality").textContent="قناة الاتصال غير متاحة؛ نحاول استعادتها.";
      }
    });
    owner.channel=owner.lease.channel;
  }catch(e){
    if(owner&&call===owner)hangUp();else stopTracks(raw);
    say(e?.name==="NotAllowedError"?"اسمح للتطبيق باستخدام المايكروفون من إعدادات ويندوز.":(e.message||"تعذر تشغيل المايك."));
  }finally{$("call").disabled=false;}
}
async function onCallSubscribed(owner,user){
  if(call!==owner||closingSession||!owner.channel)return;
  const recovering=owner.subscribed;owner.subscribed=true;
  await signal(null,{join:true},owner);
  if(recovering)for(const p of Object.values(owner.peers))if(p.pc.connectionState!=="connected")scheduleIceRecovery(owner,p,4500+Math.random()*1500);
  if(call!==owner||closingSession)return;
  if(!owner.announced&&!Object.keys(owner.peers).length){
    owner.announced=true;
    await room.send({type:"broadcast",event:"ring",payload:{from:user,to:owner.who}});
    if(call===owner)notify({action:"call",to:owner.who}).catch(reportAsync);
  }
}
function peerVolume(id){
  const key="9qr.peer.volume."+(me?.user_id||"")+":"+id;
  try{const raw=localStorage.getItem(key);return raw==null?1:Math.max(0,Math.min(1,Number(raw)||0));}catch{return 1;}
}
function applyPeerVolume(p,owner=call){
  p.audio.volume=Math.max(0,Math.min(1,(p.volume??peerVolume(p.id))*voicePrefs.outputGain/100));
  p.audio.muted=!!owner?.deafened;
}
function renderCallPeers(){
  const box=$("callPeers");if(!call){box.replaceChildren();return;}
  box.replaceChildren(...Object.values(call.peers).map(p=>{
    const row=el("div","","call-peer"),state=el("span","●","call-speaker");
    state.classList.toggle?.("speaking",!!p.speaking);p.stateLabel=state;
    const label=el("span",names[p.id]||"عضو"),slider=el("input");slider.type="range";slider.min=0;slider.max=100;slider.value=String(Math.round((p.volume??peerVolume(p.id))*100));
    slider.setAttribute("aria-label","صوت "+(names[p.id]||"عضو"));
    slider.oninput=()=>{p.volume=Number(slider.value)/100;applyPeerVolume(p);localStorage.setItem("9qr.peer.volume."+me.user_id+":"+p.id,String(p.volume));};
    row.append(state,label,slider);return row;
  }));
}
// Only after persistent loss in a large call. Never change device settings.
async function adaptAudio(p,loss,large){
  if(p.tuning||p.unsupported||!Number.isFinite(loss))return;
  p.bad=large&&loss>=8?(p.bad||0)+1:0;
  p.good=!large||loss<=2?(p.good||0)+1:0;
  const limit=!p.limited&&p.bad>=3,restore=p.limited&&p.good>=5;
  if(!limit&&!restore)return;
  const sender=p.pc.getSenders().find(s=>s.track?.kind==='audio');
  if(!sender?.getParameters||!sender.setParameters)return;
  p.tuning=true;
  try{
    const options=sender.getParameters(),e=options.encodings?.[0];
    if(!e)return;
    if(limit){
      if(e.maxBitrate!=null&&e.maxBitrate<=32000)return;
      p.previousRate=e.maxBitrate;e.maxBitrate=32000;
    }else if(p.previousRate==null)delete e.maxBitrate;else e.maxBitrate=p.previousRate;
    await sender.setParameters(options);p.limited=limit;p.bad=p.good=0;
  }catch{p.unsupported=true}finally{p.tuning=false}
}
// STUN keepalives can survive a broken media route. Use packet counters,
// never audio volume, so a quiet microphone does not count as a lost call.
async function observeMedia(owner,p,count){
  const now=performance.now();
  if(count!==p.rxCount){
    p.rxCount=count;p.rxAt=now;p.stalls=0;
    return;
  }
  if(now-p.rxAt<(p.polite?13000:9000)||now<(p.nextRepair||0)||p.stalls>=2||
     now-(p.negotiatedAt||0)<8000||p.makingOffer||p.pc.signalingState!=="stable"||
     p.pc.connectionState!=="connected"||!navigator.onLine||owner.channel?.state!=="joined"||
     owner.receiving.has(p.id)||owner!==call||owner.peers[p.id]!==p||closingSession)return;
  const receiving=p.pc.getTransceivers().some(t=>t.receiver.track.kind==='audio'&&
    t.receiver.track.readyState==='live'&&['sendrecv','recvonly'].includes(t.currentDirection));
  if(!receiving)return;
  p.stalls++;p.nextRepair=now+30000;p.makingOffer=true;
  try{
    const desc=await p.pc.createOffer({iceRestart:true});
    if(owner!==call||owner.peers[p.id]!==p||p.pc.signalingState!=="stable"||p.rxCount!==count)return;
    await p.pc.setLocalDescription(desc);
    if(owner===call&&owner.peers[p.id]===p){
      await signal(p.id,{sdp:p.pc.localDescription},owner);
      clearTimeout(p.repairTimer);
      p.repairTimer=setTimeout(async()=>{
        if(call===owner&&owner.peers[p.id]===p&&!p.makingOffer&&!owner.receiving.has(p.id)&&
           p.pc.signalingState==="have-local-offer"&&p.pc.localDescription?.sdp===p.repairSdp){
          try{await p.pc.setLocalDescription({type:"rollback"})}catch{}
        }
      },11000);
      p.repairSdp=p.pc.localDescription?.sdp;
    }
  }finally{p.makingOffer=false}
}
async function updateCallStats(owner){
  if(call!==owner||owner.statsBusy||closingSession)return;
  owner.statsBusy=true;
  try{
    const measurements=[];
    const peers=Object.values(owner.peers);
    let scanned=0;
    for(const p of peers){
      if(++scanned%5===0)await new Promise(r=>setTimeout(r,12));
      if(call!==owner)return;
      if(p.pc.connectionState!=="connected"||typeof p.pc.getStats!=="function")continue;
      try{
        const stats=await p.pc.getStats();let inbound=0,level=null,rtt=null,jitter=null,loss=null,outLoss=null;
        stats.forEach(r=>{
          if(r.type==="remote-inbound-rtp"&&(r.kind==="audio"||r.mediaType==="audio")&&Number.isFinite(r.fractionLost)&&r.fractionLost>=0&&r.fractionLost<=1&&p.lastReport!==r.timestamp){
            p.lastReport=r.timestamp;outLoss=r.fractionLost*100;
          }
          if(r.type==="inbound-rtp" &&(r.kind==="audio"||r.mediaType==="audio")){
            inbound+=r.packetsReceived||0;
            if(Number.isFinite(r.audioLevel))level=r.audioLevel;
            if(Number.isFinite(r.jitter))jitter=r.jitter*1000;
            if(Number.isFinite(r.packetsLost)&&Number.isFinite(r.packetsReceived)){
              const prev=p.packetStats;p.packetStats={lost:r.packetsLost,received:r.packetsReceived};
              if(prev){const lost=Math.max(0,r.packetsLost-prev.lost),received=Math.max(0,r.packetsReceived-prev.received);if(lost+received>0)loss=100*lost/(lost+received);}
            }
          }
          if(r.type==="candidate-pair"&&r.state==="succeeded"&&(r.nominated||r.selected)&&Number.isFinite(r.currentRoundTripTime))rtt=r.currentRoundTripTime*1000;
        });
        if(call!==owner||owner.peers[p.id]!==p)continue;
        observeMedia(owner,p,inbound).catch(reportAsync);
        adaptAudio(p,outLoss,peers.length>=6).catch(reportAsync);
        p.speaking=level!=null&&level>.025;p.stateLabel?.classList.toggle("speaking",p.speaking);
        p.stateLabel?.setAttribute("title",p.speaking?"يتحدث الآن":"");
        if(rtt!=null||loss!=null||jitter!=null)measurements.push({rtt,loss,jitter});
      }catch{}
    }
    if(call!==owner)return;
    const values=k=>measurements.map(x=>x[k]).filter(x=>x!=null),max=k=>values(k).length?Math.max(...values(k)):null;
    const rtt=max("rtt"),loss=max("loss"),jitter=max("jitter");
    const bad=(rtt!=null&&rtt>350)||(loss!=null&&loss>8)||(jitter!=null&&jitter>70);
    const fair=(rtt!=null&&rtt>180)||(loss!=null&&loss>3)||(jitter!=null&&jitter>30);
    $("callQuality").textContent=measurements.length?("جودة الاتصال: "+(bad?"ضعيفة":fair?"متوسطة":"جيدة")+(rtt!=null?" · "+Math.round(rtt)+" ms":"")+(loss!=null?" · فقد حزم "+loss.toFixed(1)+"%":"")):"جودة الاتصال: بانتظار القياسات";
  }finally{owner.statsBusy=false;}
}
let switchingMic=false;
async function switchMicrophone(){
  const owner=call;if(!owner||switchingMic||closingSession)return;
  switchingMic=true;$("applyMic").disabled=true;
  let raw,capture,previous=owner.capture,swapped=[];
  try{
    raw=await openMicrophone();
    if(call!==owner||closingSession){stopTracks(raw);return;}
    capture=await createCapture(raw,owner);
    if(call!==owner||closingSession){capture.close();return;}
    const track=capture.stream.getAudioTracks()[0],oldTrack=previous.stream.getAudioTracks()[0];
    if(!track)throw Error("لا يوجد مسار صوت");
    // New peers use the new stream while existing senders are replaced.
    owner.stream=capture.stream;
    const peers=Object.values(owner.peers);
    let scanned=0;
    for(const p of peers){
      if(++scanned%5===0)await new Promise(r=>setTimeout(r,12));
      if(call!==owner)throw Error("انتهت المكالمة");
      for(const sender of p.pc.getSenders().filter(s=>s.track?.kind==="audio"&&s.track!==track)){
        await sender.replaceTrack(track);swapped.push(sender);
      }
    }
    if(call!==owner)throw Error("انتهت المكالمة");
    owner.capture=capture;owner.raw=raw;previous.close();voiceStatus("تم تطبيق المايك: "+(raw.getAudioTracks()[0]?.label||"جهاز ويندوز الافتراضي"));
  }catch(e){
    if(call===owner){
      owner.stream=previous.stream;
      const oldTrack=previous.stream.getAudioTracks()[0];
      for(const p of Object.values(owner.peers))for(const sender of p.pc.getSenders().filter(s=>s.track?.kind==="audio"&&s.track!==oldTrack))await sender.replaceTrack(oldTrack).catch(()=>{});
    }
    if(capture)capture.close();else stopTracks(raw);
    throw e;
  }finally{switchingMic=false;$("applyMic").disabled=false;}
}
function hangUp(){
  attempt++;
  if(!call)return;
  const owner=call;
  if(owner.channel)signal(null,{bye:true},owner).catch(()=>{});
  owner.ended=true;clearTimeout(owner.infoTimer);clearTimeout(owner.flushTimer);owner.outgoing.length=0;owner.receiving.clear();
  clearTimeout(owner.statsTimer);Object.keys(owner.peers).forEach(drop);
  owner.capture?.close();stopTracks(owner.raw);if(owner.stream!==owner.raw)stopTracks(owner.stream);
  call=null;pttDown=false;owner.lease?.release();
  window.clanDesktop?.setUpdateBusy?.(!!(joining||ringer));
  $("callbar").hidden=true;$("applyMic").hidden=true;$("callQuality").textContent="";$("callPeers").replaceChildren();showMicLevel(0);updatePTT();
}
$("call").onclick=()=>joinCall().catch(e=>say(e.message));
$("hang").onclick=hangUp;
$("mute").onclick=()=>{
  if(!call)return;call.muted=!call.muted;call.capture?.update();$("mute").textContent=call.muted?"إلغاء كتم المايك":"كتم المايك";
};
$("deafen").onclick=()=>{
  if(!call)return;call.deafened=!call.deafened;call.capture?.update();
  for(const p of Object.values(call.peers))applyPeerVolume(p);
  $("deafen").setAttribute("aria-pressed",String(call.deafened));$("deafen").textContent=call.deafened?"إلغاء كتم الاستماع":"كتم الاستماع";
};
window.addEventListener("pagehide", hangUp);
