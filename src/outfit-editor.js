import {PRODUCTS,COLORS,POSITIONS,asset,defaultOptions,selectedProduct,readDraft} from './editor-data.js';
import {createPreview} from './editor-preview.js';
import checkMark from './check-mark.svg?raw';
import './outfit-editor.css';
import './editor-typography.css';

export function createOutfitEditor({mount,onClose,onClearMotifs}){
 const root=document.createElement('section');root.id='outfit-editor';root.hidden=true;root.setAttribute('aria-labelledby','editor-title');
 root.innerHTML=`
  <header class="editor-header">
   <div class="editor-heading"><button type="button" id="editor-back"><span aria-hidden="true">←</span> 返回试衣间</button><h1 id="editor-title">编辑服饰</h1></div>
   <nav class="editor-main-tabs" aria-label="编辑类别"><button type="button" data-group="clothing" aria-pressed="true">服饰</button><button type="button" data-group="accessories" aria-pressed="false">首饰</button></nav>
  </header>
  <div class="editor-workspace">
   <aside class="editor-catalog" aria-label="选择款式">
    <h2>选择款式</h2>
    <div class="editor-genders" role="group" aria-label="服饰分类"><button type="button" data-gender="female">女士</button><button type="button" data-gender="male">男士</button></div>
    <div class="editor-accessory-tabs" role="group" aria-label="首饰分类"></div>
    <div class="editor-products" role="group" aria-label="款式列表"></div>
    <div class="editor-product-caption"><h3></h3><p></p></div>
    <p class="editor-catalog-note">款式灵感 · 敦煌服饰</p>
   </aside>
   <div class="editor-stage" aria-label="搭配预览">
    <div class="editor-object"><canvas id="editor-canvas" role="img" aria-label="服饰正面效果预览"></canvas></div>
    <div class="editor-ai-result" hidden><div class="editor-ai-result-head"><span id="editor-ai-stage">即梦设计图 · 请确认</span><button type="button" id="editor-ai-close" aria-label="返回编辑">×</button></div><img alt="即梦生成的服饰设计效果图"><div class="editor-ai-result-actions"><button type="button" id="editor-ai-3d">生成3D</button></div></div>
    <div class="editor-preview-message" role="status" hidden><p></p><button type="button" id="editor-retry" hidden>重新加载</button></div>
    <div class="editor-preview-toolbar"><button type="button" id="editor-original-model" hidden>返回原模型</button><span>水平拖动 · 360°</span><div role="group" aria-label="预览缩放"><button type="button" id="editor-zoom-out" aria-label="缩小预览">−</button><button type="button" id="editor-zoom-reset" aria-label="重置缩放">100%</button><button type="button" id="editor-zoom-in" aria-label="放大预览">＋</button></div></div>
   </div>
   <aside class="editor-settings" aria-label="纹样与配色">
    <h2>纹样与配色</h2>
    <section class="editor-setting"><div class="editor-section-title"><h3>采集纹样</h3><button type="button" id="editor-clear-motif">清除</button></div><p class="editor-motif-context"></p><div class="editor-motifs" role="group" aria-label="为当前位置选择采集纹样，可多选"></div><p class="editor-empty-motifs" hidden>回到洞窟框选纹样，<br>即可在这里选择使用。</p></section>
    <section class="editor-setting"><h3>纹样位置</h3><div class="editor-positions" role="group" aria-label="纹样位置"></div><label class="editor-scale" for="editor-scale">纹样大小 <input id="editor-scale" type="range" min="45" max="180" step="5"><output for="editor-scale"></output></label></section>
    <section class="editor-setting"><h3 id="editor-color-heading">服饰配色</h3><div class="editor-colors" role="group" aria-labelledby="editor-color-heading"></div></section>
    <form class="editor-prompt"><label for="editor-prompt-input">描述修改</label><div class="editor-input-wrap"><textarea id="editor-prompt-input" maxlength="300" rows="3" placeholder="例如：改成石青色，纹样小一点" aria-describedby="editor-prompt-help"></textarea><button type="submit" id="editor-send">发送</button></div><p id="editor-prompt-help">生成设计图后，将转换为可旋转的 3D 模型</p></form>
    <div class="editor-feedback" role="status" aria-live="polite"><span></span><button type="button" id="editor-undo" hidden>撤销</button></div>
    <details class="editor-history" hidden><summary>修改记录</summary><ol></ol></details>
    <button type="button" id="editor-confirm">确认搭配</button>
   </aside>
  </div>`;
 mount.append(root);
 const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
 let state=readDraft(),motifs=[],zoom=1,previous=null,open=false,paintId=0,previewReady=false,aiRequest=0,generatedModel=null,pendingDesign=null,generating=false;
 const lastDesignByProduct=new Map();
 const templateProducts=new Set(['hat','paofu','guanfu','quju','ruqun']);
 const draw=createPreview($('#editor-canvas'));
 let modelViewer,modelModule;const isModel=()=>true;
 const modelCanvas=document.createElement('canvas');modelCanvas.id='editor-model-canvas';modelCanvas.hidden=true;$('.editor-object').append(modelCanvas);
 const resetModel=button('回到正面',{'id':'editor-model-reset'});resetModel.hidden=true;$('.editor-preview-toolbar').prepend(resetModel);resetModel.onclick=()=>modelViewer?.reset();
 const options=()=>{const p=selectedProduct(state);return state.options[p.id]??=({...defaultOptions(p.group),...(p.gender==='male'?{color:'original'}:{})});};
 const assignedIds=(position=options().position)=>options().motifIdsByPosition[position]??=[];
 const selectedAssignments=()=>POSITIONS[state.group].flatMap(position=>assignedIds(position).map(id=>({item:motifs.find(m=>m.id===id),position})).filter(entry=>entry.item));
 const motif=()=>motifs.find(m=>m.id===assignedIds()[0]);
 function feedback(message,error=false,undo=false){$('.editor-feedback span').textContent=message;$('.editor-feedback').classList.toggle('is-error',error);$('#editor-undo').hidden=!undo;}
 function remember(){previous=structuredClone(state);}
 function mutate(fn){if(generating){feedback('正在生成，请完成后再修改搭配。');return;}remember();fn();generatedModel=null;pendingDesign=null;feedback('预览已更新。',false,true);render();}
 function button(label,attrs={}){const b=document.createElement('button');b.type='button';b.textContent=label;for(const [k,v]of Object.entries(attrs))b.setAttribute(k,v);return b;}
 function productButtons(){
  const p=selectedProduct(state),list=$('.editor-products');list.replaceChildren();
  const products=state.group==='clothing'?PRODUCTS.filter(i=>i.gender===state.gender):PRODUCTS.filter(i=>i.group==='accessories');
  for(const item of products){
   const b=button('',{'aria-pressed':String(p.id===item.id),'aria-label':item.name,'data-product':item.id,'data-focus':item.id});
   const frame=document.createElement('span');frame.className='editor-product-image';const img=new Image();img.src=asset(item.id);img.alt='';img.decoding='async';frame.append(img);
   const label=document.createElement('span');label.textContent=item.name;b.append(frame,label);b.onclick=()=>mutate(()=>{state.selected[state.group==='clothing'?state.gender:'accessories']=item.id;});list.append(b);
  }
  $('.editor-product-caption h3').textContent=p.name;$('.editor-product-caption p').textContent=p.description;
  $('.editor-catalog-note').textContent=state.group==='clothing'?'款式灵感 · 敦煌服饰':'器物灵感 · 莲花与青玉';
 }
 function motifButtons(){
  const list=$('.editor-motifs');list.replaceChildren();
  $('.editor-motif-context').textContent=`为「${options().position}」选择纹样，可多选`;
  for(const item of motifs){
   const selected=assignedIds().includes(item.id);
   const b=button('',{'aria-pressed':String(selected),'aria-label':`${item.name||'采集纹样'}，${options().position}${selected?'已选':'未选'}`,'data-focus':'motif-'+item.id});
   const img=new Image();img.src=item.thumbnail;img.alt='';img.decoding='async';
   const label=document.createElement('span');label.className='editor-motif-label';label.textContent=item.name||'采集纹样';
   if(selected){const mark=document.createElement('span');mark.className='editor-motif-check';mark.innerHTML=checkMark;mark.setAttribute('aria-hidden','true');label.append(mark);}
   b.append(img,label);
   b.onclick=()=>{
    const total=new Set(selectedAssignments().map(entry=>entry.item.id));
    if(!selected&&total.size>=9&&!total.has(item.id)){feedback('一次生成最多可使用 9 种纹样素材。',true);return;}
    mutate(()=>{const ids=assignedIds();options().motifIdsByPosition[options().position]=selected?ids.filter(id=>id!==item.id):[...ids,item.id];});
   };list.append(b);
  }
  $('.editor-empty-motifs').hidden=!!motifs.length;list.hidden=!motifs.length;
  $('#editor-clear-motif').disabled=generating||!motifs.length;
  $('#editor-clear-motif').setAttribute('aria-label','清除全部采集纹样');
 }
 function render(){
  aiRequest++;$('.editor-ai-result').hidden=true;$('#editor-send').disabled=false;
  const focus=document.activeElement?.getAttribute('data-focus'),p=selectedProduct(state),o=options();
  root.dataset.group=state.group;root.dataset.preview=isModel()?'model':'image';
  $('.editor-preview-toolbar>span').textContent=isModel()?'水平拖动 · 360°':'正面 · 平面预览';resetModel.hidden=!isModel();
  $('#editor-prompt-help').textContent=lastDesignByProduct.has(p.id)?'描述将修改上一张生成图；点击「生成3D」才开始转换':'描述会连同模板与采集纹样一起生成设计图；点击「生成3D」才开始转换';
  $('#editor-original-model').hidden=!generatedModel;
  $$('[data-group]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.group===state.group)));
  $('.editor-genders').hidden=state.group!=='clothing';$('.editor-accessory-tabs').hidden=state.group!=='accessories';
  $$('[data-gender]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gender===state.gender)));
  $$('[data-accessory]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.accessory===(p.category||p.name))));
  productButtons();motifButtons();
  const positions=$('.editor-positions');positions.replaceChildren();
  for(const name of POSITIONS[state.group]){const b=button(name,{'aria-pressed':String(o.position===name),'data-focus':'position-'+name});b.onclick=()=>mutate(()=>o.position=name);positions.append(b);}
  const scale=$('#editor-scale');scale.value=String(Math.round(o.scaleByPosition[o.position]*100));scale.disabled=generating;$('.editor-scale output').textContent=Math.round(o.scaleByPosition[o.position]*100)+'%';
  $('#editor-color-heading').textContent=state.group==='clothing'?'服饰配色':'首饰色调';
  const colors=$('.editor-colors');colors.replaceChildren();
  for(const color of COLORS[state.group]){
   const b=button('',{'aria-pressed':String(o.color===color.id),'aria-label':color.name,'data-color':color.id,'data-focus':'color-'+color.id});
   const swatch=document.createElement('i');swatch.style.backgroundColor=color.hex;swatch.setAttribute('aria-hidden','true');const label=document.createElement('span');label.textContent=color.name;b.append(swatch,label);b.onclick=()=>mutate(()=>o.color=color.id);colors.append(b);
  }
  $('#editor-prompt-input').placeholder=isModel()?'例如：改成石青色':state.group==='clothing'?'例如：改成石青色，纹样小一点':'例如：改成素银，纹样移到中心';
  $('.editor-history').hidden=!state.notes.length;const history=$('.editor-history ol');history.replaceChildren();for(const note of state.notes.slice(-5)){const li=document.createElement('li');li.textContent=note;history.append(li);}
  if(focus)$$('[data-focus]').find(b=>b.dataset.focus===focus)?.focus({preventScroll:true});
  paint();
 }
 async function paint(){
  const id=++paintId;previewReady=false;$('#editor-confirm').disabled=true;
  const message=$('.editor-preview-message');message.hidden=false;message.querySelector('p').textContent='正在准备预览…';$('#editor-retry').hidden=true;
  try{
   let result;
   if(isModel()){
    $('#editor-canvas').hidden=true;
    modelModule??=import('./model-preview.js');const {createModelPreview}=await modelModule;
    if(id!==paintId)return;
    modelViewer??=createModelPreview(modelCanvas);modelViewer.setZoom(zoom);
    result=generatedModel?.productId===selectedProduct(state).id
     ?await modelViewer.showGenerated(generatedModel.url)
     :await modelViewer.show(selectedProduct(state).id);
    if(id!==paintId)return;
    const color=COLORS[state.group].find(c=>c.id===options().color);
    modelViewer.tint(generatedModel||options().color==='original'?null:color?.hex);
   }else{modelViewer?.hide();modelCanvas.hidden=true;$('#editor-canvas').hidden=false;result=await draw(selectedProduct(state),options(),motif());}
   if(id!==paintId||!result)return;message.hidden=true;previewReady=true;$('#editor-confirm').disabled=generating;
  }
  catch{if(id!==paintId)return;message.querySelector('p').textContent='预览资源未能加载';$('#editor-retry').hidden=false;}
 }
 function save(confirm=false){
  if(confirm&&!previewReady)return false;
  try{
   localStorage.setItem('dunhuang-outfit-v1',JSON.stringify({...state,updatedAt:new Date().toISOString()}));
   feedback(generatedModel?'搭配设置已保存；AI 3D 模型目前仅在本次会话预览。':confirm?'搭配已确认并保存在此浏览器。':'搭配已保存在此浏览器。');
  }
  catch{feedback('浏览器未能保存，请检查存储空间或隐私设置后重试。',true);return false;}
  root.dispatchEvent(new CustomEvent('dunhuang:outfit-saved',{bubbles:true,detail:{confirmed:confirm,state:structuredClone(state)}}));
  return true;
 }
 $$('[data-group]').forEach(b=>b.onclick=()=>mutate(()=>state.group=b.dataset.group));
 $$('[data-gender]').forEach(b=>b.onclick=()=>mutate(()=>state.gender=b.dataset.gender));
 for(const category of [...new Set(PRODUCTS.filter(p=>p.group==='accessories').map(p=>p.category||p.name))]){
  const b=button(category,{'data-accessory':category,'aria-pressed':'false'});b.onclick=()=>mutate(()=>state.selected.accessories=PRODUCTS.find(p=>p.group==='accessories'&&(p.category||p.name)===category).id);$('.editor-accessory-tabs').append(b);
 }
 $('#editor-clear-motif').onclick=()=>{
  if(generating||!motifs.length)return;
  if(!window.confirm(`清除手记中的全部 ${motifs.length} 个纹样及其位置勾选？`))return;
  onClearMotifs?.();
  motifs=[];
  for(const o of Object.values(state.options))o.motifIdsByPosition={};
  previous=null;
  pendingDesign=null;
  generatedModel=null;
  lastDesignByProduct.clear();
  render();
  feedback('已清空采集纹样。');
 };
 $('#editor-scale').onpointerdown=remember;$('#editor-scale').onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))remember();};
 $('#editor-scale').oninput=()=>{if(generating)return;const o=options();o.scaleByPosition[o.position]=Number($('#editor-scale').value)/100;$('.editor-scale output').textContent=$('#editor-scale').value+'%';feedback(`${o.position}的纹样大小已设为 ${$('#editor-scale').value}%，生成时生效。`,false,!!previous);};
 $('#editor-scale').onchange=()=>{if(generating)return;const o=options();generatedModel=null;pendingDesign=null;render();feedback(`${o.position}的纹样大小已设为 ${Math.round(o.scaleByPosition[o.position]*100)}%，生成时生效。`,false,!!previous);};
 async function motifPng(item){
  const image=new Image();image.src=item.thumbnail;await image.decode();
  const canvas=document.createElement('canvas'),ratio=Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
 }
 async function currentTemplate(productId){
  if(!templateProducts.has(productId))return null;
  const response=await fetch(`/editor/templates/${productId}.png`,{cache:'no-store'});
  if(!response.ok)throw new Error('当前品类的空白模板未能加载');
  const blob=await response.blob();
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('空白模板读取失败'));reader.readAsDataURL(blob);});
 }
 function setGenerating(active,label='正在生成搭配…'){
  generating=active;$('#editor-send').disabled=active;$('#editor-confirm').disabled=active||!previewReady;$('#editor-scale').disabled=active;
  $('#editor-clear-motif').disabled=active||!motifs.length;
  $('#editor-confirm').textContent=active?label:'确认搭配';
  if(active)$('#editor-confirm').setAttribute('aria-busy','true');else $('#editor-confirm').removeAttribute('aria-busy');
 }
 function showImagePreview(image,converting=false){
  $('.editor-ai-result img').src=image;
  $('#editor-ai-stage').textContent=converting?'混元正在生成3D模型，预计5-10分钟...':'即梦设计图 · 请确认';
  $('#editor-ai-3d').textContent=converting?'取消生成':'生成3D';
  $('#editor-ai-3d').disabled=false;$('#editor-ai-close').disabled=converting;
  $('.editor-ai-result').hidden=false;
 }
 async function pollJob(taskId,ticket,phase){
  for(let attempt=0;attempt<510;attempt++){
   await new Promise(resolve=>setTimeout(resolve,2000));if(ticket!==aiRequest||!open)return null;
   const response=await fetch(`/api/design3d/jobs/${encodeURIComponent(taskId)}`);
   const result=await response.json();if(!response.ok)throw new Error(result.error||'查询生成进度失败');
   if(result.status==='failed'||result.status==='model-failed')throw new Error(result.error||'生成失败，请稍后重试');
   if(phase==='image'&&result.status==='image-ready')return result;
   if(phase==='model'&&result.status==='ready')return result;
  }
  throw new Error('生成等待超时，请稍后重试');
 }
 async function generateDesign(request,{confirm=false}={}){
  if(generating)return;
  if(!previewReady){feedback('请等待模型加载完成后再生成设计图。',true);return;}
  if(!motifs.length){feedback('请先从洞窟采集至少一张纹样。',true);return;}
  const ticket=++aiRequest,productId=selectedProduct(state).id;
  const previousTaskId=request.trim()?lastDesignByProduct.get(productId)?.taskId??null:null;
  const maxMotifs=10-(templateProducts.has(productId)?1:0)-(previousTaskId?1:0);
  if(motifs.length>maxMotifs){feedback(`当前采集了 ${motifs.length} 张纹样，本次最多支持 ${maxMotifs} 张。请在手记中移除多余素材。`,true);return;}
  const oldDesign=pendingDesign;
  pendingDesign=null;$('.editor-ai-result').hidden=true;setGenerating(true,'正在生成设计图…');
  feedback(previousTaskId?'即梦正在修改上一张设计图，请稍候…':'即梦正在生成服饰设计图，请稍候…');
  try{
   const assignments=selectedAssignments();
   const selectedMotifs=await Promise.all(motifs.map(async item=>({name:(item.name||'采集纹样').slice(0,40),image:await motifPng(item),positions:assignments.filter(entry=>entry.item.id===item.id).map(entry=>entry.position)})));
   const scales=Object.fromEntries(POSITIONS[state.group].map(position=>[position,Math.round(options().scaleByPosition[position]*100)]));
   const template=await currentTemplate(productId);
   const requestedColor=state.group==='clothing'?COLORS.clothing.find(color=>['改成','改为','换成','换为','设为','调整为'].some(verb=>request.includes(verb+color.name))):null;
   if(requestedColor){options().color=requestedColor.id;$$('.editor-colors button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.color===requestedColor.id)));}
   const baseColor=state.group==='clothing'?options().color:null;
   const accessoryColor=state.group==='accessories'?COLORS.accessories.find(color=>color.id===options().color)?.name:null;
   const submitted=await fetch('/api/design3d/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productId,template,motifs:selectedMotifs,request,scales,baseColor,accessoryColor,previousTaskId})});
   const job=await submitted.json();if(!submitted.ok)throw new Error(job.error||'提交生成任务失败');
   const result=await pollJob(job.taskId,ticket,'image');if(!result)return;
   if(!result.image)throw new Error('即梦生成完成，但未返回设计图');
   pendingDesign={taskId:job.taskId,productId,request,confirm,image:result.image};
   lastDesignByProduct.set(productId,{taskId:job.taskId,image:result.image});
   showImagePreview(result.image);
   $('#editor-prompt-help').textContent='再次描述将基于这张设计图继续修改；点击「生成3D」才开始转换';
   feedback('设计图已生成。满意后点击「生成3D」开始转换。');
  }catch(error){if(ticket===aiRequest){if(error.message?.includes('上一张设计图不存在'))lastDesignByProduct.delete(productId);pendingDesign=oldDesign;if(oldDesign)showImagePreview(oldDesign.image,!!oldDesign.converting);feedback(error.message||'图片生成失败，请稍后重试',true);}}
  finally{if(ticket===aiRequest)setGenerating(false);}
 }
 async function convertDesign(){
  if(generating||!pendingDesign)return;
  const design=pendingDesign,ticket=++aiRequest,alreadyStarted=!!design.converting;
  design.converting=true;design.cancelRequested=false;
  setGenerating(true,'正在生成3D…');showImagePreview(design.image,true);
  feedback('混元正在生成3D模型，预计5-10分钟...');
  try{
   if(!alreadyStarted){
    const response=await (design.submitPromise=fetch(`/api/design3d/jobs/${encodeURIComponent(design.taskId)}/convert`,{method:'POST'}));
    const submitted=await response.json();if(!response.ok)throw new Error(submitted.error||'启动 3D 转换失败');
   }
   if(design.cancelRequested)return;
   const result=await pollJob(design.taskId,ticket,'model');if(!result)return;
   if(!result.model)throw new Error('混元生成完成，但没有返回 GLB 模型');
   generatedModel={productId:design.productId,url:result.model};pendingDesign=null;$('.editor-ai-result').hidden=true;
   $('#editor-original-model').hidden=false;
   state.notes.push(`AI 3D 模型：${design.request||'按已选纹样生成'}`);state.notes=state.notes.slice(-20);
   await paint();
   if(!previewReady)throw new Error('生成模型未能加载，请返回原模型后重试');
   if(design.confirm){if(!save(true))return;feedback('搭配已确认，新的 3D 模型已加载，可水平拖动 360° 查看。');}
   else feedback('新的 3D 模型已加载，可水平拖动 360° 查看。');
  }catch(error){if(ticket===aiRequest){if(pendingDesign){design.converting=false;showImagePreview(design.image);}feedback(error.message||'3D 转换失败，可以重试',true);}}
  finally{if(ticket===aiRequest)setGenerating(false);}
 }
 async function cancelRemoteConversion(design){
  const response=await fetch(`/api/design3d/jobs/${encodeURIComponent(design.taskId)}/cancel`,{method:'POST'});
  if(!response.ok){const result=await response.json().catch(()=>({}));throw new Error(result.error||'取消生成失败');}
 }
 async function cancelDesign(){
  const design=pendingDesign;if(!design?.converting)return;
  design.cancelRequested=true;aiRequest++;
  design.converting=false;setGenerating(false);showImagePreview(design.image);
  $('#editor-ai-3d').disabled=true;
  feedback('已取消本次 3D 生成；已提交的混元任务可能继续在服务端运行。');
  try{await design.submitPromise?.catch(()=>{});await cancelRemoteConversion(design);}catch(error){if(pendingDesign===design)feedback(error.message||'取消生成失败',true);}
  finally{if(pendingDesign===design)$('#editor-ai-3d').disabled=false;}
 }
 $('.editor-prompt').onsubmit=e=>{
  e.preventDefault();const input=$('#editor-prompt-input'),request=input.value.trim();
  if(!request){feedback('请先输入想修改的内容；直接生成可点击「确认搭配」。',true);input.focus();return;}
  generateDesign(request);
 };
 $('#editor-ai-3d').onclick=()=>pendingDesign?.converting?cancelDesign():convertDesign();
 $('#editor-ai-close').onclick=()=>{$('.editor-ai-result').hidden=true;feedback('已返回编辑；再次点击「确认搭配」可查看这张设计图。');};
 $('#editor-original-model').onclick=()=>{if(generating)return;generatedModel=null;$('#editor-original-model').hidden=true;$('.editor-ai-result').hidden=true;feedback('已返回原始 3D 模型。');paint();};
 $('#editor-prompt-input').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();$('.editor-prompt').requestSubmit();}};
 $('#editor-undo').onclick=()=>{if(generating||!previous)return;state=previous;previous=null;generatedModel=null;feedback('已撤销上一步修改。');render();};
 $('#editor-confirm').onclick=()=>{
  if(pendingDesign?.productId===selectedProduct(state).id){pendingDesign.confirm=true;showImagePreview(pendingDesign.image,!!pendingDesign.converting);feedback(pendingDesign.converting?'混元正在生成3D模型，预计5-10分钟...':'请先查看设计图，再决定是否生成3D模型。');return;}
  if(generatedModel?.productId===selectedProduct(state).id){save(true);return;}
  if(motifs.length){generateDesign('',{confirm:true});return;}
  save(true);
 };
 $('#editor-retry').onclick=paint;
 function setZoom(value){zoom=Math.max(.75,Math.min(1.5,value));$('#editor-canvas').style.transform=`scale(${zoom})`;modelViewer?.setZoom(zoom);$('#editor-zoom-reset').textContent=Math.round(zoom*100)+'%';$('#editor-zoom-out').disabled=zoom<=.75;$('#editor-zoom-in').disabled=zoom>=1.5;}
 $('#editor-zoom-out').onclick=()=>setZoom(zoom-.25);$('#editor-zoom-in').onclick=()=>setZoom(zoom+.25);$('#editor-zoom-reset').onclick=()=>setZoom(1);
 function close(){paintId++;aiRequest++;generating=false;$('#editor-send').disabled=false;$('#editor-confirm').removeAttribute('aria-busy');$('#editor-confirm').textContent='确认搭配';modelViewer?.hide();open=false;root.hidden=true;onClose?.();}
 $('#editor-back').onclick=close;
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&e.target.tagName!=='TEXTAREA'){e.preventDefault();close();}});
 return {element:root,get isOpen(){return open;},open(items=[]){
  motifs=items.filter(i=>i&&typeof i.id==='string'&&typeof i.thumbnail==='string'&&/^(data:image\/|\/)/.test(i.thumbnail));
  const valid=new Set(motifs.map(m=>m.id));
  for(const o of Object.values(state.options))for(const [position,ids]of Object.entries(o.motifIdsByPosition||{}))o.motifIdsByPosition[position]=ids.filter(id=>valid.has(id));
  open=true;root.hidden=false;setZoom(1);feedback('');render();
  if(pendingDesign?.converting)void convertDesign();
  $('#editor-back').focus({preventScroll:true});
 }};
}
