"use strict";
// Local audio preferences; browser device IDs are scoped to this Electron origin.
// No device/audio data is uploaded to Supabase.
const voiceDefaults={input:"",output:"",echo:true,noise:true,agc:false,mode:"vad",sensitivity:50,autoThreshold:false,inputGain:100,outputGain:100,pttKey:"F8",loopback:false};
function loadVoicePrefs(){
  try{const p=JSON.parse(localStorage.getItem("9qr.voice.v2")||"{}");return {...voiceDefaults,
    input:typeof p.input==="string"?p.input.slice(0,256):"",output:typeof p.output==="string"?p.output.slice(0,256):"",
    echo:p.echo!==false,noise:p.noise!==false,agc:p.agc===true,
    mode:["vad","ptt","open"].includes(p.mode)?p.mode:"vad",sensitivity:Number.isFinite(p.sensitivity)?Math.max(0,Math.min(100,p.sensitivity)):50,
    autoThreshold:p.autoThreshold===true,inputGain:Number.isFinite(p.inputGain)?Math.max(0,Math.min(150,p.inputGain)):100,outputGain:Number.isFinite(p.outputGain)?Math.max(0,Math.min(100,p.outputGain)):100,
    pttKey:/^F(?:[2346789]|1[012])$/.test(p.pttKey)?p.pttKey:"F8",loopback:p.loopback===true};}
  catch{return {...voiceDefaults};}
}
let voicePrefs=loadVoicePrefs(),pttDown=false,deviceRefresh=null,deviceGeneration=0,voiceTest=null,voiceTestGeneration=0,speakerTest=null,outputGeneration=0;
const stopTracks=s=>s?.getTracks().forEach(t=>{try{t.stop();}catch{}});
function saveVoicePrefs(){try{localStorage.setItem("9qr.voice.v2",JSON.stringify(voicePrefs));}catch{}}
function voiceStatus(t){$("deviceStatus").textContent=t;}
function audioConstraints(p=voicePrefs){
  const audio={echoCancellation:p.echo,noiseSuppression:p.noise,autoGainControl:p.agc,channelCount:1};
  if(p.input)audio.deviceId={exact:p.input};
  return {audio,video:false};
}
async function openMicrophone(p=voicePrefs){
  const media=navigator.mediaDevices;
  if(!media?.getUserMedia)throw new Error("الوصول إلى المايك غير متاح.");
  try{return await media.getUserMedia(audioConstraints(p));}
  catch(e){
    if(!p.input||!["NotFoundError","OverconstrainedError","DevicesNotFoundError"].includes(e?.name))throw e;
    voiceStatus("الجهاز المختار غير متاح؛ نستخدم جهاز ويندوز الافتراضي.");
    return await media.getUserMedia(audioConstraints({...p,input:""}));
  }
}
// Windows publishes default/communications aliases along with actual endpoints.
function deviceChoices(devices,kind){
  const records=devices.filter(d=>d.kind===kind&&d.deviceId);
  const def=records.find(d=>d.deviceId==="default");
  const result=[{id:"",label:"افتراضي ويندوز"+(def?.label?" — "+def.label.replace(/^Default\s*[-–:]\s*/i,""):"")}];
  const seen=new Set(["default","communications"]),labels=new Map();
  for(const d of records){
    if(seen.has(d.deviceId))continue;seen.add(d.deviceId);
    const name=d.label?.trim()||((kind==="audioinput"?"مايكروفون ":"سماعة ")+result.length);
    const count=(labels.get(name)||0)+1;labels.set(name,count);
    result.push({id:d.deviceId,label:count>1?name+" ("+count+")":name});
  }
  return result;
}
function setDeviceOptions(select,devices,kind,selected){
  const choices=deviceChoices(devices,kind);
  if(selected==="default")selected="";
  if(selected==="communications"){
    const alias=devices.find(d=>d.kind===kind&&d.deviceId==="communications");
    const target=alias&&devices.find(d=>d.kind===kind&&d.deviceId!=="communications"&&d.deviceId!=="default"&&d.groupId&&d.groupId===alias.groupId);
    if(target)selected=target.deviceId;
  }
  const opts=choices.map(d=>{const op=el("option",d.label);op.value=d.id;return op;});
  if(selected&&!opts.some(o=>o.value===selected)){const missing=el("option","الجهاز المحفوظ (غير متاح حاليًا)");missing.value=selected;opts.push(missing);}
  select.replaceChildren(...opts);select.value=selected;return selected;
}
async function refreshAudioDevices(requestLabels=false){
  const media=navigator.mediaDevices;
  if(!media?.enumerateDevices){voiceStatus("المحرك لا يتيح اكتشاف الأجهزة. سيُستخدم افتراضي ويندوز.");return;}
  if(deviceRefresh){if(!requestLabels)return deviceRefresh;await deviceRefresh;}
  const gen=++deviceGeneration;
  deviceRefresh=(async()=>{
    let permissionStream;
    try{
      let devices=await media.enumerateDevices();
      if(requestLabels&&!voiceTest&&!call&&!$("testMic").disabled&&(!devices.some(d=>d.kind==="audioinput"&&d.label)||!devices.some(d=>d.kind==="audiooutput"&&d.label))){
        try{permissionStream=await media.getUserMedia({audio:true,video:false});devices=await media.enumerateDevices();}
        catch(e){voiceStatus("تعذر إذن المايك؛ اختر افتراضي ويندوز أو افتح إعدادات الصوت.");}
      }
      if(gen!==deviceGeneration)return;
      voicePrefs.input=setDeviceOptions($("micDevice"),devices,"audioinput",voicePrefs.input);
      voicePrefs.output=setDeviceOptions($("speakerDevice"),devices,"audiooutput",voicePrefs.output);saveVoicePrefs();
      const ni=deviceChoices(devices,"audioinput").length-1,no=deviceChoices(devices,"audiooutput").length-1;
      const labels=devices.some(d=>d.label);
      voiceStatus(labels?"الأجهزة: "+ni+" مايك · "+no+" مخرج صوت. اختيار الافتراضي يتبع ويندوز.":"اضغط اكتشاف أجهزة ويندوز للسماح بعرض الأسماء.");
    }catch{voiceStatus("تعذّر اكتشاف الأجهزة؛ يتم استخدام افتراضي ويندوز.");}
    finally{stopTracks(permissionStream);}
  })().finally(()=>{deviceRefresh=null;});
  return deviceRefresh;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function dbOf(rms){return clamp(20*Math.log10(Math.max(.000001,rms)),-100,0);}
function showMicLevel(rms=0,state=null){
  const db=dbOf(rms),level=Math.round(clamp((db+65)/65,0,1)*100);
  $("micLevel").value=level;$("micLevelText").textContent="مستوى المايك: "+(rms?db.toFixed(1):"−∞")+" dBFS";
  const gate=$("micGate");gate.dataset.open=String(!!state?.open);
  gate.textContent=state?(state.open?"● يمر الصوت":"○ الصوت محجوب")+(voicePrefs.mode==="vad"?" · العتبة "+state.threshold.toFixed(0)+" dBFS":""):"بوابة الصوت — غير نشطة";
}
function rmsOf(buffer){let sum=0;for(let i=0;i<buffer.length;i++)sum+=buffer[i]*buffer[i];return Math.sqrt(sum/buffer.length);}
function thresholdFor(sensitivity){return Math.pow(10,(-22-43*clamp(sensitivity,0,100)/100)/20);}
function calculateGate(state,rms,now,prefs=voicePrefs){
  const db=dbOf(rms);
  // Adaptive threshold follows only quiet frames; it cannot chase normal speech.
  if(prefs.autoThreshold&&db<Math.min(-40,state.noiseFloor+8))state.noiseFloor=clamp(state.noiseFloor*.96+db*.04,-80,-37);
  state.threshold=prefs.autoThreshold?clamp(state.noiseFloor+12,-65,-29):dbOf(thresholdFor(prefs.sensitivity));
  if(db>=state.threshold)state.hold=now+230;
  return db>=state.threshold||now<state.hold;
}
function transmitAllowed(muted=false){return !muted&&(voicePrefs.mode!=="ptt"||pttDown);}
function updatePTT(){
  $("pttHold").hidden=!(call&&voicePrefs.mode==="ptt");
  $("pttHold").textContent=pttDown?"تتحدث الآن":"اضغط للتحدث ("+voicePrefs.pttKey+")";
  $("pttHold").setAttribute("aria-pressed",String(pttDown));
  call?.capture?.update();voiceTest?.capture?.update();
}
function setPTT(value){pttDown=!!value&&!!(call||voiceTest)&&voicePrefs.mode==="ptt";updatePTT();}
async function createCapture(raw,owner,{monitor=false}={}){
  const state={raw,stream:raw,monitorStream:null,ctx:null,timer:null,closed:false,hold:0,rms:0,graph:false,noiseFloor:-58,threshold:-43,open:false,above:false};
  state.update=()=>{
    if(state.closed)return;
    const allowed=transmitAllowed(owner.muted||owner.deafened);
    const gateOpen=allowed&&(voicePrefs.mode!=="vad"||state.above);
    state.open=gateOpen;
    if(state.graph){
      // Do not continuously reschedule gain ramps when the target is unchanged.
      if(state.lastGate!==gateOpen){state.lastGate=gateOpen;state.gate.gain.setTargetAtTime(gateOpen?1:0,state.ctx.currentTime,gateOpen?.004:.045);}
      const input=voicePrefs.inputGain/100;
      if(state.lastInput!==input){state.lastInput=input;state.gain.gain.setTargetAtTime(input,state.ctx.currentTime,.018);}
      if(state.lastAllowed!==allowed){state.lastAllowed=allowed;for(const t of state.stream.getAudioTracks())t.enabled=allowed;}
    }else for(const t of raw.getAudioTracks())t.enabled=allowed&&voicePrefs.mode!=="vad";
  };
  state.update();let resumeTimer;
  try{
    const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error("AudioContext unavailable");
    const ctx=state.ctx=new Ctx(),src=ctx.createMediaStreamSource(raw),hp=ctx.createBiquadFilter(),meter=ctx.createAnalyser(),gain=ctx.createGain(),gate=ctx.createGain(),out=ctx.createMediaStreamDestination();
    hp.type="highpass";hp.frequency.value=85;meter.fftSize=window.Float32Array?2048:1024;gain.gain.value=voicePrefs.inputGain/100;gate.gain.value=0;
    src.connect(hp).connect(gain).connect(meter).connect(gate).connect(out);
    // Stable monitor uses a separate pre-gate destination, never the outgoing gated stream.
    if(monitor){const monitorOut=ctx.createMediaStreamDestination();gain.connect(monitorOut);state.monitorStream=monitorOut.stream;}
    await Promise.race([ctx.resume(),new Promise((_,rej)=>{resumeTimer=setTimeout(()=>rej(Error("Audio start timeout")),1800);})]);
    state.stream=out.stream;state.gate=gate;state.gain=gain;state.graph=true;
    for(const t of raw.getAudioTracks())t.enabled=true;
    const buf=new Float32Array(meter.fftSize);
    state.sample=()=>{
      if(state.closed)return;
      meter.getFloatTimeDomainData(buf);state.rms=rmsOf(buf);state.above=calculateGate(state,state.rms,Date.now());
      state.update();
      if((call?.capture===state||voiceTest?.capture===state)&&!document.hidden&&
         !$("settings").hidden&&!$("atlasDialog")?.open&&performance.now()-(state.lastMeter||0)>75){
        showMicLevel(state.rms,state);state.lastMeter=performance.now();
      }
    };
    state.timer=setInterval(state.sample,35);state.sample();
  }catch(e){
    stopTracks(state.monitorStream);state.monitorStream=null;if(state.ctx)state.ctx.close().catch(()=>{});state.ctx=null;state.graph=false;state.stream=raw;ClanRuntime.metrics.errors++;
    voiceStatus("تعذّر معالج الصوت؛ اختر مايك مفتوح أو اضغط للتحدث. تنشيط الصوت متوقف حمايةً للخصوصية.");
  }finally{clearTimeout(resumeTimer);}
  state.update();
  state.close=()=>{if(state.closed)return;state.closed=true;clearInterval(state.timer);stopTracks(state.monitorStream);stopTracks(state.stream);if(state.stream!==raw)stopTracks(raw);state.ctx?.close().catch(()=>{});};
  return state;
}
function stopVoiceTest(){
  voiceTestGeneration++;
  if(voiceTest){clearTimeout(voiceTest.end);voiceTest.audio?.pause();if(voiceTest.audio)voiceTest.audio.srcObject=null;voiceTest.capture?.close();voiceTest=null;}
  if(speakerTest){clearTimeout(speakerTest.timer);speakerTest.audio.pause();speakerTest.audio.src="";speakerTest=null;}
  $("testMic").textContent="اختبار المايك";if(!call){setPTT(false);showMicLevel(0);}
}
async function testMicrophone(){
  if(voiceTest){stopVoiceTest();return;}
  if(call){voiceStatus("المؤشر يعرض المايك المستخدم في المكالمة الحالية.");return;}
  stopVoiceTest();const gen=++voiceTestGeneration;$("testMic").disabled=true;
  const monitor=voicePrefs.loopback;
  let raw,capture;
  try{
    // Local headphone loopback has no far-end audio. Echo cancellation, noise
    // suppression and AGC can pump/warp self-monitoring, so bypass for this test only.
    raw=await openMicrophone(monitor?{...voicePrefs,echo:false,noise:false,agc:false}:voicePrefs);
    if(gen!==voiceTestGeneration||call||closingSession){stopTracks(raw);return;}
    const owner={muted:false,deafened:false};capture=await createCapture(raw,owner,{monitor});
    if(gen!==voiceTestGeneration||call||closingSession){capture.close();return;}
    if(!capture.graph){capture.close();voiceStatus("تعذر تشغيل معالج اختبار الصوت.");return;}
    voiceTest={capture,end:setTimeout(()=>stopVoiceTest(),20000),audio:null};
    if(monitor){
      const audio=new Audio();voiceTest.audio=audio;audio.srcObject=capture.monitorStream;audio.volume=Math.min(.45,voicePrefs.outputGain/100);
      await routeSpeaker(audio);if(voiceTest?.audio!==audio)return;await audio.play().catch(()=>voiceStatus("تعذّر تشغيل المراقبة الصوتية."));
    }
    $("testMic").textContent="إيقاف الاختبار";
    voiceStatus(monitor?"استماع محلي ثابت لمدة 20 ثانية — مؤشر البوابة يختبر الحساسية دون قطع صوت الاستماع. استخدم سماعات الرأس.":"اختبار محلي لمدة 20 ثانية: غيّر الحساسية وراقب بوابة الصوت. لا تسجيل أو إرسال للشبكة.");
  }catch{capture?.close();stopTracks(raw);if(voiceTest?.capture===capture)stopVoiceTest();voiceStatus("تعذر تشغيل المايك. تحقق من إذن ويندوز والجهاز المختار.");}
  finally{$("testMic").disabled=false;}
}
async function routeSpeaker(audio){
  const gen=outputGeneration,requested=voicePrefs.output;
  if(typeof audio.setSinkId!=="function"){
    if(requested)voiceStatus("المحرك لا يدعم تحديد مخرج الصوت. اختر الافتراضي من ويندوز.");
    return !requested;
  }
  try{await audio.setSinkId(requested||"");if(gen!==outputGeneration)return routeSpeaker(audio);return true;}
  catch{
    if(gen!==outputGeneration)return routeSpeaker(audio);
    try{await audio.setSinkId("");}catch{}
    voiceStatus("تعذّر استخدام السماعة المحددة؛ نستخدم مخرج ويندوز الافتراضي.");
    return false;
  }
}
async function testOutput(){
  stopVoiceTest();
  const audio=new Audio("falcon-user-v2.mp3");audio.volume=.22;
  speakerTest={audio,timer:null};
  try{const ok=await routeSpeaker(audio);if(speakerTest?.audio!==audio)return;speakerTest.timer=setTimeout(()=>{if(speakerTest?.audio===audio){audio.pause();audio.src="";speakerTest=null;}},2200);await audio.play();if(speakerTest?.audio!==audio){audio.pause();return;}if(ok)voiceStatus("يُشغّل صوت اختبار على المخرج المختار.");}
  catch{if(speakerTest?.audio===audio){clearTimeout(speakerTest.timer);speakerTest=null;voiceStatus("تعذر تشغيل صوت الاختبار.");}}
}
function syncVoiceFields(){
  $("echoCancel").checked=voicePrefs.echo;$("noiseSuppress").checked=voicePrefs.noise;$("autoGain").checked=voicePrefs.agc;
  $("autoThreshold").checked=voicePrefs.autoThreshold;$("micLoopback").checked=voicePrefs.loopback;$("pttKey").value=voicePrefs.pttKey;
  $("inputGain").value=String(voicePrefs.inputGain);$("inputGainValue").textContent=voicePrefs.inputGain+"%";
  $("outputGain").value=String(voicePrefs.outputGain);$("outputGainValue").textContent=voicePrefs.outputGain+"%";
  $("micSensitivity").disabled=voicePrefs.autoThreshold||voicePrefs.mode!=="vad";
  $("talkMode").value=voicePrefs.mode;$("micSensitivity").value=String(voicePrefs.sensitivity);$("sensitivityValue").textContent=voicePrefs.sensitivity+"%";
}
$("refreshDevices").onclick=async()=>{const b=$("refreshDevices");b.disabled=true;try{await refreshAudioDevices(true);}finally{b.disabled=false;}};
$("micDevice").onchange=()=>{voicePrefs.input=$("micDevice").value;saveVoicePrefs();voiceStatus("تم اختيار المايك. طبّقه في المكالمة الحالية أو استخدمه في التالية.");};
$("speakerDevice").onchange=()=>{voicePrefs.output=$("speakerDevice").value;saveVoicePrefs();outputGeneration++;if(call)for(const p of Object.values(call.peers))routeSpeaker(p.audio).catch(reportAsync);if(voiceTest?.audio)routeSpeaker(voiceTest.audio).catch(reportAsync);};
for(const [id,key] of [["echoCancel","echo"],["noiseSuppress","noise"],["autoGain","agc"]])$(id).onchange=()=>{voicePrefs[key]=$(id).checked;saveVoicePrefs();};
$("talkMode").onchange=()=>{voicePrefs.mode=$("talkMode").value;saveVoicePrefs();syncVoiceFields();setPTT(false);call?.capture?.update();voiceTest?.capture?.update();};
$("micSensitivity").oninput=()=>{voicePrefs.sensitivity=Number($("micSensitivity").value);$("sensitivityValue").textContent=voicePrefs.sensitivity+"%";saveVoicePrefs();for(const c of [call?.capture,voiceTest?.capture])if(c){c.hold=0;c.sample?.();}};
$("autoThreshold").onchange=()=>{voicePrefs.autoThreshold=$("autoThreshold").checked;saveVoicePrefs();syncVoiceFields();for(const c of [call?.capture,voiceTest?.capture])if(c){c.hold=0;c.sample?.();}};
$("micLoopback").onchange=()=>{voicePrefs.loopback=$("micLoopback").checked;saveVoicePrefs();if(voiceTest)stopVoiceTest();};
$("pttKey").onchange=()=>{setPTT(false);voicePrefs.pttKey=$("pttKey").value;saveVoicePrefs();updatePTT();};
$("inputGain").oninput=()=>{voicePrefs.inputGain=Number($("inputGain").value);$("inputGainValue").textContent=voicePrefs.inputGain+"%";saveVoicePrefs();call?.capture?.update();voiceTest?.capture?.update();};
$("outputGain").oninput=()=>{voicePrefs.outputGain=Number($("outputGain").value);$("outputGainValue").textContent=voicePrefs.outputGain+"%";saveVoicePrefs();if(call)for(const p of Object.values(call.peers))applyPeerVolume(p);if(voiceTest?.audio)voiceTest.audio.volume=Math.min(.45,voicePrefs.outputGain/100);};
$("testMic").onclick=()=>testMicrophone().catch(reportAsync);
$("testSpeaker").onclick=()=>testOutput().catch(reportAsync);
$("windowsSound").onclick=()=>{if(window.clanDesktop?.openSoundSettings)window.clanDesktop.openSoundSettings();else voiceStatus("افتح إعدادات النظام > الصوت.");};
$("applyMic").onclick=()=>switchMicrophone().catch(e=>voiceStatus("تعذر تغيير المايك: "+e.message));
$("pttHold").addEventListener("pointerdown",e=>{e.preventDefault();$("pttHold").setPointerCapture?.(e.pointerId);setPTT(true);});
for(const event of ["pointerup","pointercancel","lostpointercapture"])$("pttHold").addEventListener(event,()=>setPTT(false));
window.addEventListener("keydown",e=>{if(e.code===voicePrefs.pttKey&&(call||voiceTest)&&voicePrefs.mode==="ptt"&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();setPTT(true);}});
window.addEventListener("keyup",e=>{if(e.code===voicePrefs.pttKey)setPTT(false);});
window.addEventListener("blur",()=>setPTT(false));
document.addEventListener("visibilitychange",()=>{if(document.hidden)setPTT(false);});
navigator.mediaDevices?.addEventListener?.("devicechange",ClanRuntime.debounce(async()=>{await refreshAudioDevices(false);if(call)for(const p of Object.values(call.peers))routeSpeaker(p.audio).catch(reportAsync);},350,1200));
window.addEventListener("pagehide",()=>{stopVoiceTest();setPTT(false);});
syncVoiceFields();

$("pickSpeaker").hidden=typeof navigator.mediaDevices?.selectAudioOutput!=="function";
$("pickSpeaker").onclick=async()=>{
  try{
    const d=await navigator.mediaDevices.selectAudioOutput();
    if(!d?.deviceId)return;voicePrefs.output=d.deviceId;saveVoicePrefs();outputGeneration++;
    await refreshAudioDevices(false);if(call)for(const p of Object.values(call.peers))routeSpeaker(p.audio).catch(reportAsync);
  }catch{voiceStatus("لم يتم تغيير مخرج الصوت.");}
};
