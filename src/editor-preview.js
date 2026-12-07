import {asset,COLORS} from './editor-data.js';
const images=new Map();
function loadImage(src){
 if(!images.has(src))images.set(src,new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>{images.delete(src);reject(new Error('预览图加载失败，请重试'));};img.src=src;
 }));
 return images.get(src);
}
const rgb=hex=>hex.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16));
export function createPreview(canvas){
 let version=0;
 return async function render(product,options,motif){
  const ticket=++version;
  const [image,pattern]=await Promise.all([loadImage(asset(product.id)),motif?loadImage(motif.thumbnail):null]);
  if(ticket!==version)return false;
  const w=680,h=product.group==='clothing'?1020:680;
  const layer=document.createElement('canvas');layer.width=w;layer.height=h;
  const ctx=layer.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h),d=pixels.data;
  const chosen=COLORS[product.group].find(c=>c.id===options.color);
  const recolor=options.color!=='original'&&options.color!==(product.group==='clothing'?'red':'original');
  if(recolor&&chosen){
   const target=rgb(chosen.hex),base=product.group==='clothing'?[145,78,57]:[171,137,74];
   for(let i=0;i<d.length;i+=4){
    if(d[i+3]<10)continue;
    const r=d[i],g=d[i+1],b=d[i+2];
    const colored=product.group==='clothing'?r>g*1.22&&g>b*1.08:(product.id==='hat'||product.id==='jade'||r>g*1.06&&g>b*1.15);
    if(!colored)continue;
    const light=(r*.3+g*.59+b*.11)/(base[0]*.3+base[1]*.59+base[2]*.11);
    for(let k=0;k<3;k++)d[i+k]=Math.min(255,target[k]*light);
   }
   ctx.putImageData(pixels,0,0);
  }
  if(pattern){
   const decoration=document.createElement('canvas');decoration.width=w;decoration.height=h;
   const dc=decoration.getContext('2d'),size=w*(product.group==='clothing'?.19:.24)*(options.scaleByPosition?.[options.position]??1);
   let points;
   if(product.group==='clothing')points=options.position==='前襟'?[[.49,.36]]:options.position==='衣缘'?[[.3,.57],[.7,.57],[.32,.72],[.68,.72]]:[[.35,.83],[.5,.87],[.65,.83]];
   else points=options.position==='边缘'?[[.36,.67],[.62,.67]]:options.position==='中心'?[[.5,.5]]:[[.53,.3]];
   dc.globalAlpha=.78;
   for(const [x,y] of points)dc.drawImage(pattern,x*w-size/2,y*h-size/2,size,size);
   dc.globalAlpha=1;dc.globalCompositeOperation='destination-in';dc.drawImage(image,0,0,w,h);
   ctx.globalCompositeOperation='multiply';ctx.drawImage(decoration,0,0);ctx.globalCompositeOperation='source-over';
  }
  if(ticket!==version)return false;
  canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(layer,0,0);
  canvas.setAttribute('aria-label',`${product.name}，${chosen?.name||'原色'}${motif?'，'+motif.name:''}，正面平面预览`);
  return true;
 };
}
