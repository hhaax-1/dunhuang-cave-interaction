import * as THREE from 'three';
import {modelAsset} from './editor-data.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export function createModelPreview(canvas){
 const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.9;
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,100);
 scene.add(new THREE.HemisphereLight(0xfff5e6,0x646c78,1.3));
 for(const [pos,color,intensity]of [[[3,4,5],0xffedda,2],[[-3,2,3],0xe3efff,.9],[[1,3,-3],0xfff0d8,1.3]]){const light=new THREE.DirectionalLight(color,intensity);light.position.set(...pos);scene.add(light);}
 const pivot=new THREE.Group();scene.add(pivot);const loader=new GLTFLoader(),cache=new Map();
 function free(object){object.traverse(n=>{if(n.isMesh){n.geometry.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material]){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}}});}
 let active=null,visible=false,request=0,yaw=0,zoom=1,drag=null,frame=0,radius=1;
 function draw(){frame=0;if(!visible||!active)return;const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return;
  renderer.setSize(width,height,false);const aspect=width/height,size=active.userData.size;
  const half=Math.max(size.y,Math.hypot(size.x,size.z)/aspect)*.56/zoom;
  camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;
  camera.position.set(0,0,radius*5);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
  pivot.rotation.y=yaw;renderer.render(scene,camera);
 }
 function invalidate(){if(!frame)frame=requestAnimationFrame(draw);}
 function angle(value){yaw=value;const degrees=THREE.MathUtils.euclideanModulo(Math.round(yaw*180/Math.PI),360);canvas.dataset.yaw=String(yaw);canvas.setAttribute('aria-valuenow',String(degrees));canvas.setAttribute('aria-valuetext',`${degrees}°，可连续水平旋转`);invalidate();}
 const observer=new ResizeObserver(invalidate);observer.observe(canvas);
 canvas.style.touchAction='pan-y';canvas.tabIndex=0;canvas.setAttribute('role','slider');canvas.setAttribute('aria-label','模型360度水平旋转，左右方向键调整，Home 回到正面');canvas.setAttribute('aria-valuemin','0');canvas.setAttribute('aria-valuemax','360');
 canvas.addEventListener('pointerdown',e=>{if(!visible||!active||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,yaw};canvas.setPointerCapture(e.pointerId);canvas.classList.add('rotating');});
 canvas.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)angle(drag.yaw+(e.clientX-drag.x)/Math.max(250,canvas.clientWidth)*Math.PI);});
 function release(e){if(drag?.id!==e.pointerId)return;drag=null;canvas.classList.remove('rotating');if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}
 canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',()=>{drag=null;canvas.classList.remove('rotating');});
 canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;e.preventDefault();angle(e.key==='Home'?0:yaw+(e.key==='ArrowRight'?1:-1)*Math.PI/18);});
 async function showAsset(id,url){const ticket=++request;visible=true;canvas.hidden=false;
   if(active?.userData.product===id){invalidate();return true;}
   pivot.clear();active=null;
   if(!cache.has(id))cache.set(id,loader.loadAsync(url).then(gltf=>{
    const object=new THREE.Group();object.add(gltf.scene);
    if(id==='zan-male')gltf.scene.rotation.x=Math.PI/2;
    if(id==='chai')object.rotation.z=Math.PI/2;
    const box=new THREE.Box3().setFromObject(object),center=box.getCenter(new THREE.Vector3());
    object.position.sub(center);object.userData.size=box.getSize(new THREE.Vector3());object.userData.radius=object.userData.size.length()/2;object.userData.product=id;
    object.traverse(o=>{if(o.isMesh){o.frustumCulled=false;for(const m of Array.isArray(o.material)?o.material:[o.material]){m.userData.originalColor=m.color.clone();if(m.map)m.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}}});
    return object;
   }).catch(e=>{cache.delete(id);throw e;}));
   const object=await cache.get(id);if(ticket!==request)return false;
   active=object;radius=object.userData.radius;pivot.add(active);
   const current=cache.get(id);cache.delete(id);cache.set(id,current);
   while(cache.size>2){const [key,pending]=cache.entries().next().value;cache.delete(key);pending.then(old=>{if(old!==active&&!cache.has(key))free(old);}).catch(()=>{});}
   angle(0);draw();return true;
 }
 return {
  show(id){return showAsset(id,modelAsset(id));},
  showGenerated(url){return showAsset(url,url);},
  tint(hex=null){active?.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){m.color.copy(m.userData.originalColor);if(hex)m.color.multiply(new THREE.Color(hex));}});invalidate();},
  hide(){request++;visible=false;canvas.hidden=true;drag=null;},
  setZoom(value){zoom=value;invalidate();},reset(){angle(0);},
  capture(){
   draw();
   const image=document.createElement('canvas');image.width=canvas.width;image.height=canvas.height;
   const context=image.getContext('2d');context.fillStyle='#ded9d0';context.fillRect(0,0,image.width,image.height);
   context.drawImage(canvas,0,0);
   return image.toDataURL('image/png');
  },
  setAngle:angle,
  setWireframe(value){active?.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])m.wireframe=value;});invalidate();},
  get stats(){return {yaw,triangles:renderer.info.render.triangles,id:active?.userData.product};},
  dispose(){observer.disconnect();cancelAnimationFrame(frame);renderer.dispose();cache.forEach(async p=>{const o=await p;o.traverse(n=>{if(n.isMesh){n.geometry.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material]){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}}});});}
 };
}
