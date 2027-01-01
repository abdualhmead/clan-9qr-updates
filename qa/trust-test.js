async()=>{
 const html=document.documentElement,books={},files={},requests=[],verify=(v,what)=>{if(!v)throw Error(what)};
 const check=r=>r, wait=ms=>new Promise(r=>setTimeout(r,ms));
 const pins=new Map();let accepted=true,asked=0;
 const one=async(user,forget=false)=>{
    const names={},ask=async()=>{asked++;return accepted},localStorage={getItem:k=>pins.get(k),setItem:(k,v)=>pins.set(k,v)};
    const me={user_id:user},closingSession=false,say=()=>{},page="chat",peer=null,conversations=new Map(),loadChat=async()=>{},$=()=>({}),reportAsync=()=>{},location={reload(){}};
    const db={rpc:async(name,{op,arg})=>{
       requests.push(structuredClone(arg));let b=books[user],d=arg.device;
       if(op==='read')return {data:structuredClone(b)};
       if(op==='peer')return {data:{publicKey:books[arg.peer]?.publicKey}};
       if(op==='request'){b.pending.push(d);return {data:true}}
       if(op==='approve'||op==='recover'){b.devices.push(d);b.pending=[];b.generation++;return {data:true}}
       if(op==='init'||op==='rotate'){books[user]={generation:(b?.generation||0)+1,devices:arg.devices,pending:[],backup:arg.backup,publicKey:arg.publicKey};return {data:true}}
       throw Error(op)
    },storage:{from:()=>({upload:async(k,v)=>{files[k]=v;return {}},download:async k=>({data:new Blob([files[k]])})})}};
    const document=window.document;
    const impl=/*IMPL*/;
    await impl.start(user);return impl;
 };
 const master=await one('alice'),friend=await one('bob');
 const code=crypto.getRandomValues(new Uint8Array(32)),code2=crypto.getRandomValues(new Uint8Array(32));
 await master.rotate(null,code);await friend.rotate(null,code2);
 const original='رسالة اختبار سرية للغاية',secretFile='private-file-123';
 const file=new File([secretFile],'pic.png',{type:'image/png'});
 const msg={user_id:'alice',recipient:'bob',urgent:false,...await master.seal(original,'bob',false,file)};
 verify(!JSON.stringify(msg).includes(original)&&!JSON.stringify(requests).includes(original),'plaintext');
 verify(!new TextDecoder().decode(files[msg.sealed_dm.file]).includes(secretFile),'file');
 const r=await friend.open(msg);verify(r.body===original,'recipient');
 verify(atob((await friend.image(r)).split(',')[1])===secretFile,'attachment');
 const mine=await master.open(msg);
 const edit=await master.seal('new','bob',false,null,mine);
 verify((await friend.open({...msg,...edit})).body==='new','edit');
 verify((await friend.open({...msg,urgent:true})).locked,'aad');
 verify((await friend.open({...msg,sealed_dm:{...msg.sealed_dm,ct:'AQ=='}})).locked,'corruption');
 verify((await friend.open({body:'legacy'})).body==='legacy','old');
 const remote=await one('alice',true);
 verify((await remote.open(msg)).locked,'new device');
 const d=remote.publicDevice();await remote.request('request',{device:d});await master.refresh();
 await master.pair(d,'AAAA').then(()=>{throw Error('bad match')},()=>{});
 await master.pair(d,await remote.match(d));await remote.refresh();
 verify((await remote.open(msg)).body===original,'approval');
 const restored=await one('alice',true);
 await restored.recover(code2).then(()=>{throw Error('wrong backup')},()=>{});
 await restored.recover(code);
 verify((await restored.open(msg)).body===original,'recovery');
 await master.refresh();
 await friend.seal('before','alice',false);
 const next=crypto.getRandomValues(new Uint8Array(32));await master.rotate(d.id,next);
 accepted=false;
 await friend.seal('blocked','alice',false).then(()=>{throw Error('changed peer accepted')},()=>{});
 verify(asked===1,'changed peer was not flagged');
 accepted=true;
 const follow={user_id:'bob',recipient:'alice',urgent:false,...await friend.seal('after','alice',false)};
 verify((await remote.open(follow)).locked,'revoked still reads');
 verify((await master.open(follow)).body==='after','new epoch');
 verify((await master.open(msg)).body===original,'retained');
 const final=await one('alice',true);
 await final.recover(code).then(()=>{throw Error('old backup')},()=>{});
 await final.recover(next);
 verify((await final.open(follow)).body==='after','latest recovered');
 const reload=await one('alice');
 verify((await reload.open(msg)).body===original,'same origin');
}
