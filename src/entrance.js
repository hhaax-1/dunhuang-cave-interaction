import {revealArrivalUI} from './arrival-ui.js';
// The film and cubemap share the same physical camera endpoint in the current exported scene.
let optics={lens:14,sensor_width:36,film_aspect:16/9};
export const setArrivalCamera=data=>{if(data)optics=data;};
export const arrivalFov=()=>2*Math.atan((optics.sensor_width/(2*optics.lens))/Math.max(innerWidth/innerHeight,optics.film_aspect))*180/Math.PI;
export function createEntrance(onArrive){
 const layer=document.querySelector('#entrance'),video=document.querySelector('#entrance-film');
 const start=document.querySelector('#enter-cave');
 const status=document.querySelector('#entry-status');
 const controls=[...document.querySelectorAll('#cave,#paper,.views,.tools,#catalog')];
 let phase='loading',failed=false,raf=0,started=0,elapsed=0,stall=0;
 document.querySelector('#experience').classList.add('entering');
 controls.forEach(el=>el.inert=true);
 const loaded=new Promise(resolve=>{
  let timer;
  const settle=()=>{clearTimeout(timer);video.removeEventListener('canplaythrough',settle);resolve();};
  video.addEventListener('canplaythrough',settle,{once:true});
  video.addEventListener('error',()=>{failed=true;settle();if(phase==='playing')arrive('error');});
  timer=setTimeout(()=>{failed=video.readyState<3;settle();},15000);
  video.load();
 });
 function arrive(reason='complete'){
  if(phase==='inside')return;
  elapsed=started?performance.now()-started:0;phase='inside';cancelAnimationFrame(raf);clearTimeout(stall);video.pause();
  layer.hidden=true;
  onArrive(reason);
  revealArrivalUI(document.querySelector('#experience'),controls).then(()=>document.querySelector('#cave').focus({preventScroll:true}));
 }
 function tick(){
  if(phase!=='playing')return;
  const t=video.currentTime;
  // Blend only during the final stationary hold, after reaching the cave center.
  // The full-resolution panorama has already been painted behind the video.
  const duration=Number.isFinite(video.duration)?video.duration:12;
  layer.style.setProperty('--entry-progress',Math.min(1,t/duration));
  video.style.opacity=String(1-Math.max(0,Math.min(1,(t-(duration-.12))/.12)));
  raf=requestAnimationFrame(tick);
 }
 async function begin(){
  if(phase!=='waiting')return;
  if(failed||matchMedia('(prefers-reduced-motion: reduce)').matches){arrive(failed?'unavailable':'reduced-motion');return;}
  phase='playing';layer.classList.add('playing');start.disabled=true;
  try{await video.play();started=performance.now();tick();}
  catch{arrive('unavailable');}
 }
 video.addEventListener('ended',()=>arrive());
 video.addEventListener('waiting',()=>{clearTimeout(stall);stall=setTimeout(()=>{if(phase==='playing')arrive('stalled');},5000);});
 video.addEventListener('playing',()=>clearTimeout(stall));
 layer.addEventListener('click',()=>begin());
 return {
  async show(){await loaded;phase='waiting';layer.hidden=false;start.hidden=true;status.textContent='正在步入洞窟…';video.muted=true;await begin();},
  get state(){const q=video.getVideoPlaybackQuality?.();return {phase,duration:video.duration,currentTime:video.currentTime,elapsed,failed,width:video.videoWidth,height:video.videoHeight,quality:q?{total:q.totalVideoFrames,dropped:q.droppedVideoFrames,corrupted:q.corruptedVideoFrames}:null};}
 };
}

