import * as THREE from 'three';
import {createPanorama} from './panorama.js';
import {createEntrance,arrivalFov,setArrivalCamera} from './entrance.js';
import {readItems,saveItem,removeItem,clearItems} from './storage.js';
import {prepareTravelFilm,playRoomTransition} from './dressing-transition.js';
import './style.css';
import './notebook.css';
import './flow.css';
import './reference-layout.css';
import './scroll-texture.css';
import './approved-scroll.css';
import {setupNotebookReader} from './notebook-reader.js';
import stack from '@phosphor-icons/core/assets/light/stack-light.svg?raw';
import lotus from '@phosphor-icons/core/assets/light/flower-lotus-light.svg?raw';
import mountains from '@phosphor-icons/core/assets/light/mountains-light.svg?raw';
import pencil from '@phosphor-icons/core/assets/light/pencil-simple-light.svg?raw';
import boundingBox from '@phosphor-icons/core/assets/light/bounding-box-light.svg?raw';
import expand from '@phosphor-icons/core/assets/light/corners-out-light.svg?raw';
import close from '@phosphor-icons/core/assets/light/x-light.svg?raw';
const $=s=>document.querySelector(s),canvas=$('#cave'),paths=$('#outline-paths');
const icons={'flower-lotus':lotus,mountains,stack,'bounding-box':boundingBox,'corners-out':expand,'arrow-right':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="m5 9 7 7 7-7"/></svg>'};
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icons[el.dataset.icon]||'');
let renderer,camera,current,ready=false,dirty=true,tilesDirty=true,lastTiles=0,yaw=0,pitch=.23;
let drag=null,tween=null,boxMode=false,points=[],selection=null,saved=[],toastTimer,transitioning=false;
const rooms=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
let travelPhase='idle',dressingPreparation;
let outfitEditor,editorOpen=false,editorLoading=false;
const entrance=createEntrance(()=>{ready=true;dirty=true;setTimeout(()=>{if(saved.length)warmDressing().catch(()=>{});},2300);});
async function prepareArrivalView(){
 const deadline=performance.now()+30000;
 while(performance.now()<deadline){
  current.panorama.update(camera,innerHeight,renderer.getPixelRatio());
  const state=current.panorama.status;
  if(state.missing===0&&state.inflight===0){
   tilesDirty=false;renderer.render(current.scene,camera);dirty=false;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   if(!tilesDirty)return;
  }
  tilesDirty=false;
  await new Promise(resolve=>setTimeout(resolve,80));
 }
 throw new Error('入窟终点高清纹理尚未就绪');
}
function announce(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200);}
function save(item){saveItem(item).catch(()=>announce('本次纹样仍可使用，但浏览器未能保存；刷新后可能丢失。'));}
function renderCollection(){
 const list=$('#collection');list.replaceChildren();$('#export').disabled=!saved.length||transitioning||current?.id==='dressing';
 if(!saved.length){list.innerHTML=`<div class="empty"><span class="empty-flower">${lotus}</span><h2>拾一纹，留一念</h2><p>点击下方「框选纹样」<br>拖动框住壁画图案</p><small>确认后收入手记</small></div>`;return;}
 for(const item of saved){
  const card=document.createElement('article');card.className='motif-card';card.dataset.id=item.id;
  const sample=document.createElement('div');sample.className='specimen';const img=new Image();img.src=item.thumbnail;img.alt=item.name;sample.append(img);
  const details=document.createElement('div');details.className='specimen-details';const title=document.createElement('input');title.className='motif-name';title.value=item.name;title.maxLength=24;title.setAttribute('aria-label','纹样名称');
  title.onchange=()=>{item.name=title.value.trim()||'采集纹样';title.value=item.name;img.alt=item.name;save(item);};
  const sub=document.createElement('small');sub.textContent='洞窟 · 框选采集';
  const note=document.createElement('button');note.className='note-toggle';note.innerHTML=pencil+'<span>添加备注</span>';note.setAttribute('aria-expanded','false');
  const area=document.createElement('textarea');area.hidden=true;area.maxLength=300;area.value=item.note;area.placeholder='记录纹样的色彩、形态…';area.setAttribute('aria-label','纹样备注');
  note.querySelector('span').textContent=item.note?'编辑备注':'添加备注';note.onclick=()=>{area.hidden=!area.hidden;note.setAttribute('aria-expanded',String(!area.hidden));if(!area.hidden)area.focus();};
  area.oninput=()=>{item.note=area.value;note.querySelector('span').textContent=item.note?'编辑备注':'添加备注';save(item);};
  const del=document.createElement('button');del.className='remove';del.innerHTML=close;del.setAttribute('aria-label','移除'+item.name);del.onclick=()=>{saved=saved.filter(x=>x.id!==item.id);removeItem(item.id).catch(()=>announce('删除未能保存，请重试'));renderCollection();};
  details.append(title,sub,note);card.append(sample,details,del,area);list.append(card);
 }
}
function updateCamera(){
 if(!current)return;const o=current.origin;camera.position.copy(o);camera.lookAt(o.clone().add(new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch))));camera.updateMatrixWorld();dirty=true;tilesDirty=true;
 const a=Math.atan2(Math.sin(yaw),Math.cos(yaw));const wall=Math.abs(a)<.6?'front':a<0?'left':'right';
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===wall));
}
function goto(y,p=.18){if(!ready||selection||boxMode)return;const delta=Math.atan2(Math.sin(y-yaw),Math.cos(y-yaw));tween={start:performance.now(),y0:yaw,y1:yaw+delta,p0:pitch,p1:p};if(reduced.matches){yaw+=delta;pitch=p;tween=null;updateCamera();}}
function resize(){if(!renderer)return;if(points.length||selection){clearSelection();announce('窗口尺寸已改变，请重新框选');}renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(8294400/(innerWidth*innerHeight))));renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;if(current&&(entrance.state.phase!=='inside'||transitioning))camera.fov=arrivalFov();camera.updateProjectionMatrix();$('#outlines').setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);dirty=true;tilesDirty=true;}
function drawPath(closed=false){paths.replaceChildren();if(!points.length)return;const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',points.map((p,i)=>(i?'L':'M')+p.join(',')).join(' ')+(closed?' Z':''));path.setAttribute('class','selection-line');path.setAttribute('fill',closed?'#eed8a61c':'none');paths.append(path);}
function clearSelection(){points=[];selection=null;paths.replaceChildren();$('#selection-actions').hidden=true;drag=null;canvas.classList.remove('dragging');}
function setBoxMode(value){if(!ready||current.id!=='cave')return;clearSelection();boxMode=value;tween=null;canvas.classList.toggle('box-selecting',value);$('#discover').setAttribute('aria-pressed',String(value));$('#box-guide').hidden=!value;$('#paper').classList.toggle('selecting-muted',value);if(value)announce('按住并拖动鼠标，框住图案后松开');}
function updateRectangle(x1,y1,x2,y2){
 const x=Math.max(0,Math.min(innerWidth,Math.min(x1,x2))),y=Math.max(0,Math.min(innerHeight,Math.min(y1,y2)));
 const right=Math.max(0,Math.min(innerWidth,Math.max(x1,x2))),bottom=Math.max(0,Math.min(innerHeight,Math.max(y1,y2)));
 points=[[x,y],[right,y],[right,bottom],[x,bottom]];drawPath(true);
}
function finishSelection(){
 const [x,y]=points[0],[right,bottom]=points[2];
 const w=right-x,h=bottom-y;
 if(w<24||h<24){clearSelection();announce('框选范围太小，请重新框选');return;}
 selection={x,y,w,h};drawPath(true);$('#selection-actions').hidden=false;$('#confirm-selection').focus({preventScroll:true});
}
async function collect(){
 if(!selection)return;const selectedRegion=selection,button=$('#confirm-selection');button.disabled=true;button.textContent='正在读取高清纹样…';
 current.panorama.update(camera,innerHeight,renderer.getPixelRatio());const deadline=performance.now()+10000;
 while(current.panorama.status.inflight+current.panorama.status.queued>0&&performance.now()<deadline&&selection===selectedRegion)await new Promise(resolve=>setTimeout(resolve,80));
 button.disabled=false;button.textContent='收入手记';
 if(selection!==selectedRegion)return;
 if(current.panorama.status.missing){announce('高清纹理尚未加载完整，请稍后再次确认');return;}
 const {x,y,w,h}=selection;renderer.render(current.scene,camera);
 const out=document.createElement('canvas'),scale=Math.min(768/Math.max(w,h),renderer.getPixelRatio());out.width=Math.ceil(w*scale);out.height=Math.ceil(h*scale);const ctx=out.getContext('2d');ctx.scale(scale,scale);ctx.translate(-x,-y);ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.clip('evenodd');ctx.drawImage(canvas,0,0,innerWidth,innerHeight);
 const item={id:crypto.randomUUID(),name:'采集纹样 '+String(saved.length+1).padStart(2,'0'),note:'',thumbnail:out.toDataURL('image/png'),created:Date.now(),source:{scene:current.manifest.source,revision:current.manifest.sourceSha256||null,yaw,pitch,fov:camera.fov,aspect:camera.aspect,polygon:points.map(([x,y])=>[x/innerWidth,y/innerHeight])}};
 saved.push(item);save(item);setBoxMode(false);renderCollection();$('#paper').classList.remove('collapsed');$('#fold').setAttribute('aria-expanded','true');announce('已收入纹样手记 · 可修改名称和备注');warmDressing().catch(()=>{});
}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0||!ready||selection||drag)return;tween=null;canvas.focus();drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,moved:false};canvas.setPointerCapture(e.pointerId);if(boxMode)updateRectangle(e.clientX,e.clientY,e.clientX,e.clientY);});
canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6)drag.moved=true;if(boxMode)updateRectangle(drag.x,drag.y,e.clientX,e.clientY);else if(drag.moved){canvas.classList.add('dragging');yaw=drag.yaw-(e.clientX-drag.x)*.0035;pitch=THREE.MathUtils.clamp(drag.pitch+(e.clientY-drag.y)*.0035,-1.48,1.48);updateCamera();}});
canvas.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;if(boxMode)updateRectangle(drag.x,drag.y,e.clientX,e.clientY);drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);canvas.classList.remove('dragging');if(boxMode)finishSelection();});
function cancelDrag(){if(drag){clearSelection();announce('操作已取消');}}
canvas.addEventListener('pointercancel',cancelDrag);window.addEventListener('blur',cancelDrag);
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!ready||boxMode)return;camera.fov=THREE.MathUtils.clamp(camera.fov+e.deltaY*.025,48,82);camera.updateProjectionMatrix();tilesDirty=true;dirty=true;},{passive:false});
canvas.addEventListener('keydown',e=>{if(!ready||boxMode)return;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','+','-'].includes(e.key))return;e.preventDefault();tween=null;if(e.key==='ArrowLeft')yaw-=.09;if(e.key==='ArrowRight')yaw+=.09;if(e.key==='ArrowUp')pitch=Math.min(1.48,pitch+.07);if(e.key==='ArrowDown')pitch=Math.max(-1.48,pitch-.07);if(e.key==='Home'){yaw=current.manifest.arrival.yaw;pitch=current.manifest.arrival.pitch;}if(e.key==='+')camera.fov=Math.max(48,camera.fov-5);if(e.key==='-')camera.fov=Math.min(82,camera.fov+5);camera.updateProjectionMatrix();updateCamera();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&boxMode)setBoxMode(false);});
$('#discover').onclick=()=>setBoxMode(!boxMode);$('#confirm-selection').onclick=collect;$('#redraw-selection').onclick=()=>{clearSelection();canvas.focus();};$('#cancel-selection').onclick=()=>setBoxMode(false);
$('#fold').onclick=()=>{const collapsed=$('#paper').classList.toggle('collapsed');$('#fold').setAttribute('aria-expanded',String(!collapsed));$('#fold').setAttribute('aria-label',collapsed?'展开纹样手记':'收起纹样手记');};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>goto({front:0,left:-Math.PI/2,right:Math.PI/2}[b.dataset.view]));
$('#fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#experience').requestFullscreen();}catch{announce('请使用浏览器全屏功能');}};
$('#retry').onclick=()=>location.reload();window.addEventListener('resize',resize);
async function loadRoom(id){
 if(rooms.has(id))return rooms.get(id);const base=id==='cave'?'/panorama-v50':'/dressing-v53';const response=await fetch(base+'/faces.json');if(!response.ok)throw new Error('全景加载失败');const manifest=await response.json(),scene=new THREE.Scene(),origin=new THREE.Vector3(...manifest.position);scene.background=new THREE.Color('#26211c');
 const panorama=await createPanorama(scene,renderer,origin,manifest,()=>{dirty=true;},base);const room={id,base,manifest,scene,origin,panorama};rooms.set(id,room);return room;
}
function activate(room){if(current&&current!==room)current.panorama.suspend();current=room;const a=room.manifest.arrival;setArrivalCamera(a);yaw=a.yaw;pitch=a.pitch;camera.fov=arrivalFov();camera.updateProjectionMatrix();updateCamera();current.panorama.update(camera,innerHeight,renderer.getPixelRatio());renderer.render(current.scene,camera);}
async function travel(){
 if(!ready||transitioning||!saved.length||current.id==='dressing')return;
 if(boxMode)setBoxMode(false);transitioning=true;ready=false;tween=null;drag=null;travelPhase='preparing';renderCollection();
 const label=$('#export>span:last-child'),experience=$('#experience');label.textContent='正在准备…';$('#export').setAttribute('aria-busy','true');
 const controls=[canvas,$('#paper'),$('.views'),$('.tools')];controls.forEach(el=>el.inert=true);
 try{
  const room=await warmDressing();
  if(!reduced.matches)await prepareTravelFilm($('#travel-film'));
  await prepareRoomView(room);
  travelPhase='playing';experience.classList.add('traveling');
  await playRoomTransition(async()=>{activate(room);await prepareArrivalView();});
  $('.views').hidden=true;$('#discover').hidden=true;$('#return-cave').hidden=false;$('#room-label').hidden=false;travelPhase='complete';
 }catch(error){
  console.error(error);travelPhase='error';
  if(current.id!=='cave')activate(rooms.get('cave'));
  announce('试衣间加载未完成，纹样已保留，请再次点击生成服饰。');
 }finally{
  if(experience.classList.contains('traveling')){experience.classList.remove('traveling');experience.classList.add('travel-restoring');setTimeout(()=>experience.classList.remove('travel-restoring'),400);}
  transitioning=false;ready=true;controls.forEach(el=>el.inert=false);label.textContent='生成服饰';$('#export').removeAttribute('aria-busy');renderCollection();canvas.focus({preventScroll:true});
 }
}
function warmDressing(){
 // Start after a motif is collected (or a saved notebook is restored), so the
 // expensive media usually arrives while the user is still choosing patterns.
 if(!dressingPreparation)dressingPreparation=Promise.all([loadRoom('dressing'),reduced.matches?Promise.resolve():prepareTravelFilm($('#travel-film'))]).then(async([room])=>{await prepareRoomView(room);return room;}).catch(error=>{dressingPreparation=null;throw error;});
 return dressingPreparation;
}
async function prepareRoomView(room){
 const view=camera.clone(),a=room.manifest.arrival,deadline=performance.now()+30000;
 view.position.copy(room.origin);view.up.set(0,0,1);view.lookAt(room.origin.clone().add(new THREE.Vector3(Math.sin(a.yaw)*Math.cos(a.pitch),Math.cos(a.yaw)*Math.cos(a.pitch),Math.sin(a.pitch))));view.updateMatrixWorld();
 while(performance.now()<deadline){
  view.aspect=innerWidth/innerHeight;view.fov=2*Math.atan((a.sensor_width/(2*a.lens))/Math.max(view.aspect,a.film_aspect))*180/Math.PI;view.updateProjectionMatrix();
  room.panorama.update(view,innerHeight,renderer.getPixelRatio());const state=room.panorama.status;
  if(!state.missing&&!state.inflight)return;
  await new Promise(resolve=>setTimeout(resolve,80));
 }
 throw new Error('试衣间高清终点尚未就绪');
}
$('#export').onclick=travel;
$('#room-label').onclick=async()=>{
 if(!ready||transitioning||current.id!=='dressing'||editorOpen||editorLoading)return;
 const trigger=$('#room-label');editorLoading=true;trigger.disabled=true;
 try{
  if(!outfitEditor){
   const {createOutfitEditor}=await import('./outfit-editor.js');
   outfitEditor=createOutfitEditor({mount:$('#experience'),onClearMotifs:()=>{
    saved=[];
    renderCollection();
    clearItems().catch(()=>announce('手记已清空，但浏览器未能更新本地存储。'));
   },onClose:()=>{
    editorOpen=false;ready=true;$('#experience').classList.remove('editing-outfit');
    [...$('#experience').children].forEach(el=>el.inert=false);
    dirty=true;trigger.focus({preventScroll:true});
   }});
  }
  editorOpen=true;ready=false;tween=null;drag=null;canvas.classList.remove('dragging');
  $('#experience').classList.add('editing-outfit');
  [...$('#experience').children].forEach(el=>el.inert=el!==outfitEditor.element);
  outfitEditor.open(saved);
 }catch(error){console.error(error);announce('编辑界面未能打开，请重试。');}
 finally{editorLoading=false;trigger.disabled=false;}
};
$('#return-cave').onclick=()=>{activate(rooms.get('cave'));document.querySelector('.views').hidden=false;$('#discover').hidden=false;$('#return-cave').hidden=true;$('#room-label').hidden=true;renderCollection();announce('已返回窟心，手记仍保留');};
function animate(t){requestAnimationFrame(animate);if(!current||!renderer||editorOpen)return;if(ready&&tween){let k=Math.min(1,(t-tween.start)/650);k=k*k*(3-2*k);yaw=tween.y0+(tween.y1-tween.y0)*k;pitch=tween.p0+(tween.p1-tween.p0)*k;updateCamera();if(k===1)tween=null;}if(tilesDirty&&t-lastTiles>120){current.panorama.update(camera,innerHeight,renderer.getPixelRatio());tilesDirty=false;lastTiles=t;}if(dirty){renderer.render(current.scene,camera);dirty=false;}}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;$('#loading').hidden=false;$('#load-status').textContent='图形连接中断，请重新载入；重新载入后手记将清空。';$('#retry').hidden=false;});
async function init(){try{
 try{saved=(await readItems()).sort((a,b)=>a.created-b.created);}catch{announce('浏览器未开放本地保存，本次手记将临时保留');}renderCollection();
 renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,.05,500);camera.up.set(0,0,1);resize();activate(await loadRoom('cave'));
 $('#load-status').textContent='';await prepareArrivalView();$('#loading').hidden=true;await entrance.show();
 window.__cave={get assets(){return {base:current.base,source:current.manifest.source,sourceSha256:current.manifest.sourceSha256||null};},get entrance(){return entrance.state;},get travel(){return {phase:travelPhase,transitioning,ready};},get selected(){return structuredClone(saved);},get view(){return {room:current.id,yaw,pitch,fov:camera.fov,position:camera.position.toArray()};},get panorama(){return {...current.panorama.status,pixelRatio:renderer.getPixelRatio()};},get drawing(){return {mode:boxMode?'rectangle':null,points:points.length,selection};}};
 }catch(error){console.error(error);$('#loading').hidden=false;$('#load-status').textContent='全景加载失败，请重新载入';$('#retry').hidden=false;}}
renderCollection();init();requestAnimationFrame(animate);

setupNotebookReader(() => saved);
