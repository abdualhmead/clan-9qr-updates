// Deterministic substitute for the asset and persistence layers. The UI,
// camera, private channel wrapper and draw/sync code are from the app.
(()=>{
 const uid=me.user_id;
 const table=new Map(), bus=new BroadcastChannel('synthetic-frame');
 const wait=t=>new Promise(r=>setTimeout(r,t));
 const now=()=>performance.timeOrigin+performance.now();
 bus.onmessage=({data:r})=>table.set(r.id,r);
 db.realtime.isConnected=()=>true;
 let rev=0;
 let reads=0;const frame=async(key,{seen})=>{reads++;
   if(key!=='clan_ink_frame')throw Error('rpc');
   await wait(35);
   const updates=[...table.values()].filter(r=>seen[r.id]!==r.rev);
   await wait(35);
   return {data:{updates,removed:[]}};
 };
 db.rpc=(key,args)=>key!=='clan_extend_line'?frame(key,args):{async single(){
   const r=table.get(args.stroke);
   if(!r||r.created_by!==uid||r.points.length!==args.expected)throw Error('conflict');
   return db.from().update({points:r.points.concat(args.delta)}).eq('id',r.id).single()
 }};
 db.from=()=>{
   let id,content;
   return {
     insert(row){content=structuredClone(row);id=row.id;return this},
     update(row){content=structuredClone(row);return this},
     eq(k,v){if(k==='id')id=v;return this},
     select(){return this},
     async single(){
       await wait(35);
       const row={created_by:uid,created_at:new Date().toISOString(),...table.get(id),...content,rev:String(++rev)};
       table.set(id,row);bus.postMessage(row);
       await wait(35);return {data:row};
     }
   }
 };
 const host=document.createElement('div');
 document.body.prepend(host);host.style='position:fixed;inset:0;z-index:5000';
 const px='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
 const dispose=ClanAtlas(host,{uid,db,inkTopic:acquireTopic,key:'looty',active:()=>true,close(){},
   canDraw:()=>true,isLeader:()=>uid==='u0',name:x=>x,viewers:()=>window.size,
   roster:()=>Object.keys(names).map(id=>({id,draw:true}))},
   {regions:[],cells:[],tiles:new Proxy({},{get:()=>px}),sites:['Bank','Museum','Hotel','Robbery','Cargo_Jewelry','other'].map((icon,i)=>({id:String(i),icon,group:'main',tools:[],x:.45+i*.025,y:.5,name:icon,en:icon})),icons:{other:px},logo:px});
 const root=host.shadowRoot,live=root.getElementById('liveInk');
 if(root.querySelectorAll('.site').length!==6||!root.querySelector('.site svg')||!root.querySelector('.site img')||root.querySelector('.ink'))throw Error('buildings or default');
 live.click();live.click();
 if(root.querySelector('.ink')||!root.getElementById('drawing').hidden)throw Error('disabled');
 live.click();
 window.pause=async()=>{live.click();const n=reads;await wait(450);return reads===n&&!root.querySelector('.ink')&&root.querySelectorAll('.site').length===6};
 let layer=root.querySelector('.ink');
 window.resumeBoard=()=>{live.click();layer=root.querySelector('.ink')};
 const first={};
 const observer=new MutationObserver(()=>{
  for(const e of layer.querySelectorAll('[data-plan]'))if(!first[e.dataset.plan])first[e.dataset.plan]=now();
 });
 observer.observe(layer,{childList:true});
 window.addEventListener('pointerdown',()=>window.t0=now(),true);
 root.querySelector('[data-mode=pen]').click();
 const view=root.querySelector('.city');
 const box=view.getBoundingClientRect();
 window.pick=[box.x+box.width*.3,box.y+box.height*.41];
 window.stroke=async()=>{
    for(let i=1;i<=45;i++){
      view.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:pick[0]+i*5,clientY:pick[1]+i,buttons:1,bubbles:true}));
      await wait(30);
    }
 };
 window.readInk=()=>({uid,start:window.t0,first,strokes:[...table.values()].map(r=>[r.created_by,r.id,r.points.join(' '),root.querySelector('[data-plan="'+r.id+'"]')?.getAttribute('points')])});
 window.dropBoard=()=>{observer.disconnect();dispose();bus.close()};
})();
