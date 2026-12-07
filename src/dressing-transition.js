import './dressing-transition.css';

export function prepareTravelFilm(video){
 if(video.readyState>=3)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const done=error=>{clearTimeout(timer);video.removeEventListener('canplaythrough',ready);video.removeEventListener('error',fail);error?reject(error):resolve();};
  const ready=()=>done(),fail=()=>done(new Error('试衣间镜头加载失败'));
  const timer=setTimeout(()=>done(video.readyState>=3?null:new Error('试衣间镜头加载超时')),20000);
  video.addEventListener('canplaythrough',ready,{once:true});video.addEventListener('error',fail,{once:true});
  video.preload='auto';video.load();
 });
}

// Cover the old room before moving to a different eye position. The destination
// panorama is rendered under the film and revealed only in its stationary hold.
export async function playRoomTransition(onCovered){
 const layer=document.querySelector('#travel'),video=document.querySelector('#travel-film');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 if(reduced.matches){await onCovered();return;}
 layer.hidden=false;layer.classList.add('cinematic');layer.style.background='#17110c';video.hidden=true;
 const darken=layer.animate([{opacity:0},{opacity:1}],{duration:320,easing:'ease-in-out',fill:'both'});
 try{
  await darken.finished;await onCovered();
  video.currentTime=0;video.muted=true;video.style.opacity='0';video.hidden=false;
  await new Promise(resolve=>{
   let raf=0,stall=0,finished=false,reveal;
   const done=()=>{
    if(finished)return;finished=true;cancelAnimationFrame(raf);clearTimeout(stall);video.pause();reveal?.cancel();
    video.removeEventListener('ended',done);video.removeEventListener('error',done);video.removeEventListener('waiting',waiting);video.removeEventListener('playing',playing);reduced.removeEventListener('change',motionChanged);resolve();
   };
   const waiting=()=>{clearTimeout(stall);stall=setTimeout(done,4000);};
   const playing=()=>clearTimeout(stall);
   const motionChanged=()=>{if(reduced.matches)done();};
   const tick=()=>{
    if(finished)return;
    const end=Number.isFinite(video.duration)?video.duration:64/24;
    video.style.opacity=String(1-Math.max(0,Math.min(1,(video.currentTime-(end-.16))/.16)));
    raf=requestAnimationFrame(tick);
   };
   video.addEventListener('ended',done);video.addEventListener('error',done);video.addEventListener('waiting',waiting);video.addEventListener('playing',playing);reduced.addEventListener('change',motionChanged);
   // Start timeout also covers a play() promise that never settles.
   waiting();
   video.play().then(async()=>{
    if(finished)return;
    playing();reveal=video.animate([{opacity:0},{opacity:1}],{duration:120,fill:'both'});
    await reveal.finished.catch(()=>{});if(finished)return;
    video.style.opacity='1';reveal.cancel();layer.style.background='transparent';tick();
   }).catch(done);
  });
 }finally{
  video.pause();video.hidden=true;video.style.opacity='1';darken.cancel();layer.hidden=true;layer.classList.remove('cinematic');layer.style.background='';
 }
}
