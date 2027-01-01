(()=>{
"use strict";
const template="<div class=\"atlas\" dir=\"rtl\">\n<header>\n <img id=\"crest\" alt=\"CLAN 9QR\"><div class=\"brand\"><b dir=\"ltr\">CLAN <em>9QR</em></b><small>خريطة الكلان</small></div>\n <div class=\"spacer\"></div><span id=\"sync\" role=\"status\"></span>\n <button id=\"back\" hidden>رجوع ←</button>\n</header>\n<main>\n<aside>\n<div class=\"search\">\n <select id=\"mapChoice\" aria-label=\"اختيار الخريطة\"><option value=\"settlements\">خريطة المستوطنات</option><option value=\"looty\">خريطة لوتي</option></select>\n <div id=\"heists\" hidden>\n  <div class=\"row\"><h2>مباني السرقات</h2><b id=\"total\"></b></div>\n  <select id=\"category\" aria-label=\"نوع المبنى\"><option value=\"\">كل المباني</option><option value=\"main\">المواقع الرئيسية</option><option value=\"shops\">المتاجر والخدمات</option><option value=\"homes\">المنازل والقصور</option></select>\n  <input id=\"siteQuery\" type=\"search\" placeholder=\"ابحث باسم المبنى\" aria-label=\"بحث عن مبنى\">\n  <label><input type=\"checkbox\" id=\"showSites\" checked> إظهار المباني على الخريطة</label>\n <div class=\"planPanel\"><button type=\"button\" id=\"liveInk\" aria-pressed=\"false\">مباشر</button>\n <div class=\"row\"><b>تخطيط الكلان <span id=\"planCount\">0</span></b><small id=\"planState\" role=\"status\">اضغط مباشر للمشاهدة والتخطيط</small></div>\n <div id=\"drawing\" hidden>\n  <div class=\"modes\">\n   <button data-mode=\"move\" aria-pressed=\"true\">تحريك</button><button data-mode=\"pen\" aria-pressed=\"false\">قلم</button><button data-mode=\"text\" aria-pressed=\"false\">نص</button><button data-mode=\"erase\" aria-pressed=\"false\">ممحاة</button>\n  </div>\n  <div class=\"inkPrefs\"><label>اللون <input id=\"inkColor\" type=\"color\" value=\"#ffcc55\"></label><label>الحجم <input id=\"inkSize\" type=\"range\" min=\"1\" max=\"12\" value=\"4\"></label></div>\n  <input id=\"words\" type=\"text\" maxlength=\"120\" placeholder=\"اكتب ثم اضغط على الخريطة\" aria-label=\"نص التخطيط\" dir=\"auto\" hidden>\n  <div class=\"row\"><button id=\"undoPlan\">تراجع</button><button id=\"eraseAll\">مسح تخطيطي</button></div>\n  <button id=\"clearBoard\" hidden>مسح تخطيط الجميع</button>\n </div></div>\n  <div id=\"info\" hidden></div>\n </div>\n <div class=\"selectors\">\n <label>المنطقة<select id=\"region\" dir=\"auto\"><option value=\"\">كل المناطق</option></select></label>\n <label>المستوطنة<select id=\"plot\" disabled><option value=\"\">الرقم</option></select></label>\n </div>\n <button id=\"mark\" class=\"gold\"><strong>＋</strong> إضافة دبوس</button>\n <div class=\"toggles\"><label><input type=\"checkbox\" id=\"bounds\" checked> المناطق</label><label><input type=\"checkbox\" id=\"numbers\" checked> الأرقام</label></div>\n</div>\n<div id=\"results\" hidden></div>\n<div id=\"pins\">\n <div class=\"row\"><h2>الدبابيس <b id=\"count\">0</b></h2><button id=\"goHome\" hidden>⌂ بيتي</button></div>\n <input type=\"search\" id=\"find\" placeholder=\"ابحث بالاسم أو العضو أو السبب\" aria-label=\"بحث في الدبابيس\" autocomplete=\"off\">\n <div id=\"list\"></div>\n</div>\n<div class=\"foot\"><span id=\"scope\"></span><small dir=\"ltr\">ROB RUN · KEFIR  /  CLAN KIT</small></div>\n</aside>\n<div class=\"view\" dir=\"ltr\" tabindex=\"0\" aria-label=\"خريطة المستوطنات التفاعلية\">\n <div class=\"plane\">\n  <div id=\"tiles\"></div>\n  <svg id=\"layer\" viewBox=\"0 0 2048 2048\" width=\"2048\" height=\"2048\">\n   <g id=\"zones\"></g><g id=\"plots\"></g><path id=\"chosen\"></path>\n  </svg>\n </div>\n <div id=\"names\"></div>\n <div class=\"tools\">\n  <button data-factor=\"1.5\" aria-label=\"تكبير\">+</button><output></output><button data-factor=\"0.6666666666666666\" aria-label=\"تصغير\">−</button>\n  <button id=\"center\" aria-label=\"عرض المناطق\" title=\"عرض المناطق\">⌖</button><button data-factor=\"0\" aria-label=\"كامل الخريطة\" title=\"كامل الخريطة\">⛶</button>\n </div>\n <div class=\"north\">N<span>▲</span></div>\n <div id=\"hint\" dir=\"rtl\" role=\"status\">اسحب للتحريك واضغط على الخريطة لإضافة دبوس</div>\n</div>\n</main>\n<dialog>\n <form id=\"editor\">\n  <div class=\"row\"><h2 id=\"heading\">دبوس جديد</h2><button type=\"button\" id=\"cancel\" aria-label=\"إغلاق\">×</button></div>\n  <p id=\"place\"></p>\n  <div class=\"types\">\n   <label><input type=\"radio\" name=\"kind\" value=\"home\" checked>بيتي</label>\n   <label><input type=\"radio\" name=\"kind\" value=\"rally\">تجمع</label>\n   <label><input type=\"radio\" name=\"kind\" value=\"note\">مخصص</label>\n  </div>\n  <label id=\"titlebox\" hidden>اسم الدبوس<input id=\"name\" maxlength=\"60\" dir=\"auto\" placeholder=\"مثلاً مدخل المدينة\"></label>\n  <label>سبب التحديد<textarea id=\"details\" rows=\"3\" maxlength=\"500\" dir=\"auto\" placeholder=\"اكتب التفاصيل هنا\"></textarea></label>\n  <p hidden id=\"moveNotice\"></p><div id=\"notice\" role=\"alert\"></div><div class=\"row\"><button class=\"gold\" type=\"submit\" id=\"save\">تثبيت الدبوس</button><button type=\"button\" id=\"delete\" hidden>حذف</button></div>\n </form>\n</dialog>\n</div>\n";
const css=":host{display:block;--gold:#efc171;--edge:#2a3739;color-scheme:dark;font:15px/1.5 'Segoe UI',Tahoma,Arial,sans-serif;color:#f2f4ee}\n*{box-sizing:border-box} [hidden]{display:none!important}\n.atlas{height:100vh;height:100dvh;background:#0b1214;display:flex;flex-direction:column;overflow:hidden}\nheader,.row,.tools,.toggles,.types{display:flex;align-items:center;gap:10px}\nheader{min-height:72px;padding:10px 24px;border-bottom:1px solid var(--edge);background:linear-gradient(115deg,#0c1518,#141b1c)}\n#crest{width:52px;height:52px;object-fit:cover;border-radius:50%}.brand{display:grid}.brand b{letter-spacing:2px;font:800 19px Arial;letter-spacing:1.8px}.brand em{color:var(--gold);font-style:normal}.brand small{color:#bcc9c9}\n.spacer{flex:1}#sync{font-size:13px;color:#d3ddda}#sync:before{content:\"\";display:inline-block;border-radius:50%;width:7px;height:7px;background:var(--gold);margin-left:7px}#sync.ok:before{background:#68dbb3}#sync.fail:before{background:#f9937c}\nmain{flex:1;display:grid;grid-template-columns:310px 1fr;min-height:0}\naside{display:flex;flex-direction:column;overflow:auto;background:#10181b;border-left:1px solid var(--edge)}\n.search,#pins,.foot{padding:20px;border-bottom:1px solid var(--edge)}#pins{flex:1;min-height:155px;overflow:auto}\nh1,h2,p{margin:0}h1{font-size:21px;margin-bottom:18px}h2{font-size:17px}#count{color:var(--gold);padding:2px 9px;font:600 13px Arial;border-radius:10px;background:#332d20;margin-right:6px}\n.selectors{display:grid;grid-template-columns:1.65fr 1fr;gap:10px}label{display:block;color:#bdcccc;font-size:14px;min-width:0}\nbutton,input,select,textarea{color:inherit;background:#1a2529;border:1px solid #334347;border-radius:9px;font:inherit;padding:9px 11px}\nbutton,select,label:has(input[type=radio]){cursor:pointer}button:hover,select:hover{border-color:#cca762;background:#243234}button:active{transform:translateY(1px)}\nbutton:disabled,select:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus,select:focus,textarea:focus{outline:2px solid #efc171;outline-offset:2px}\nselect,input:not([type]),textarea{display:block;width:100%;margin-top:6px;color:#fff}textarea{resize:vertical}\n.gold{background:var(--gold);color:#20190e;border:0;font-weight:700;min-height:44px}.gold:hover{background:#ffda92}\n#mark{width:100%;margin:15px 0}#mark strong{font:20px Arial;vertical-align:middle}\n.toggles{justify-content:space-around;gap:8px}.toggles label{cursor:pointer;white-space:nowrap}.toggles input{accent-color:var(--gold);vertical-align:middle;width:16px;height:16px}\n#list{display:grid;gap:8px;margin-top:15px;overflow-wrap:anywhere}#list p,.foot{color:#9eafb3;font-size:13px;line-height:1.8}.foot small{display:block;margin-top:9px;color:#7f9397;font:10px Arial;letter-spacing:1.3px;text-align:right}\n#list button{text-align:right;display:grid;gap:4px;min-width:0;border-right:3px solid var(--tone);width:100%}#list small,#list span{color:#b7c8ca;font-size:13px;white-space:pre-wrap}#list small{color:#8fa5a9}\n.view{position:relative;isolation:isolate;overflow:hidden;background:#070f11;cursor:crosshair;touch-action:none;user-select:none;min-width:0;min-height:0}\n.plane,#tiles,#layer,#names{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}#tiles,#layer,#names{width:100%;height:100%}\n#tiles{background:#162425 center/100% 100% no-repeat}#tiles img{position:absolute;display:block;pointer-events:none}#names span{position:absolute;left:0;top:0;white-space:nowrap;background:#0c1719e6;color:#ffebc2;border:1px solid #eac3808a;padding:3px 9px;font:600 12px/1.4 Arial;letter-spacing:.25px;border-radius:6px;box-shadow:0 2px 6px #0004}\n#layer path{vector-effect:non-scaling-stroke}#zones{fill:none;stroke:#ffe5a8;stroke-width:1.6;filter:drop-shadow(0 0 .45px #26190b)}#plots path{stroke:#ffefc1a8;stroke-width:inherit;fill:#14212724}\n#plots text{fill:white;text-anchor:middle;dominant-baseline:central;font:bold 6px Arial;paint-order:stroke;stroke:#151510;stroke-width:1.1px}#chosen{fill:#ffb32b66;stroke:#ffefb9;stroke-width:3}\n.tools,.north,#hint{position:absolute;z-index:4;background:#0b1316ea;box-shadow:0 3px 18px #0003;border:1px solid #ffffff2e;border-radius:12px}\n.tools{top:18px;left:18px;padding:5px;gap:2px;flex-direction:column}\n.tools button{border:0;background:transparent;font:23px Arial;padding:4px;width:36px;height:36px}\n.tools button:hover{background:#344141}output{font:12px monospace;color:var(--gold)}#center{border-top:1px solid #ffffff30;border-radius:0;margin-top:2px}\n.north{top:18px;right:18px;display:grid;justify-items:center;font:700 12px Arial;color:var(--gold);padding:8px 10px;pointer-events:none}.north span{font-size:18px}\n#hint{bottom:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:92%;padding:9px 17px;text-align:center;pointer-events:none;font-size:14px}\n.home{--tone:#ffd281}.rally{--tone:#76e2d3}.note{--tone:#c3b0ff}.draft{--tone:white}\n.pin{position:absolute;top:0;left:0;width:36px;height:44px;padding:0;background:transparent!important;border:0;z-index:3;filter:drop-shadow(0 2px 3px #0009)}\n.pin span{position:absolute;top:0;left:0;display:grid;place-items:center;font:bold 20px Arial;width:36px;height:36px;border:2px solid #121b20;border-radius:100%;background:var(--tone);color:#101718}\n.pin:before{content:\"\";position:absolute;bottom:0;left:10px;border:8px solid transparent;border-top:15px solid var(--tone);border-bottom:0}\n.pin:hover{z-index:5;filter:brightness(1.15)}.pin:hover span{border-color:#fff}\ndialog{background:#101a1e;color:#faf9f2;border:1px solid #485357;box-shadow:0 15px 60px #0007;border-radius:18px;padding:20px;width:min(410px,94vw);max-height:93dvh}\ndialog::backdrop{background:#050e12a1}form{display:grid;gap:14px}#place{font-size:13px;color:#d2b479;direction:ltr;text-align:right}\n.row{justify-content:space-between}#cancel{font-size:22px;line-height:1}#save{flex:1}#delete,#notice{color:#ffab98}#notice:empty{display:none}\n.types label{flex:1;text-align:center;padding:9px 4px;background:#1b262a;border-radius:9px;border:1px solid #304043}.types label:has(:checked){color:var(--gold);border-color:var(--gold);background:#342e20}.types input{position:absolute;opacity:0}.types label:focus-within{outline:1px solid white}\n@media(max-width:760px){\n header{padding:6px 12px;min-height:54px;gap:6px}#crest{width:39px;height:39px}.brand b{font-size:14px}.brand small,#sync,#back{font-size:11px}#back{padding:5px}\n main{display:flex;flex-direction:column}.view{order:-1;flex:1;min-height:43%}aside{max-height:46%;display:block}.search,#pins,.foot{padding:12px 16px}#pins{min-height:90px}\n h1{display:none}#mark{margin:10px 0;min-height:36px;padding:6px}#hint{font-size:12px;bottom:8px;padding:6px 10px}\n .tools{top:8px;left:8px;padding:2px}.tools button{width:32px;height:32px}.north{top:8px;right:8px}\n .selectors{grid-template-columns:1.4fr 1fr}select{padding:7px;margin-top:3px}.toggles label{font-size:13px}#names span{font-size:10px;padding:2px 5px}\n}\n#goHome{padding:7px 10px;border:1px solid #866d40;color:var(--gold);white-space:nowrap;font-size:14px}\n#find{margin:10px 0 0;width:100%;color:#fff}\n#list button{content-visibility:auto;contain-intrinsic-size:auto 85px}\n#list b{overflow-wrap:anywhere}\n#moveNotice{color:var(--gold);font-size:14px}\n#pins{min-height:225px}\n@media(max-width:760px){#pins{min-height:120px;padding-top:9px}#goHome{font-size:12px}.foot{padding-bottom:24px}}\n:host{--edge:#2a343e;--gold:#eec16e}aside,header{background:#0f171e}\nmain{grid-template-columns:clamp(266px,22vw,318px) 1fr}\n#mapChoice{margin:0 0 14px;padding:6px 0;background:transparent;border:0;font-size:20px;font-weight:700;color:white}\n#mapChoice option{background:#18212a;font-size:16px}\n#heists{display:grid;gap:10px}#total,#info b{color:var(--gold)}\n#heists input{accent-color:var(--gold)}#heists input[type=search]{width:100%}\n#info{display:grid;gap:4px;padding:10px;border-radius:9px;background:#2d2a20}\n#info small{font-size:13px;line-height:1.7}\n#results{overflow:auto;flex:1;min-height:130px;position:relative;padding:12px}\n#results button{width:100%;display:flex;gap:10px;align-items:center;text-align:right;background:#15202a;margin-bottom:6px;border-color:#25313a;font-weight:600}\n#results button:is(:hover,[aria-pressed=true]){border-color:var(--gold);background:#2e2a21}\n#results small{display:block;color:#a6b8c5;font:12px/1.5 Arial;margin-top:3px}\n#results img{width:34px;height:34px;object-fit:contain}\n.city{cursor:grab}.city:active{cursor:grabbing}\n.site{position:absolute;top:0;left:0;border:1px solid #efd597;background:#101820f5;width:35px;height:35px;border-radius:50%;padding:3px;box-shadow:0 2px 8px #000b;z-index:1}\n.site img{width:100%;height:100%;object-fit:contain;pointer-events:none}\n.site.main{background:#48361e;border-width:2px;z-index:2}\n.site.compact{width:23px;height:23px;padding:1px}\n.site:is(:hover,:focus-visible,[aria-pressed=true]){z-index:3;background:#62451c;box-shadow:0 0 0 3px #ffcc65,0 0 0 7px #221e17aa}\n.site:is(:hover,:focus-visible):after{content:attr(aria-label);position:absolute;bottom:120%;left:50%;transform:translateX(-50%);background:#10161e;color:white;padding:5px 10px;border-radius:7px;white-space:nowrap}\n@media(max-width:760px){#mapChoice{font-size:17px;margin:0 0 6px}#heists{gap:6px}#results{min-height:unset;overflow:visible}#results img{height:26px}.search:has(#heists:not([hidden])){position:sticky;top:0;background:#10181b;z-index:2;padding:8px 14px}}\n.site svg,#results svg{flex:none;width:100%;height:100%;fill:none;stroke:var(--gold);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}\n#results svg{width:34px;height:28px}\n#mapChoice:focus:not(:focus-visible){outline:none}\n@media(max-width:760px){.search:has(#heists:not([hidden])){position:static}.foot small{padding-bottom:4px}}\n.ink{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none;overflow:hidden;fill:none;stroke-linecap:round;stroke-linejoin:round}\n.ink text{font-family:\"Segoe UI\",Tahoma,sans-serif;font-weight:bold;stroke:#0b111acc;stroke-width:3;paint-order:stroke;unicode-bidi:plaintext;white-space:pre}\n.view:is([data-mode=pen],[data-mode=text]){cursor:crosshair}\n.view:not([data-mode=move])[data-mode] .site{pointer-events:none}\n.view[data-mode=erase] .ink .erasable{pointer-events:visiblePainted;cursor:pointer}\n.view[data-mode=erase] .ink .erasable:hover{opacity:.55}\n.planPanel{border-top:1px solid var(--edge);padding-top:9px;font-size:14px}\n#planCount,#planState{color:var(--gold);font-size:12px}#planState.bad{color:#ff9b98}\n#drawing{display:grid;gap:7px;margin-top:7px}\n.modes,.inkPrefs{display:flex;align-items:center;gap:5px}\n#drawing button{padding:6px 3px;flex:1;font-size:13px}\n#clearBoard{background:#341f23;border-color:#704349}\n#drawing button[aria-pressed=true]{background:var(--gold);color:#21190d;font-weight:bold}\n#eraseAll,#clearBoard{color:#ffaeaa}\n.inkPrefs label{display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px}\n.inkPrefs label:last-child{flex:1}\n#inkColor{width:40px;height:29px;padding:1px;cursor:pointer}\n#inkSize{min-width:0;width:100%;accent-color:var(--gold)}\n#words{width:100%;padding:6px;font-size:14px}\n@media(min-width:761px){aside:has(#heists:not([hidden])) .foot{padding:8px 14px;font-size:11px}aside:has(#heists:not([hidden])) .foot small{display:none}aside:has(#heists:not([hidden])) .search{padding:13px 15px}#heists{gap:7px}}\n\n/* Move pen updates onto a separate surface, without repainting map imagery. */\n.city .ink{contain:paint;transform:translateZ(0)}\n";
'use strict';
const KINDS=Object.freeze({home:'بيتي',note:'مخصص',rally:'تجمع'});
function marker({kind,title='',details='',x,y}){
  if(!Object.hasOwn(KINDS,kind))throw Error('نوع الدبوس غير متاح');
  title=kind==='note'?title.trim():KINDS[kind];details=details.trim();
  if(!title||[...title].length>60||[...details].length>500||(kind==='note'&&!details))
    throw Error('أدخل اسم الدبوس والسبب');
  if(![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('اختر نقطة داخل الخريطة');
  return {kind,title,details,x,y};
}
// The center and all pins are in the source image's coordinate system.
// The same transform drives the base layer and the pin tips, independent of screen DPI.
class Camera {
  constructor(w=1,h=1){this.w=w;this.h=h;this.cx=.5;this.cy=.5;this.z=1;}
  get fit(){return Math.min(this.width/this.w,this.height/this.h)*this.z;}
  get sx(){return this.fit*this.w;}
  get sy(){return this.fit*this.h;}
  resize(width,height){if(width>0&&height>0){this.width=width;this.height=height;this.limit()}}
  limit(){
    const clamp=(v,r)=>r >= .5 ? .5 : Math.min(1-r,Math.max(r,v));
    this.cx=clamp(this.cx,this.width/2/this.sx);this.cy=clamp(this.cy,this.height/2/this.sy);
  }
  world(x,y){return {x:this.cx+(x-this.width/2)/this.sx,y:this.cy+(y-this.height/2)/this.sy}}
  screen(p){return [(p.x-this.cx)*this.sx+this.width/2,(p.y-this.cy)*this.sy+this.height/2]}
  pan(dx,dy){this.cx-=dx/this.sx;this.cy-=dy/this.sy;this.limit()}
  zoom(mult,x=this.width/2,y=this.height/2){
    const p=this.world(x,y);this.z=Math.min(32,Math.max(1,this.z*mult));
    const [u,v]=this.screen(p);this.pan(x-u,y-v)
  }
  focus({x,y}){this.cx=x;this.cy=y;this.z=Math.max(3,this.z);this.limit()}
}
function board(el,onPick,onSelect,ratio=1,onPaint=()=>{}){
  const camera=new Camera(ratio,1),surface=el.querySelector('.plane');
  let pins=[],queue=0;
  function paint(){
    queue=0;
    const [left,top]=camera.screen({x:0,y:0});
    surface.style.transform='translate3d('+left+'px,'+top+'px,0) scale('+camera.sx/2048+','+camera.sy/2048+')';
    for(const {button,item} of pins){
      const [x,y]=camera.screen(item);
      button.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-100%)';
    }
    onPaint(camera);
    el.querySelector('output').value=camera.z.toFixed(1)+'×';
  }
  function schedule(){if(!queue)queue=requestAnimationFrame(paint)}
  function resize(){
    if(!el.clientWidth||!el.clientHeight)return;
    camera.resize(el.clientWidth,el.clientHeight);
    surface.style.width='2048px';surface.style.height='2048px';
    schedule();
  }
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(el);resize();
  const touches=new Map();let drag=null;
  const xy=e=>{const rect=el.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top]};
  const distance=([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const midpoint=([a,b])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  el.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button,output,.tools')||touches.size>=2)return;
    el.setPointerCapture(e.pointerId);touches.set(e.pointerId,xy(e));
    drag=touches.size===1?xy(e):null;
  };
  el.onpointermove=e=>{
    if(!touches.has(e.pointerId))return;
    const next=xy(e),prev=touches.get(e.pointerId),before=[...touches.values()];
    if(drag&&distance([drag,next])<4)return;
    drag=null;touches.set(e.pointerId,next);
    if(touches.size===2){
      const after=[...touches.values()],a=midpoint(before),b=midpoint(after);
      if(distance(before)>1)camera.zoom(distance(after)/distance(before),...a);
      camera.pan(b[0]-a[0],b[1]-a[1]);
    }else camera.pan(next[0]-prev[0],next[1]-prev[1]);
    schedule();
  };
  el.onpointerup=e=>{
    if(!touches.delete(e.pointerId))return;
    if(drag&&distance([drag,xy(e)])<4){
      const p=camera.world(...xy(e));if(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)onPick(p);
    }
    drag=null;
  };
  el.onpointercancel=el.onlostpointercapture=e=>{if(touches.delete(e.pointerId))drag=null};
  el.onwheel=e=>{e.preventDefault();camera.zoom(Math.exp(-Math.sign(e.deltaY)*.28),...xy(e));schedule()};
  for(const btn of el.querySelectorAll('[data-factor]'))btn.onclick=()=>{
    if(btn.dataset.factor==='0'){camera.z=1;camera.cx=camera.cy=.5}
    else camera.zoom(Number(btn.dataset.factor));schedule()
  };
  return {camera,refresh:schedule,destroy(){resizeObserver.disconnect();cancelAnimationFrame(queue);touches.clear()},focus(p,z){if(z)camera.z=Math.min(32,Math.max(3,z));camera.focus(p);schedule()},set(items){
    for(const p of pins)p.button.remove();
    pins=items.map(item=>{
      const button=document.createElement('button');button.className='pin '+item.kind;
      button.dataset.pin=item.id;button.innerHTML='<span>'+({home:'⌂',note:'◆',rally:'⚑',draft:'+'}[item.kind]||'')+'</span>';
      button.title=item.title+' · '+item.details;button.setAttribute('aria-label',button.title);
      button.onclick=()=>onSelect(item);el.append(button);return {item,button};
    });schedule()
  }};
}
if(typeof module!=='undefined')module.exports={Camera,marker};

function storageAdapter(ctx) {
  const {db,uid,name}=ctx,table='clan_map_markers';
  function checkSession(){if(!ctx.active())throw Error('closed')}
  return {
    uid,name,
    async read(){
      checkSession();
      const rows=[];
      for(let start=0;;start+=300){
        const {error,data}=await db.from(table).select('id,created_by,kind,title,details,x,y,district,settlement,created_at')
          .in('kind',Object.keys(KINDS)).order('id',{ascending:false}).range(start,start+299);
        if(error)throw error;
        checkSession();rows.push(...data);
        if(data.length<300)return rows;
      }
    },
    async write(payload,id,remove,moving){
      checkSession();
      const q=db.from(table);
      const op=id==null ? q.insert(payload) : (remove?q.delete():q.update(payload)).eq('id',id);
      if(id!=null&&(!remove||!ctx.isLeader()))op.eq('created_by',uid);
      if(moving)op.eq('kind','home');
      const {data,error}=await op.select('id').single();
      if(error)throw error;
      if(!data)throw Error('write');
    },
    watch(fn){
      // Realtime stays subscribed even on Looty. Reconcile on gaps and resume.
      let live=false,last=0,dirty=false,closed=false;
      const visible=()=>!document.hidden&&(!ctx.visible||ctx.visible());
      const resync=event=>{
        if(closed)return;
        if(!visible()){dirty=true;return}
        last=Date.now();dirty=false;fn(event);
      };
      const resume=()=>{if(visible()&&(dirty||Date.now()-last>=30000))resync()};
      const channel=db.channel('atlas-'+crypto.randomUUID()).on('postgres_changes',
        {event:'*',schema:'public',table},resync).subscribe(status=>{
          live=status==='SUBSCRIBED';
          if(live)resync();else dirty=true;
        });
      const timer=setInterval(()=>{
        if(!visible()){dirty=true;return}
        if(!live||Date.now()-last>=29000)resync();
      },30000);
      window.addEventListener('online',resync);
      document.addEventListener('visibilitychange',resume);
      ctx.host?.addEventListener('atlas-visible',resume);
      return ()=>{closed=true;clearInterval(timer);window.removeEventListener('online',resync);document.removeEventListener('visibilitychange',resume);ctx.host?.removeEventListener('atlas-visible',resume);db.removeChannel(channel).catch(()=>{})};
    }
  };
}

// Ephemeral pen tails. Only the database stream owns rows, labels and deletes.
// Each private topic has one authorized author. Never trust a sender ID in a packet.
function fastInk({ctx,layer,host,rows,pending}){
 const leases=new Map(),tails=new Map(),deletedIds=new Set(),active=new Map();
 const uid=ctx.uid,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
 let stopped=false,generation=0,audience='',next=0,timer=0,queued=null,mutedUntil=0;
 const open=()=>!stopped&&ctx.active()&&!host.hidden&&!document.hidden;
 function clear(id){
   const t=tails.get(id);if(!t)return;
   clearTimeout(t.timer);t.el.remove();tails.delete(id);
 }
 function deleted(id){
   clear(id);deletedIds.add(id);
   if(deletedIds.size>2048)deletedIds.delete(deletedIds.values().next().value);
   if(queued?.id===id){clearTimeout(timer);queued=null;timer=0}
 }
 function stored(row,id=row.id){
   const t=tails.get(id);
   if(t&&(row.created_by!==t.author||row.label||row.points.length>=t.n))clear(id);
 }
 function receive(author,v){
   if(!open()||!v||typeof v.id!=='string'||!uuid.test(v.id))return;
   const {id,n,p,c,w}=v;
   if(deletedIds.has(id)||pending.has(id))return;
   const row=rows.get(id),old=tails.get(id);
   if((row&&(row.created_by!==author||row.label))||(old&&old.author!==author))return;
   if(v.cancel===true){if(old)clear(id);return}
   if(!Number.isInteger(n)||n<2||n>8192||n%2||!Array.isArray(p)||p.length!==Math.min(n,256)||
     typeof c!=='string'||!/^#[0-9a-fA-F]{6}$/.test(c)||!Number.isInteger(w)||w<1||w>12||
     p.some(x=>!Number.isInteger(x)||x<0||x>4096))return;
   if((row&&(row.points.length>=n||row.color!==c||row.thickness!==w))||(old&&old.n>=n))return;
   if(author!==uid)active.set(author,performance.now());
   let t=old;
   if(!t){
     if(tails.size>=64)clear(tails.keys().next().value);
     const el=document.createElementNS('http://www.w3.org/2000/svg','polyline');
     el.dataset.preview=id;el.setAttribute('stroke',c);el.setAttribute('stroke-width',w);
     el.setAttribute('vector-effect','non-scaling-stroke');el.setAttribute('pointer-events','none');
     layer.append(el);t={author,el};tails.set(id,t);
   }
   t.n=n;t.el.setAttribute('points',(n===2?p.concat(p):p).join(' '));
   clearTimeout(t.timer);t.timer=setTimeout(()=>clear(id),1800);
   if(ctx.stats)ctx.stats.inkReceived++;
 }
 function release(){
   clearTimeout(timer);timer=0;queued=null;active.clear();next=0;
   for(const id of tails.keys())clear(id);
   for(const lease of leases.values())lease.release();
   leases.clear();
 }
 async function sync(){
   if(stopped)return;
   const roster=ctx.roster().map(m=>[m.id,!!m.draw]).sort((a,b)=>a[0].localeCompare(b[0]));
   // In larger rooms, reserve one preview per second per author when the
   // whole roster has at most three planners. Use group frames for the rest.
   const crowd=ctx.viewers()>=7;
   const budget=ctx.viewers()<=20 && roster.filter(([,draw])=>draw).length<=Math.floor(48/(1+ctx.viewers()));
   const key=open()&&(!crowd||budget)?JSON.stringify([crowd,roster]):'';
   if(key===audience)return;
   const token=++generation;audience=key;release();
   if(!key)return;
   try{
     // Realtime caches channel authorization. Rotate even for a viewer change.
     const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(roster))));
     if(generation!==token||!open())return;
     const suffix=Array.from(hash.subarray(0,16),x=>x.toString(16).padStart(2,'0')).join('');
     const senders=roster.filter(([id,draw])=>draw&&uuid.test(id));
     // Leave channel headroom for calls, chat, presence and durable events.
     if(senders.length>32)return;
     for(const [author] of senders){
       const lease=ctx.inkTopic('ink:v1:'+author+':'+suffix,{
         ink:v=>{if(generation===token&&leases.has(author))receive(author,v)}
       });
       leases.set(author,lease);
     }
   }catch{if(generation===token){audience='';release()}}
 }
 function ready(){
   const lease=leases.get(uid);
   return open()&&ctx.canDraw()&&lease?.status==='SUBSCRIBED'&&lease.channel?.state==='joined'&&
     ctx.db.realtime.isConnected()&&performance.now()>=mutedUntil;
 }
 function send(payload){
   const lease=leases.get(uid);
   const failed=()=>{if(leases.get(uid)===lease)mutedUntil=performance.now()+3000};
   try{
     lease.channel.send({type:'broadcast',event:'ink',payload},{timeout:1500})
       .then(status=>{if(status!=='ok')failed()},failed);
     if(ctx.stats)ctx.stats.inkSent++;
   }catch{failed()}
 }
 function pump(){
   timer=0;
   const row=queued;queued=null;
   if(!row||!ready()||deletedIds.has(row.id))return;
   const now=performance.now();
   if(ctx.viewers()>=7){
     if(now<next)return;
     next=now+1050;
     send({id:row.id,n:row.points.length,p:row.points.slice(-256),c:row.color,w:row.thickness});
     return;
   }
   for(const [author,time] of active)if(now-time>700)active.delete(author);
   // Allow spare capacity for durable writes, other artists and normal app traffic.
   const spacing=Math.max(42,Math.ceil(1000*Math.max(2,ctx.viewers())*(1+active.size)/60));
   if(spacing>240){mutedUntil=now+1000;return}
   next=now+spacing;
   send({id:row.id,n:row.points.length,p:row.points.slice(-256),c:row.color,w:row.thickness});
 }
 function trace(row){
   if(!ready()||row.label)return;
   if(ctx.viewers()>=7&&(row.points.length!==2||performance.now()<next))return;
   queued=row;
   if(timer)return;
   const wait=next-performance.now();
   if(wait>0)timer=setTimeout(pump,wait);else pump();
 }
 function failed(id){
   deleted(id);
   if(ready())send({id,cancel:true});
 }
 function stop(){stopped=true;generation++;release();deletedIds.clear()}
 return {sync,ready,trace,deleted,stored,failed,stop};
}

// A single outstanding conditional read per viewer, independent of the number
// of active pens. Private wake packets carry no drawing data or sender claims.
function groupFrames({ctx,host,rows,pending,accept,valid,status}){
 let closed=false,busy=false,timer=0,wakeTimer=0,soon=false,failures=0,lease;
 let writingUntil=0, latency=90, idle=0;
 let lastActivity=-Infinity,lastRequest=-Infinity,quietSince=performance.now();
 const shown=()=>!closed&&valid()&&!document.hidden&&!host.hidden;
 function later(ms){
   clearTimeout(timer);if(shown())timer=setTimeout(poll,ms);
 }
 function wake(){
   clearTimeout(wakeTimer);wakeTimer=0;
   if(!shown())return;
   const now=performance.now();lastActivity=now;
   if(busy){soon=true;return}
   later(Math.max(0,lastRequest+(failures?Math.min(6000,450*2**failures):72)-now));
 }
 function signal(){
   if(!shown()||!ctx.canDraw()||wakeTimer||failures)return;
   writingUntil=performance.now()+1200;
   if(performance.now()-lastActivity<1500){
     if(!busy)later(Math.max(10,lastRequest+74-performance.now()));else soon=true;
     return;
   }
   // Stagger wake-ups so simultaneous first strokes collapse into a single hint.
   // One leader can start a round promptly. Other authors back off to
   // coalesce simultaneous starts, especially in a room full of planners.
   const authors=ctx.roster().filter(m=>m.draw).map(m=>m.id).sort();
   const offset=ctx.isLeader()?0:Math.min(380,55+Math.max(0,authors.indexOf(ctx.uid))*23);
   // An active drawer can pull a fresh frame directly instead of waiting for its own broadcast.
   if(!busy)later(Math.max(14,lastRequest+72-performance.now()));else soon=true;
   wakeTimer=setTimeout(()=>{
     wakeTimer=0;
     if(!shown()||!ctx.canDraw()||performance.now()-lastActivity<1300)return;
     const channel=lease?.channel;
     if(channel?.state==='joined'&&ctx.db.realtime.isConnected()){
       channel.send({type:'broadcast',event:'ink',payload:{wake:true}},{timeout:1200}).catch(()=>{});
     }
     wake();
   },offset);
 }
 async function snapshot(seen){
   // Use the original RLS-protected read during a schema refresh or RPC outage.
   const updates=[],known=new Set();
   for(let i=0;shown();i+=250){
     const {data,error}=await ctx.db.from('clan_looty_plans')
       .select('id,created_by,created_at,color,points,label,thickness')
       .order('created_at').order('id').range(i,i+249);
     if(error||!data)throw Error();
     for(const row of data){known.add(row.id);updates.push(row)}
     if(data.length<250)return {updates,removed:Object.keys(seen).filter(id=>!known.has(id))};
   }
   throw Error();
 }
 async function poll(){
   if(!shown()||busy)return;
   busy=true;soon=false;lastRequest=performance.now();
   const seen=Object.create(null);
   for(const [id,r] of rows)if(!pending.has(id))seen[id]=r.rev||'-';
   try{
     const reply=await ctx.db.rpc('clan_ink_frame',{seen});
     if(closed||!valid())return;
     latency=.75*latency+.25*(performance.now()-lastRequest);
     const fallback=!!reply.error;
     if(fallback&&navigator.onLine===false)throw Error();
     if(!shown())return;
     if(fallback && !['PGRST202','42883','PGRST204'].includes(reply.error?.code))throw Error();
     const data=fallback?await snapshot(seen):reply.data;
     if(closed||!valid())return;
     if(!Array.isArray(data?.updates)||!Array.isArray(data?.removed))throw Error();
     for(const id of data.removed)if(!pending.has(id))accept({eventType:'DELETE',old:{id}});
     for(const r of data.updates)if(!pending.has(r.id)){
       // An older response cannot reinsert something locally erased mid-request.
       if(seen[r.id]&&!rows.has(r.id))continue;
       accept({eventType:rows.has(r.id)?'UPDATE':'INSERT',new:r});
     }
     idle=data.updates.length||data.removed.length?0:idle+1;
     if(!idle){
       // Reading our own committed point does not mean the other viewers woke up.
       const at=performance.now();
       if(data.removed.length||data.updates.some(r=>r.created_by!==ctx.uid))lastActivity=at;
       quietSince=at;
     }
     failures=fallback?Math.min(4,failures+1):0;status(true);
     if(ctx.stats)ctx.stats.inkFrames++;
   }catch{if(!closed){failures++;status(false)}}
   finally{
     busy=false;
     const now=performance.now();
     const pace=failures?Math.min(6000,450*2**failures):
       soon?78:now<writingUntil||now-lastActivity<1600?
       (latency>260?200:idle>4?150:98):now-quietSince<6000?450:1600;
     later(Math.max(12,pace-(now-lastRequest))+Math.random()*12);
   }
 }
 try{lease=ctx.inkTopic('ink:group:v1',{ink:v=>{if(v?.wake===true)wake()},status:s=>{if(s==='SUBSCRIBED'&&!busy)wake()}})}catch{}
 function visibility(){if(shown())wake();else{clearTimeout(timer);clearTimeout(wakeTimer);wakeTimer=0}}
 document.addEventListener('visibilitychange',visibility);
 host.addEventListener('atlas-hidden',visibility);host.addEventListener('atlas-visible',visibility);
 later(0);
 return {wake,signal,stop(){
   closed=true;clearTimeout(timer);clearTimeout(wakeTimer);lease?.release();
   document.removeEventListener('visibilitychange',visibility);
   host.removeEventListener('atlas-hidden',visibility);host.removeEventListener('atlas-visible',visibility);
 }};
}

// Each stroke has one stable ID. Send intermediate points at a bounded rate,
// then flush the last sample. The database authenticates all writes and owners.
function planning({ctx,view,root,map,$,hint}){
 const table='clan_looty_plans',uid=ctx.uid,db=ctx.db;
 const rows=new Map(),pending=new Map(),nodes=new Map(),ns='http://www.w3.org/2000/svg';
 const layer=document.createElementNS(ns,'svg'),controls=$('drawing'),state=$('planState');
 layer.classList.add('ink');view.append(layer);
 const ink=fastInk({ctx,layer,host:root.host,rows,pending});
 const labels=new Set();
 let group=null,channel=null,epoch=0;
 let mode='move',drag=null,disposed=false,connected=false,fetching=false,events=[],dirty=false;
 let removing=false,scheduled=0,confirmTimer,refreshTimer;
 const valid=()=>!disposed&&ctx.active();
 const permitted=()=>valid()&&ctx.canDraw();
 const leader=()=>permitted()&&ctx.isLeader();
 const clearBoard=$('clearBoard');
 const mine=()=>[...rows.values()].filter(r=>r.created_by===uid);
 const say=(msg,bad=false)=>{if(disposed)return;state.textContent=msg;state.classList.toggle('bad',bad)};
 function ready(){
   if(!valid())return;
   const can=permitted(),count=mine().length;
   controls.hidden=!can;
   clearBoard.hidden=!leader();
   clearBoard.disabled=!rows.size||!!pending.size||removing;
   $('eraseAll').disabled=$('undoPlan').disabled=!count||!!pending.size||removing;
   if(!can&&mode!=='move')setMode('move');
   $('planCount').textContent=rows.size;
   say(!connected?'مزامنة التخطيط…':!can?'عرض مباشر • الكتابة للمحنك':pending.size?'جارٍ الحفظ…':'مباشر • تخطيطي '+count);
 }
 function setMode(next){
   if(drag)finish();
   mode=next;view.dataset.mode=mode;
   for(const b of controls.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode));
   $('words').hidden=mode!=='text';
   if(mode==='text')$('words').focus();
   hint(({move:'اسحب للتحريك أو اختر مبنى',pen:'ارسم على الخريطة • اختر تحريك للتنقل',text:'اكتب النص ثم اضغط مكانه على الخريطة',erase:leader()?'اضغط على أي خط أو نص لمسحه للجميع':'اضغط على خط أو نص من تخطيطك لمسحه'})[mode]);
 }
 for(const b of controls.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode);
 $('words').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();view.focus()}};
 function disarm(){clearTimeout(confirmTimer);$('eraseAll').textContent='مسح تخطيطي';clearBoard.textContent='مسح تخطيط الجميع'}
 async function remove(id,all=false){
   if(!permitted()||pending.size||removing||drag)return;
   if(all&&!leader())return;
   if(id&&(!rows.has(id)||(!leader()&&rows.get(id).created_by!==uid)))return;
   removing=true;disarm();ready();
   try{
    let q=db.from(table).delete();
    if(all)q=q.not('id','is',null);
    else if(id)q=q.eq('id',id).eq('created_by',rows.get(id).created_by);
    else q=q.eq('created_by',uid);
    const {data,error}=await q.select('id');
    if(error||!data?.length)throw Error();
    for(const item of data)accept({eventType:'DELETE',old:item});
     group?.signal();if(!id)refreshSoon();
    removing=false;ready();
   }catch{removing=false;ready();say('تعذّر المسح. تحقق من الاتصال والصلاحية.',true);refreshSoon()}
 }
 clearBoard.onclick=()=>{
   if(!leader())return;
   if(clearBoard.textContent==='تأكيد مسح تخطيط الجميع'){remove(null,true);return}
   disarm();clearBoard.textContent='تأكيد مسح تخطيط الجميع';confirmTimer=setTimeout(disarm,4000);
 };
 $('eraseAll').onclick=()=>{
   if($('eraseAll').textContent==='تأكيد المسح'){remove();return}
   disarm();$('eraseAll').textContent='تأكيد المسح';confirmTimer=setTimeout(disarm,3500);
 };
 $('undoPlan').onclick=()=>{const last=mine().sort(order).at(-1);if(last)remove(last.id)};
 function order(a,b){return a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id)}
 function render(){
   if(!valid())return;
   for(const [id,el] of nodes)if(!rows.has(id)){el.remove();nodes.delete(id);labels.delete(el)}
   for(const row of [...rows.values()].sort(order)){
     let el=nodes.get(row.id);
     if(!el){
       el=document.createElementNS(ns,row.label?'text':'polyline');el.dataset.plan=row.id;
       const own=row.created_by===uid;el.classList.toggle('own',own);
       el.classList.toggle('erasable',own||leader());
       el.onclick=e=>{if(mode==='erase'){e.stopPropagation();remove(el.dataset.plan)}};
       if(row.label){labels.add(el);el.textContent=row.label;el.setAttribute('text-anchor','middle');el.setAttribute('fill',row.color);el.style.fontSize=(14+row.thickness*1.5)+'px'}
       else{el.setAttribute('stroke',row.color);el.setAttribute('stroke-width',row.thickness);el.setAttribute('vector-effect','non-scaling-stroke')}
       const title=document.createElementNS(ns,'title');title.textContent=ctx.name(row.created_by);el.append(title);
       nodes.set(row.id,el);layer.append(el);
     }
     if(el._points!==row.points){
       cancelAnimationFrame(el._anim);
       if(!row.label)el.setAttribute('points',(row.points.length===2?[...row.points,...row.points]:row.points).join(' '));
       el._points=row.points;
     }
   }
   paint(map.camera);ready();
 }
 function paint(cam){
   if(drag)drag.rect=null;
   const [x,y]=cam.screen({x:0,y:0}),scale=cam.sx/4096;
   const box=[-x/scale,-y/scale,cam.width/scale,cam.height/scale].join(' ');
   if(layer.getAttribute('viewBox')!==box)layer.setAttribute('viewBox',box);
   for(const el of labels){
     const p=el._points;
     if(el._scale===scale && el._anchor===p)continue;
     el._scale=scale;el._anchor=p;
     el.setAttribute('transform','translate('+p[0]+' '+p[1]+') scale('+(1/scale)+')');
   }
 }
 let frame=0;
 function scheduleRender(){
   if(!frame&&!root.host.hidden){
     // A single microtask commits the entire group delta before the next paint.
     if(group){frame=-1;queueMicrotask(()=>{if(frame===-1){frame=0;if(valid()&&!root.host.hidden)render()}})}
     else frame=requestAnimationFrame(()=>{frame=0;render()});
   }
 }
 function drop(id){
   const p=pending.get(id);
   if(p){
     clearTimeout(p.timer);p.failed=true;pending.delete(id);
     if(drag===p){
       drag=null;
       if(view.hasPointerCapture(p.pointer))view.releasePointerCapture(p.pointer);
     }
   }
   rows.delete(id);
 }
 function reveal(el,points){
   const previous=el._points,full=points.join(' ');
   cancelAnimationFrame(el._anim);
   const start=performance.now(),size=previous?.length||0;
   const gap=start-(el._sampleAt||start-95);el._sampleAt=start;
   const duration=gap>250?40:Math.min(105,Math.max(40,gap*.79));
   if(size<2||points.length<=size||points.length-size>128||document.hidden||root.host.hidden){
     el.setAttribute('points',points.length===2?[...points,...points].join(' '):full);return;
   }
   // If the last frame was interrupted, catch up to the previous endpoint.
   const prefix=points.slice(0,size).join(' ');
   function draw(now){
     if(disposed||!el.isConnected)return;
     const t=Math.min(1,Math.max(0,(now-start)/duration));
     if(t===1){el.setAttribute('points',full);return}
     const n=t*(points.length-size)/2,i=size+2*Math.floor(n),f=n%1;
     const x=points[i-2]+f*(points[i]-points[i-2]),y=points[i-1]+f*(points[i+1]-points[i-1]);
     el.setAttribute('points',prefix+' '+points.slice(size,i).join(' ')+' '+x+' '+y);
     el._anim=requestAnimationFrame(draw);
   }
   el._anim=requestAnimationFrame(draw);
 }
 function accept(e){
   if(!valid())return;
   if(fetching)events.push(e);
   const id=e.eventType==='DELETE'?e.old.id:e.new.id;
   if(e.eventType==='DELETE'){ink.deleted(id);drop(id)}
   else{
     if(pending.has(id))return;
     const row=e.new,prior=rows.get(id),el=nodes.get(id);
     ink.stored(row);
     if(prior&&prior.created_by===uid&&prior.created_at===row.created_at&&prior.points.length>row.points.length)return;
     rows.set(id,row);
     // A points-only change never needs a full layer sort or text layout.
     if(prior&&el&&!row.label&&row.created_by===prior.created_by&&prior.created_at===row.created_at){
       if(!root.host.hidden&&el._points!==row.points){
         if(row.created_by!==uid)reveal(el,row.points);else el.setAttribute('points',row.points.join(' '));
         el._points=row.points;
       }
       return;
     }
   }
   scheduleRender();
 }
 async function refresh(){
   if(!valid())return;
   if(group){group.wake();return}
   const gen=epoch;
   if(fetching){dirty=true;return}
   fetching=true;events=[];
   try{
     const snapshot=new Map();
     for(let i=0;valid();i+=250){
       const {data,error}=await db.from(table).select('id,created_by,created_at,color,points,label,thickness').order('created_at').order('id').range(i,i+249);
       if(error)throw error;
       for(const row of data)snapshot.set(row.id,row);
       if(data.length<250)break;
     }
     if(!valid()||epoch!==gen)return;
     for(const e of events)if(e.eventType==='DELETE')snapshot.delete(e.old.id);else snapshot.set(e.new.id,e.new);
     for(const id of rows.keys())if(!snapshot.has(id)&&!pending.has(id))ink.deleted(id);
     rows.clear();for(const [k,r] of snapshot){rows.set(k,r);ink.stored(r)}
     for(const [k,p] of pending)rows.set(k,p.row);
     render();
   }catch{
     say('تعذّرت المزامنة • إعادة المحاولة تلقائيًا',true);
     if(valid()&&connected){clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,5000)}
   }
   finally{fetching=false;events=[];if(dirty){dirty=false;refreshSoon()}}
 }
 function refreshSoon(){if(!disposed){clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,180)}}
 async function writeLine(p,fields){
   const {id,points}=fields;
   if(!p.sent)return db.from(table).insert(fields).select('id,created_at').single();
   if(!p.compat){
     const result=await db.rpc('clan_extend_line',{stroke:id,expected:p.sent,delta:points.slice(p.sent)}).single();
     if(!['PGRST202','42883'].includes(result.error?.code))return result;
     p.compat=true;
   }
   return db.from(table).update({points}).eq('id',id).eq('created_by',uid).select('id,created_at').single();
 }
 async function flush(p){
   clearTimeout(p.timer);p.timer=0;
   if(p.busy||p.failed)return;
   if(!ctx.canDraw()){drop(p.row.id);return}
   if(p.sent===p.row.points.length&&p.sent){
     if(p.done){pending.delete(p.row.id);ready()}return;
   }
   const row=p.row,points=row.points.slice(),{id,color,label,thickness}=row;
   p.busy=true;p.last=Date.now();
   try{
     const {data,error}=await writeLine(p,{id,color,label,points,thickness});
     if(p.failed)return;
     if(error||!data)throw Error();
     if(!p.sent)group?.signal();
     p.sent=points.length;row.created_at=data.created_at;
     if(fetching)events.push({eventType:'UPDATE',new:row});
     p.busy=false;
     if(p.done)flush(p);else if(row.points.length>p.sent)sendSoon(p);
   }catch{
     if(p.failed)return;
     if(!row.label)ink.failed(id);drop(id);
     render();say('لم يُحفظ التغيير. تحقق من الاتصال أو رتبة محنك.',true);refreshSoon();
   }
 }
 function sendSoon(p){
   if(!p.timer&&!p.busy)p.timer=setTimeout(()=>flush(p),Math.max(0,p.last+(!group&&ink.ready()?360:group&&ctx.viewers()<=20?135:210)-Date.now()));
 }
 function point(e,rect){
   const r=rect||drag?.rect||view.getBoundingClientRect(),p=map.camera.world(e.clientX-r.left,e.clientY-r.top);
   return [p.x,p.y].map(x=>Math.round(x*4096));
 }
 function pointerStart(e){
   if(mode==='move'||e.button!==0||e.target.closest('.tools,button,output'))return;
   e.stopImmediatePropagation();
   if(!permitted()||drag||removing||mode==='erase')return;
   const label=mode==='text'?$('words').value.trim():null;
   if(mode==='text'&&!label){$('words').focus();hint('اكتب النص أولاً');return}
   const rect=view.getBoundingClientRect(),points=point(e,rect);if(points.some(v=>v<0||v>4096))return;
   const row={id:crypto.randomUUID(),created_by:uid,created_at:new Date().toISOString(),points,label,color:$('inkColor').value,thickness:Number($('inkSize').value)};
   const p={row,sent:0,last:0,pointer:e.pointerId,done:!!label};
   pending.set(row.id,p);rows.set(row.id,row);render();
   group?.signal();
   if(label){$('words').value='';setMode('move');flush(p)}
   else{drag=p;p.rect=rect;view.setPointerCapture(e.pointerId);ink.trace(row);p.last=Date.now();if(group)flush(p);else p.timer=setTimeout(()=>flush(p),32)}
 }
 function sample(e,final=false){
   if(!drag||e.pointerId!==drag.pointer)return;
   const pts=drag.row.points,[x,y]=point(e).map(v=>Math.min(4096,Math.max(0,v)));
   if(pts.length>=8192||Math.hypot(x-pts.at(-2),y-pts.at(-1))<(final?1:Math.max(1,6500/map.camera.sx)))return;
   pts.push(x,y);ink.trace(drag.row);
   if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;if(drag)nodes.get(drag.row.id)?.setAttribute('points',drag.row.points.join(' '))});
   sendSoon(drag);
 }
 function finish(e){
   if(!drag||(e&&e.pointerId!==drag.pointer))return;
   if(e?.type==='pointerup')sample(e,true);
   const p=drag;drag=null;p.done=true;
   if(view.hasPointerCapture(p.pointer))view.releasePointerCapture(p.pointer);
   const pts=p.row.points;
   nodes.get(p.row.id)?.setAttribute('points',(pts.length===2?[...pts,...pts]:pts).join(' '));
   flush(p);
 }
 const listeners=new AbortController(),capture={capture:true,signal:listeners.signal};
 view.addEventListener('pointerdown',pointerStart,capture);view.addEventListener('pointermove',e=>sample(e),capture);
 for(const t of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(t,finish,capture);
 view.addEventListener('wheel',e=>{if(drag){e.stopImmediatePropagation();e.preventDefault()}},{...capture,passive:false});
 function audience(){
   if(!valid())return;
   const crowded=ctx.viewers()>=7;
   ink.sync();
   if(crowded?group:channel)return;
   const generation=++epoch;
   clearTimeout(refreshTimer);connected=false;
   if(channel){db.removeChannel(channel).catch(()=>{});channel=null}
   if(group){group.stop();group=null}
   if(crowded){
     group=groupFrames({ctx,host:root.host,rows,pending,accept,valid,status:ok=>{
       if(epoch===generation&&connected!==ok){connected=ok;ready()}
     }});
   }else{
     channel=db.channel('looty-'+crypto.randomUUID()).on('postgres_changes',{event:'*',schema:'public',table},e=>{
       if(epoch===generation)accept(e)
     }).subscribe(s=>{
       if(!valid()||epoch!==generation)return;
       connected=s==='SUBSCRIBED';if(connected){clearTimeout(refreshTimer);refresh()}ready();
     });
     if(!connected)refreshTimer=setTimeout(refresh,90);
   }
   ready();
 }
 window.addEventListener('clan-audience',audience);
 const visibility=()=>{audience();if(!document.hidden&&!root.host.hidden)refreshSoon()};
 const boardVisible=()=>{audience();scheduleRender();if(!connected)refreshSoon()};
 const timer=setInterval(()=>{if(!document.hidden&&!root.host.hidden&&!connected)refreshSoon()},5000);
 window.addEventListener('online',refreshSoon);document.addEventListener('visibilitychange',visibility);
 let couldDraw=permitted();
 function roleChanged(){
   audience();const can=permitted();
   if(couldDraw&&!can){
     for(const id of pending.keys())drop(id);
     for(const r of mine())rows.delete(r.id);
     $('words').value='';disarm();render();refreshSoon();
   }
   if(!couldDraw&&can)refreshSoon();
   couldDraw=can;ready();
 }
 root.host.addEventListener('atlas-visible',boardVisible);
 root.host.addEventListener('atlas-hidden',ink.sync);
 window.addEventListener('clan-permission',roleChanged);
 audience();
 return {paint,stop(){finish();listeners.abort();disarm();setMode('move');ink.stop();disposed=true;epoch++;layer.remove();
 for(const el of nodes.values())cancelAnimationFrame(el._anim);
 for(const b of controls.querySelectorAll('button'))b.onclick=null;
 $('words').onkeydown=null;clearInterval(timer);clearTimeout(refreshTimer);clearTimeout(confirmTimer);cancelAnimationFrame(scheduled);window.removeEventListener('clan-audience',audience);group?.stop();if(channel)db.removeChannel(channel).catch(()=>{});window.removeEventListener('online',refreshSoon);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('clan-permission',roleChanged);root.host.removeEventListener('atlas-visible',boardVisible);root.host.removeEventListener('atlas-hidden',ink.sync);cancelAnimationFrame(frame)}};
}

window.ClanAtlas=function mount(host,ctx,model){
 const root=host.attachShadow({mode:'open'}),style=new CSSStyleSheet();
 style.replaceSync(css);root.adoptedStyleSheets=[style];root.innerHTML=template;
 const $=id=>root.getElementById(id),view=root.querySelector('.view'),dialog=root.querySelector('dialog'),form=$('editor');
 const {regions,cells,tiles}=model,store=model.sites?null:storageAdapter({...ctx,host,visible:()=>!host.hidden}),reg=id=>regions.find(r=>r.id===id);
 const pos=p=>({x:p.x/2048,y:p.y/2048});
 const svg=(parent,tag,attrs,txt='')=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  node.textContent=txt;parent.append(node);return node;
 };
 const hint=t=>$('hint').textContent=t;
 const status=(t,cls='')=>{$('sync').textContent=t;$('sync').className=cls};
 let synced=false,rows=[],selected=null,editing=null,disposed=false,busy=false,reading=false,repeat=false;
 $('crest').src=model.logo;
 const loot=!!model.sites;
 const choice=$('mapChoice');
 choice.value=ctx.key;
 choice.onchange=async()=>{
   const next=choice.value;choice.value=ctx.key;choice.disabled=true;
   status('تحميل الخريطة…');
   try{await ctx.show(next);status(loot?'مباني السرقات':ctx.preview?'تجربة محلية':'دبابيس الكلان','ok')}
   catch{status('تعذّر فتح الخريطة، أعد المحاولة','fail')}
   finally{choice.disabled=false}
 };
 let ink=null,activeSite=null,buttons=[];
 function paintSites(cam){
   if(!$('showSites').checked)return;
   for(const {node,site} of buttons){
      const [x,y]=cam.screen(site);
      const outside=x< -35||y< -35||x>cam.width+35||y>cam.height+35;
      if(node.hidden!==outside)node.hidden=outside;
      if(outside)continue;
      node.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
      node.classList.toggle('compact',cam.sx<2400&&site.group!=='main');
   }
 }
 function focusSite(site){
   activeSite=site;
   const detail=$('info');detail.hidden=false;detail.replaceChildren();
   const title=document.createElement('b'),tools=document.createElement('small');
   title.textContent=site.name;tools.textContent=site.tools.length?'الأدوات • '+site.tools.join('، '):'لا توجد أدوات مدرجة';
   detail.append(title,tools);
   for(const {node,row,site:s} of buttons){
      for(const item of [node,row])item.setAttribute('aria-pressed',String(site===s));
      if(s===site){const list=$('results');list.scrollTop=row.offsetTop-list.clientHeight/2}
   }
   map.focus(site,Math.max(map.camera.z,5200/Math.min(map.camera.width,map.camera.height)));
   hint(site.name+'  ·  '+site.en);
 }
 function showSites(){
    for(const {node} of buttons)node.remove();
    const query=$('siteQuery').value.trim().toLowerCase(),category=$('category').value;
    const list=$('results');list.replaceChildren();
    const matches=model.sites.filter(s=>(!category||s.group===category)&&(s.name+' '+s.en).toLowerCase().includes(query));
    $('total').textContent=matches.length+' / '+model.sites.length;
    if(!matches.length)list.textContent='لا توجد نتائج مطابقة.';
    if(!matches.includes(activeSite)){activeSite=null;$('info').hidden=true;hint('اختر مبنى لعرض موقعه وأدواته')}
    buttons=matches.map(site=>{
      const node=document.createElement('button'),row=document.createElement('button'),img=new Image();
      img.src=model.icons[site.icon];
    img.alt='';img.draggable=false;
      node.className='site '+site.group;node.dataset.id=site.id;
      // A small line glyph keeps the wide in-game banners legible at map scale.
      const glyphs={
       Bank:'M2 9l10-6 10 6zM4 12v6m5-6v6m6-6v6m5-6v6M2 21h20',
       Museum:'M3 4h18v16H3zM4 17l6-6 5 5 2-2 4 4M16 8h1v1h-1z',
       Hotel:'M3 19V5m0 10h18v4M4 10h5v5H4zm6-1h8q3 0 3 3v3H10z',
       Robbery:'M3 9l2-6h14l2 6-2 3-3-2-4 2-4-2-3 2zM5 12v9h14v-9M9 21v-6h6v6',
       Cargo_Jewelry:'M2 9l5-6h10l5 6-10 12zM2 9h20M8 9l4 12 4-12-4-6z'
      };
      const icon=()=>{
        if(!glyphs[site.icon])return img.cloneNode();
        const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
        icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
        svg(icon,'path',{d:glyphs[site.icon]});return icon;
      };
      node.title=site.name+' · '+site.en;node.setAttribute('aria-label',site.name);
      node.append(icon());node.hidden=!$('showSites').checked;
      const text=document.createElement('span'),sub=document.createElement('small');
      text.textContent=site.name;sub.textContent=site.en;sub.dir='ltr';text.append(sub);
      row.append(icon(),text);
      for(const el of [node,row]){
        el.onclick=()=>{if(!$('showSites').checked){$('showSites').checked=true;toggleSites()}focusSite(site)};
        el.setAttribute('aria-pressed',String(activeSite===site));
      }
      view.append(node);list.append(row);return {node,row,site};
    });
    map.refresh();
 }
 function toggleSites(){for(const b of buttons)b.node.hidden=!$('showSites').checked;map.refresh()}

 $('scope').textContent=ctx.isLeader()?'كقائد تقدر تحذف أي دبوس. التعديل لصاحب الدبوس فقط.':!ctx.preview?'تظهر الدبابيس لأعضاء الكلان. تقدر تعدّل وتحذف دبابيسك فقط.':'نسخة خاصة للتجربة. الدبابيس محلية ولا تُرسل لأعضاء الكلان.';
 if(ctx){$('back').hidden=false;$('back').onclick=()=>ctx.close()}
 const names=(model.areas||regions).map(r=>{
  $('region').add(new Option(r.name,r.id));
  if(r.outline)svg($('zones'),'path',{d:r.outline});
  const label=document.createElement('span');label.textContent=r.name;$('names').append(label);
  return [label,pos(r)];
 });
 function buildPlots(){for(const c of cells){
  svg($('plots'),'path',{d:c.path});
  svg($('plots'),'text',{x:c.x,y:c.y},c.label);
 }}
 const geometry=cells.map(c=>[c,null]);
 const context=document.createElement('canvas').getContext('2d');
 function resolve(p){
   const x=p.x*2048,y=p.y*2048;
   for(const pair of geometry){
     const c=pair[0];
     if(Math.abs(c.x-x)<12&&Math.abs(c.y-y)<13&&context.isPointInPath(pair[1]??=new Path2D(c.path),x,y))return c;
   }
 }
 function describe(p){
  const c=resolve(p);
  return c?reg(c.id).name+' · #'+c.label:'X '+Math.round(p.x*4096)+'   Y '+Math.round(p.y*4096);
 }
 const tilesEl=$('tiles'),visible=new Map(),spare=new Map();
 tilesEl.style.backgroundImage='url("'+tiles['0/0/0']+'")';
 let lastZoom;
 function redraw(cam){
  if(host.hidden)return;
  if(loot){paintSites(cam);ink?.paint(cam)}
  const [left,top]=cam.screen({x:0,y:0}),s=cam.sx;
  const z=Math.min(4,Math.max(0,Math.ceil(Math.log2(s*Math.min(devicePixelRatio,2)/256)))),n=2**z;
  const wanted=new Set(),stride=100/n;
  const edge=devicePixelRatio>1&&navigator.deviceMemory<=4?0:1;
  const range=(offset,width)=>[Math.max(0,Math.floor(-offset*n/s)-edge),Math.min(n-1,Math.floor((width-offset)*n/s)+edge)];
  const [x0,x1]=range(left,cam.width),[y0,y1]=range(top,cam.height);
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
    const id=z+'/'+x+'/'+y;wanted.add(id);
    if(visible.has(id))continue;
    const img=spare.get(id)||new Image();spare.delete(id);
    img.fetchPriority=(x* s/n+left>=cam.width||(x+1)*s/n+left<=0||y*s/n+top>=cam.height||(y+1)*s/n+top<=0)?'low':'auto';
    img.alt='';img.draggable=false;img.decoding='async';
    Object.assign(img.style,{left:x*stride+'%',top:y*stride+'%',width:stride+'%',height:stride+'%'});
    if(!img.dataset.tile){img.src=tiles[id];img.dataset.tile=id}
    tilesEl.append(img);visible.set(id,img);
  }
  for(const [id,img] of visible)if(!wanted.has(id)){
    img.remove();visible.delete(id);spare.set(id,img);
    if(spare.size>(navigator.deviceMemory<=4?6:16))spare.delete(spare.keys().next().value);
  }
  if(lastZoom!==s){
    lastZoom=s;
    $('zones').style.strokeWidth=String(1.6*2048/s);
  $('plots').style.strokeWidth=String(2048/s);
  $('chosen').style.strokeWidth=String(3*2048/s);
  }
  $('zones').style.display=$('bounds').checked?'':'none';
  const showPlots=$('numbers').checked&&s>=3000;
  if(showPlots&&!$('plots').childElementCount)buildPlots();
  $('plots').style.display=showPlots?'':'none';
  $('names').hidden=!$('bounds').checked||s>=3000||s<700;
  if(!$('names').hidden)for(const [node,p] of names){
    const [x,y]=cam.screen(p);
    node.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
  }
 }
 // Drop decoded offscreen tiles only after a grace period. The original
 // compressed tile data remains available without another network request.
 let trim;
 const visibility=new MutationObserver(()=>{
   clearTimeout(trim);
   if(host.hidden){
     host.dispatchEvent(new Event("atlas-hidden"));
     trim=setTimeout(()=>{
       if(!host.hidden||disposed)return;
       for(const img of visible.values())img.remove();
       visible.clear();spare.clear();
     },12000);
   }else{
     map.refresh();host.dispatchEvent(new Event('atlas-visible'));
   }
 });
 visibility.observe(host,{attributes:true,attributeFilter:['hidden']});
 function release(){spare.clear();visibility.disconnect();clearTimeout(trim);map.destroy()}
 const map=board(view,p=>{if(!loot)edit(p)},item=>{if(item.kind!=='draft')edit(item,item)},1,redraw);
 function overview(){
  const cam=map.camera;
  if(loot){cam.z=Math.max(1,Math.min(cam.width*1.19,cam.height*1.41)/Math.min(cam.width,cam.height));cam.cx=.545;cam.cy=.535;cam.limit();map.refresh();return}
  cam.z=Math.max(1,Math.min(cam.width*1.79,cam.height*2.22)/Math.min(cam.width,cam.height));
  cam.cx=.49;cam.cy=.514;cam.limit();map.refresh();
 }
 function choose(){
   const region=reg($('region').value);
   selected=cells.find(c=>c.id===region?.id&&String(c.label)===$('plot').value);
   $('chosen').setAttribute('d',selected?.path||'');
   $('mark').textContent=selected?'＋ تثبيت في '+region.name+' #'+selected.label:'＋ إضافة دبوس';
   if(!region){overview();hint('اضغط على الخريطة لإضافة دبوس');return}
   map.focus(pos(selected||region),Math.max(4,(selected?8400:3850)/Math.min(map.camera.width,map.camera.height)));
   hint(selected?'المستوطنة '+selected.label+' • اضغط زر التثبيت لتحديد مركزها':'اختر رقم المستوطنة أو حدّد موقعًا على الخريطة');
 }
 $('region').onchange=()=>{
   const region=$('region').value;
   $('plot').replaceChildren(new Option('الرقم',''));$('plot').disabled=!region;
   if(region)for(let i=1;i<=51;i++)$('plot').add(new Option(String(i),String(i)));
   choose();
 };
 $('plot').onchange=choose;
 $('center').onclick=()=>{$('region').value='';$('region').onchange()};
 $('bounds').onchange=map.refresh;
 $('numbers').onchange=()=>{if($('numbers').checked&&map.camera.sx<3000)map.camera.zoom(3200/map.camera.sx);map.refresh()};
 $('mark').onclick=()=>{
   if(selected){map.focus(pos(selected));edit(pos(selected));return}
   view.focus();hint('اختر موقع الدبوس بالضغط على الخريطة');
 };
 view.onkeydown=e=>{
  if(e.target!==view)return;
  if(e.key==='Enter'&&!loot)edit(map.camera.world(map.camera.width/2,map.camera.height/2));
  else if(e.key==='+'||e.key==='=')map.camera.zoom(1.5);
  else if(e.key==='-')map.camera.zoom(1/1.5);
  else if(e.key.startsWith('Arrow'))map.camera.pan(({ArrowLeft:55,ArrowRight:-55})[e.key]||0,({ArrowUp:55,ArrowDown:-55})[e.key]||0);
  else return;
  e.preventDefault();map.refresh();
 };
 const home=()=>rows.find(r=>r.created_by===store.uid&&r.kind==='home');
 function filtered(){
   const term=$('find').value.trim().toLowerCase();
   return term?rows.filter(r=>[r.title,r.details,store.name(r.created_by),r.district,r.settlement,KINDS[r.kind]].join(' ').toLowerCase().includes(term)):rows;
 }
 $('find').oninput=()=>render();
 $('goHome').onclick=()=>{
   const h=home();if(!h)return;
   $('find').value='';render();map.focus(h,Math.min(22,7000/Math.min(map.camera.width,map.camera.height)));
   hint('بيتي • '+describe(h));view.focus();
 };
 function pins(extra){const list=filtered();map.set(extra?[...list,extra]:list)}
 function render(){
   pins(editing&&!editing.row?{...editing.p,kind:'draft',id:'temp',title:'الموقع المحدد',details:''}:null);
   const shown=filtered();
   $('goHome').hidden=!home();
   $('list').replaceChildren();$('count').textContent=shown.length;
   if(!shown.length&&rows.length)$('list').textContent='ما فيه دبابيس تطابق بحثك.';
   if(!rows.length){const a=document.createElement('p');a.textContent='ما فيه دبابيس حتى الآن. اختر موقعًا من الخريطة لتثبيت أول دبوس.';$('list').append(a)}
   for(const row of shown){
     const btn=document.createElement('button');btn.className=row.kind;
     const label=document.createElement('b'),info=document.createElement('small'),reason=document.createElement('span');
     label.textContent=row.kind==='home'&&row.created_by!==store.uid?'بيت '+store.name(row.created_by):row.title;label.dir='auto';
     info.textContent=store.name(row.created_by)+' · '+describe(row);
     reason.textContent=row.details;reason.dir='auto';btn.append(label,info,reason);
     btn.onclick=()=>{map.focus(row);edit(row,row)};
     $('list').append(btn);
   }
 }
 function fields(){
  const custom=form.elements.kind.value==='note';
  const h=home(),row=editing?.row,move=!row&&h&&form.elements.kind.value==='home';
  $('moveNotice').hidden=!move;
  $('moveNotice').textContent=move?'عندك بيت واحد. تثبيت هذا الموقع ينقل بيتك من '+describe(h)+' إلى هنا.':'';
  $('save').textContent=move?'نقل بيتي إلى هنا':row?'حفظ التعديل':ctx.preview?'حفظ محلي':'مشاركة مع الكلان';
  if(move&&!$('details').value){$('details').value=h.details;editing.prefill=h.details}
  if(!move&&editing?.prefill&&$('details').value===editing.prefill)$('details').value='';
  if(editing)editing.confirmed=null;
  $('titlebox').hidden=!custom;$('name').required=custom;$('details').required=custom;
 }
 form.onchange=e=>{if(e.target.name==='kind')fields()};
 function edit(p,row=null){
   if(disposed||dialog.open||busy)return;
   editing={p:{x:p.x,y:p.y},row};form.reset();
   const owned=!row||row.created_by===store.uid;
   form.elements.kind.value=row?.kind||(home()?'rally':'home');$('name').value=row?.title||'';$('details').value=row?.details||'';
   $('heading').textContent=!row?'إضافة دبوس':owned?'تعديل الدبوس':row.title;
   $('place').textContent=describe(p)+(row?' · '+store.name(row.created_by)+' · '+new Date(row.created_at).toLocaleString('ar-SA-u-ca-gregory'):'');
   for(const control of form.querySelectorAll('input,textarea'))control.disabled=!owned;
   form.querySelector('[value=home]').disabled=!owned||!!(row&&home()&&home().id!==row.id);
   $('save').hidden=!owned;$('save').textContent=row?'حفظ التعديل':ctx?'مشاركة مع الكلان':'تثبيت الدبوس';
   $('delete').hidden=!row||(!owned&&!ctx.isLeader());$('delete').textContent='حذف';$('notice').textContent='';
   fields();render();dialog.showModal();
 }
 function finish(){
   editing=null;form.reset();pins();hint('اضغط على دبوس لعرض تفاصيله أو على الخريطة لإضافة دبوس');
 }
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=finish;$('cancel').onclick=()=>{if(!busy)dialog.close()};
 async function refresh(){
  if(disposed)return;
  if(reading){repeat=true;return}
  reading=true;
  try{
   const data=await store.read();
   if(disposed)return;
   const unchanged=rows.length===data.length&&rows.every((row,i)=>Object.keys(row).every(k=>row[k]===data[i][k]));
   if(synced&&unchanged&&!editing&&!busy){status(ctx.preview?'تجربة محلية':'دبابيس الكلان','ok');return}
   synced=true;rows=data.filter(r=>Object.hasOwn(KINDS,r.kind)&&[r.x,r.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1));
   if(editing?.row&&!rows.some(r=>r.id===editing.row.id))dialog.close();
   render();
   status(ctx.preview?'تجربة محلية':'دبابيس الكلان','ok');
  }catch{
   if(disposed)return;
   if(ctx){synced=false;rows=[];if(dialog.open)dialog.close();render()}
   status('تعذّر تحميل الدبابيس','fail');
  }finally{reading=false;if(repeat){repeat=false;refresh()}}
 }
 async function persist(remove){
   if(busy||!editing)return;
   const {p,row}=editing;
   if(row&&row.created_by!==store.uid&&!(remove&&ctx.isLeader()))return;
   let payload;
   if(!remove){
    try{payload=marker({...p,kind:form.elements.kind.value,title:$('name').value,details:$('details').value})}
    catch(e){$('notice').textContent=e.message;return}
    const plot=resolve(p);
    payload.district=plot?reg(plot.id).name:'';payload.settlement=plot?String(plot.label):'';
   }
   let id=row?.id,moving=false;
   if(payload?.kind==='home'&&home()&&home().id!==id){
     if(row){$('notice').textContent='عندك بيت مسجل. اختر نقطة جديدة لنقله.';return}
     const h=home(),stamp=JSON.stringify([h.id,h.x,h.y,h.details]);
     if(editing.confirmed!==stamp){
       editing.confirmed=stamp;$('notice').textContent='تأكيد نقل بيتك من '+describe(h)+'؟';$('save').textContent='تأكيد النقل';return;
     }
     id=h.id;moving=true;
   }
   busy=true;$('save').disabled=$('delete').disabled=true;
   try{
    await store.write(payload,id,remove,moving);
    if(!remove)$('find').value='';
    if(!disposed){editing=null;dialog.close();await refresh()}
   }catch(e){if(e.code==='23505'){await refresh();fields();$('notice').textContent='تم تسجيل بيتك من جهاز آخر. راجع الموقع قبل النقل.';return}$('notice').textContent='تعذّر حفظ التغيير. تحقّق من الاتصال وصلاحيتك ثم حاول مجددًا.'}
   finally{busy=false;$('save').disabled=$('delete').disabled=false}
 }
 $('delete').onclick=()=>{if($('delete').textContent==='حذف'){$('delete').textContent='تأكيد الحذف';return}persist(true)};
 form.onsubmit=e=>{e.preventDefault();persist(false)};
 if(loot){
   for(const n of [root.querySelector('.selectors'),$('mark'),root.querySelector('.toggles'),$('pins')])n.hidden=true;
   $('results').hidden=$('heists').hidden=false;view.classList.add('city');
   view.setAttribute('aria-label','خريطة لوتي التفاعلية');
   $('scope').textContent='مواقع السرقات في لوتي باي • بيانات ROB RUN Clan Kit';
   $('showSites').onchange=toggleSites;$('category').onchange=showSites;$('siteQuery').oninput=showSites;
   $('center').onclick=()=>{activeSite=null;$('siteQuery').value=$('category').value='';$('showSites').checked=true;showSites();overview()};
   status('مباني السرقات','ok');overview();showSites();
   const live=$('liveInk');
   function disable(){
     if(!ink)return;
     ink.stop();ink=null;
     live.setAttribute('aria-pressed','false');live.textContent='مباشر';
     $('drawing').hidden=true;$('planCount').textContent='';
     $('planState').textContent='اضغط مباشر للمشاهدة والتخطيط';
     $('planState').classList.remove('bad');
     hint('اختر مبنى لعرض موقعه وأدواته');
   }
   live.onclick=()=>{
     if(ink){disable();return}
     ink=planning({ctx,view,root,map,$,hint});
     live.setAttribute('aria-pressed','true');live.textContent='مباشر • إيقاف';
     ink.paint(map.camera);
   };
   host.addEventListener('atlas-hidden',disable);
   return ()=>{disposed=true;host.removeEventListener('atlas-hidden',disable);ink?.stop();release();root.replaceChildren()};
 }
 // Avoid an extra snapshot on a quick join. A slow join still reconciles the gap.
 let firstRead=setTimeout(refresh,90);
 let pinTimer=0,burst=0;
 const stop=store.watch(event=>{
   clearTimeout(firstRead);
   if(!event?.eventType){refresh();return}
   // Coalesce bursts of marker events, with a hard upper bound on waiting.
   const now=Date.now();burst||=now;clearTimeout(pinTimer);
   pinTimer=setTimeout(()=>{burst=0;refresh()},Math.max(0,Math.min(70,220-(now-burst))));
 });
 overview();
 return ()=>{disposed=true;clearTimeout(firstRead);clearTimeout(pinTimer);stop();release();if(dialog.open)dialog.close();root.replaceChildren()};
};

})();