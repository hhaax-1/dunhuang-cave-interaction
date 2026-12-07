import './arrival-ui.css';

// Reveal the existing UI without scaling its paper texture or typography.
export async function revealArrivalUI(experience, controls){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const unlock=()=>controls.forEach(el=>el.inert=false);
 if(reduced.matches){experience.classList.remove('entering');unlock();return;}
 experience.classList.add('ui-arriving');
 experience.classList.remove('entering');
 const animations=experience.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('arrival-'));
 const finish=()=>{if(reduced.matches)animations.forEach(a=>a.finish());};
 reduced.addEventListener('change',finish);
 try{await Promise.allSettled(animations.map(a=>a.finished));}
 finally{
  reduced.removeEventListener('change',finish);
  experience.classList.remove('ui-arriving');
  unlock();
 }
}
