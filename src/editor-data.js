export const PRODUCTS = [
 {id:'quju',name:'曲裾',group:'clothing',gender:'female',description:'交领相掩，曲裾绕襟'},
 {id:'ruqun',name:'襦裙',group:'clothing',gender:'female',description:'轻襦长裙，披帛随身'},
 {id:'paofu',name:'袍服',group:'clothing',gender:'male',description:'交领宽袖，系带束腰'},
 {id:'guanfu',name:'官服',group:'clothing',gender:'male',description:'端正圆领，织纹束带'},
 {id:'chai',name:'钗子',group:'accessories',description:'女士发钗 · 双股饰首'},
 {id:'zan',name:'女士发簪',category:'发簪',group:'accessories',description:'女士发簪 · 三维模型'},
 {id:'zan-male',name:'男士发簪',category:'发簪',group:'accessories',description:'男士发簪 · 三维模型'},
 {id:'earrings',name:'耳环',group:'accessories',description:'女士耳环 · 成对垂饰'},
 {id:'jade',name:'玉佩',group:'accessories',description:'男士玉佩 · 绳结流苏'},
 {id:'hat',name:'帽子',group:'accessories',description:'男士帽饰 · 三维模型'},
];
export const COLORS = {
 clothing:[{id:'original',name:'原色',hex:'#e8e4de'},{id:'ivory',name:'米白',hex:'#d9c9ad'},{id:'red',name:'赭红',hex:'#985642'},{id:'green',name:'石绿',hex:'#71877b'},{id:'blue',name:'石青',hex:'#536e7e'}],
 accessories:[{id:'original',name:'原色',hex:'#ad986f'},{id:'gold',name:'古金',hex:'#b99b59'},{id:'silver',name:'素银',hex:'#b6b3ac'},{id:'jade',name:'青玉',hex:'#8b9f8c'}],
};
export const POSITIONS={clothing:['衣缘','前襟','裙摆'],accessories:['表面','边缘','中心']};
export const modelAsset=id=>`/editor/models/${id}${id==='guanfu'?'':'-20261204'}.glb`;
export const asset=id=>`/editor/${id}-model${id==='guanfu'?'':'-20261204'}${['chai','zan','zan-male'].includes(id)?'-horizontal':''}.webp`;
export const defaultOptions=group=>({color:'original',position:group==='clothing'?'裙摆':'表面',motifIdsByPosition:{},scaleByPosition:Object.fromEntries(POSITIONS[group].map(position=>[position,1]))});
export function initialState(){return {version:1,group:'clothing',gender:'female',selected:{female:'ruqun',male:'paofu',accessories:'chai'},options:{},notes:[]};}
export function selectedProduct(state){return PRODUCTS.find(p=>p.id===state.selected[state.group==='clothing'?state.gender:'accessories']);}
export function readDraft(){
 const state=initialState();
 try{
  const draft=JSON.parse(localStorage.getItem('dunhuang-outfit-v1')||'null');
  if(draft?.version!==1)return state;
  state.group=['clothing','accessories'].includes(draft.group)?draft.group:state.group;
  state.gender=['female','male'].includes(draft.gender)?draft.gender:state.gender;
  for(const key of Object.keys(state.selected)){
   const match=PRODUCTS.find(p=>p.id===draft.selected?.[key]);
   if(match&&(key==='accessories'?match.group==='accessories':match.gender===key))state.selected[key]=match.id;
  }
  for(const p of PRODUCTS){
   const v=draft.options?.[p.id];if(!v)continue;
   const position=POSITIONS[p.group].includes(v.position)?v.position:defaultOptions(p.group).position;
   const motifIdsByPosition={};
   for(const name of POSITIONS[p.group]){
    const ids=v.motifIdsByPosition?.[name];
    if(Array.isArray(ids))motifIdsByPosition[name]=[...new Set(ids.filter(id=>typeof id==='string'))];
   }
   if(!Object.keys(motifIdsByPosition).length&&typeof v.motifId==='string')motifIdsByPosition[position]=[v.motifId];
   const legacyScale=Math.max(.45,Math.min(1.8,Number(v.scale)||1));
   const scaleByPosition=Object.fromEntries(POSITIONS[p.group].map(name=>{
    const value=Number(v.scaleByPosition?.[name]);
    return [name,Number.isFinite(value)&&value>=.45&&value<=1.8?value:legacyScale];
   }));
   state.options[p.id]={...defaultOptions(p.group),
    color:COLORS[p.group].some(c=>c.id===v.color)?v.color:defaultOptions(p.group).color,
    position,motifIdsByPosition,scaleByPosition};
  }
  state.notes=Array.isArray(draft.notes)?draft.notes.filter(n=>typeof n==='string').slice(-20).map(n=>n.slice(0,300)):[];
 }catch{ /* Unavailable or old drafts never prevent opening the editor. */ }
 return state;
}

// Deterministic local commands. Unsupported generation requests are never
// represented as successful AI edits. Ambiguous/negative commands are rejected.
export function interpretRequest(text,state,motifs){
 const prompt=text.trim(),product=selectedProduct(state),group=product.group;
 if(!prompt)return {error:'先描述你想修改的地方。'};
 if(/不要|别改|保持|不改|不是|除了/.test(prompt))return {error:'请直接写出要修改的内容，例如“改成石青色，纹样小一点”。'};
 const unsupported=prompt.replace(/服饰|服装|衣服|纹样位置/g,'');
 if(/生成|添加.*袖|袖子|领口|面料|刺绣|裁剪|换成.*裙|重新设计|改款|短裙|长短|长度|材质|变成.*袍/.test(unsupported))return {error:'目前可调整配色、已有纹样、位置和大小；改款与重新生成暂未接入。'};
 const colorMatches=COLORS[group].filter(c=>prompt.includes(c.name));
 if(colorMatches.length>1)return {error:'请一次选择一种配色。'};
 const positions=POSITIONS[group].filter(p=>prompt.includes(p));
 if(positions.length>1)return {error:'请一次指定一个纹样位置。'};
 const mentioned=motifs.filter(m=>m.name&&prompt.includes(m.name));
 if(mentioned.length>1)return {error:'请一次选择一个采集纹样。'};
 const patch={},changes=[];
 if(colorMatches[0]){patch.color=colorMatches[0].id;changes.push(`配色改为${colorMatches[0].name}`);}
 const clear=/去掉|移除|清除|删除/.test(prompt)&&/纹样|花纹|图案/.test(prompt);
 const hasMotif=!!(state.options[product.id]?.motifId||mentioned[0]);
 if(mentioned[0]){patch.motifId=mentioned[0].id;changes.push(`使用${mentioned[0].name}`);}
 if(positions[0]&&/纹|花|图案|放|移|位置/.test(prompt)){
  if(!hasMotif)return {error:'请先从“采集纹样”中选取一个纹样，再调整它的位置。'};
  patch.position=positions[0];changes.push(`纹样移至${positions[0]}`);
 }
 if(/小一点|缩小|大一点|放大/.test(prompt)){
  if(!hasMotif)return {error:'请先选择一个采集纹样，再调整它的大小。'};
  patch.scale=Math.max(.45,Math.min(1.8,(state.options[product.id]?.scale||1)*(/小一点|缩小/.test(prompt)?.8:1.25)));
  changes.push(/小一点|缩小/.test(prompt)?'缩小纹样':'放大纹样');
 }
 if(clear){patch.motifId=null;changes.push('移除采集纹样');}
 if(!changes.length)return {error:group==='clothing'?'可以试试“改成石青色”，或先选纹样再输入“纹样移到裙摆，小一点”。':'可以试试“改成素银”，或先选纹样再输入“纹样移到中心，小一点”。'};
 const wrongColor=['米白','赭红','石绿','石青','古金','素银','青玉','原色'].filter(n=>prompt.includes(n)&&!COLORS[group].some(c=>c.name===n));
 if(wrongColor.length)return {error:`当前类别支持${COLORS[group].map(c=>c.name).join('、')}。`};
 return {patch,message:changes.join('；')+'。'};
}
