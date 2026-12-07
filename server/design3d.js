import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createArkImageClient} from './ark-image.js';
import {createHunyuan3dClient} from './hunyuan3d.js';
import {buildMotifPrompt,CATEGORIES,TEMPLATE_REQUIRED,CLOTHING_COLORS} from './motif-templates.js';

const ASSET_DIR=fileURLToPath(new URL('../.generated-ai/',import.meta.url));
const ASSET_RE=/^([0-9a-f-]{36})\.(png|glb)$/;
const IMAGE_RE=/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;
const MOTIF_RE=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_BYTES=6_000_000;
const MAX_MODEL_BYTES=100_000_000;
const ACCESSORY_COLORS=new Set(['原色','古金','素银','青玉']);

function send(response,status,value){
 response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 response.end(JSON.stringify(value));
}
async function readJson(request){
 let raw='';
 for await(const chunk of request){raw+=chunk;if(raw.length>30_000_000)throw new Error('参考图过大，请缩小预览后重试');}
 return JSON.parse(raw);
}
async function downloadGlb(url,fetchImpl,signal){
 const parsed=new URL(url);
 if(parsed.protocol!=='https:'||parsed.username||parsed.password||/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/i.test(parsed.hostname))throw new Error('混元返回了不安全的模型地址');
 const response=await fetchImpl(parsed,{signal:AbortSignal.any([AbortSignal.timeout(180_000),signal])});
 if(!response.ok)throw new Error(`模型下载失败（${response.status}）`);
 if(Number(response.headers.get('content-length'))>MAX_MODEL_BYTES)throw new Error('生成模型超过 100 MB，无法在网页预览');
 const data=Buffer.from(await response.arrayBuffer());
 if(data.length>MAX_MODEL_BYTES)throw new Error('生成模型超过 100 MB，无法在网页预览');
 if(data.toString('ascii',0,4)!=='glTF')throw new Error('混元返回的文件不是有效 GLB');
 return data;
}

export function createDesign3dMiddleware(env,{
 arkFactory=createArkImageClient,
 hunyuanFactory=createHunyuan3dClient,
 fetchImpl=fetch,
 wait=delay,
 assetDir=ASSET_DIR,
}={}){
 const imageConfigured=Boolean(env.ARK_API_KEY),modelConfigured=Boolean(env.HUNYUAN_API_KEY);
 const ark=imageConfigured?arkFactory({apiKey:env.ARK_API_KEY}):null;
 const hunyuan=modelConfigured?hunyuanFactory({apiKey:env.HUNYUAN_API_KEY}):null;
 const jobs=new Map();
 const assetUrl=(id,extension)=>`/api/design3d/assets/${id}.${extension}`;
 async function generateImage(job,{productId,motifs,request,scales,template,previousTaskId,baseColor,accessoryColor}){
  try{
   const images=[];
   if(previousTaskId){
    const prior=await readFile(join(assetDir,`${previousTaskId}.png`));
    images.push(`data:image/png;base64,${prior.toString('base64')}`);
   }
   if(template)images.push(template);
   images.push(...motifs.map(m=>m.image));
   const prompt=buildMotifPrompt({productId,request,references:motifs,scales,baseColor,accessoryColor,hasPrevious:!!previousTaskId});
   const generated=await ark.generate(prompt,images,{watermark:false});
   const match=IMAGE_RE.exec(generated);
   if(!match)throw new Error('即梦未返回有效 PNG 图片');
   const png=Buffer.from(match[1],'base64');
   if(png.length>MAX_IMAGE_BYTES)throw new Error('即梦图片超过混元 3D 的 6 MB 输入限制');
   await mkdir(assetDir,{recursive:true});
   await writeFile(join(assetDir,`${job.id}.png`),png);
   job.image=assetUrl(job.id,'png');
   job.status='image-ready';
  }catch(error){job.status='failed';job.error=error.message||'图片生成失败';}
 }
 async function convertModel(job){
  try{
   const png=await readFile(join(assetDir,`${job.id}.png`));
   if(job.status==='cancelled')return;
   if(!png.length||png.length>MAX_IMAGE_BYTES)throw new Error('设计图无法用于 3D 转换');
   const remoteId=await hunyuan.submit(png.toString('base64'));
   if(job.status==='cancelled')return;
   for(let attempt=0;attempt<150;attempt++){
    const result=await hunyuan.query(remoteId);
    if(job.status==='cancelled')return;
    const status=String(result.status||'').toLowerCase();
    if(status==='completed'){
     const entry=result.data?.find(item=>String(item.type).toLowerCase()==='glb'&&item.url);
     if(!entry)throw new Error('混元任务已完成，但未提供 GLB 模型');
     const glb=await downloadGlb(entry.url,fetchImpl,job.cancelController.signal);
     if(job.status==='cancelled')return;
     await writeFile(join(assetDir,`${job.id}.glb`),glb);
     job.model=assetUrl(job.id,'glb');
     job.status='ready';
     return;
    }
    if(['failed','error','cancelled','canceled'].includes(status))throw new Error(String(result.error?.message||result.message||'混元 3D 生成失败').slice(0,180));
    await wait(6000);
    if(job.status==='cancelled')return;
   }
   throw new Error('混元 3D 生成超过 15 分钟，请稍后重试');
  }catch(error){if(job.status!=='cancelled'){job.status='model-failed';job.error=error.message||'3D 生成失败';}}
 }
 return async(request,response,next)=>{
  const url=new URL(request.url,'http://localhost');
  if(!url.pathname.startsWith('/api/design3d/'))return next();
  try{
   if(request.method==='GET'&&url.pathname==='/api/design3d/health')return send(response,200,{configured:imageConfigured&&modelConfigured,imageConfigured,modelConfigured,imageModel:'doubao-seedream-5-5-261028',model3d:'hy-3d-3.6'});
   if(request.method==='GET'&&url.pathname.startsWith('/api/design3d/assets/')){
    const match=ASSET_RE.exec(url.pathname.slice('/api/design3d/assets/'.length));
    if(!match)return send(response,404,{error:'资源不存在'});
    let data;try{data=await readFile(join(assetDir,match[0]));}catch{return send(response,404,{error:'资源不存在'});}
    response.writeHead(200,{'Content-Type':match[2]==='png'?'image/png':'model/gltf-binary','Content-Length':data.length,'Cache-Control':'private, max-age=3600'});
    response.end(data);return;
   }
   if(request.method==='POST'&&url.pathname==='/api/design3d/jobs'){
    if(!imageConfigured)return send(response,503,{error:'请在服务端配置 ARK_API_KEY'});
    const input=await readJson(request);
    const {productId}=input;
    const instruction=input.request??'';
    if(!Object.hasOwn(CATEGORIES,productId))return send(response,400,{error:'请选择受支持的服饰或首饰品类'});
    const needsTemplate=TEMPLATE_REQUIRED.has(productId);
    const template=input.template??null;
    if(needsTemplate&&(!IMAGE_RE.test(template)||template.length>4_000_000))return send(response,400,{error:'请在本次请求中提供该品类的有效空白模板图'});
    if(!needsTemplate&&template!==null)return send(response,400,{error:'当前配饰品类不使用模板图'});
    const previousTaskId=input.previousTaskId??null;
    if(previousTaskId!==null){
     const prior=jobs.get(previousTaskId);
     if(!/^[0-9a-f-]{36}$/.test(previousTaskId)||!prior||prior.productId!==productId||!prior.image)return send(response,400,{error:'上一张设计图不存在，请重新生成'});
     if(!instruction.trim())return send(response,400,{error:'修改已有设计图时，请输入修改描述'});
    }
    const baseColor=needsTemplate&&productId!=='hat'?CLOTHING_COLORS[input.baseColor]:null;
    if(needsTemplate&&productId!=='hat'&&!baseColor)return send(response,400,{error:'请选择有效的服饰底色'});
    const accessoryColor=needsTemplate&&productId!=='hat'?null:input.accessoryColor??null;
    if(accessoryColor!==null&&!ACCESSORY_COLORS.has(accessoryColor))return send(response,400,{error:'首饰色调无效'});
    const positions=productId==='paofu'||productId==='guanfu'||productId==='quju'||productId==='ruqun'?['衣缘','前襟','裙摆']:['表面','边缘','中心'];
    const scales=input.scales??Object.fromEntries(positions.map(position=>[position,input.scale??100]));
    const motifs=Array.isArray(input.motifs)?input.motifs:[];
    const maxMotifs=10-(needsTemplate?1:0)-(previousTaskId?1:0);
    if(!motifs.length||motifs.length>maxMotifs||motifs.some(item=>typeof item?.image!=='string'||!MOTIF_RE.test(item.image)||item.image.length>10_000_000||typeof item.name!=='string'||item.name.length>40||!Array.isArray(item.positions)||item.positions.some(position=>!positions.includes(position))))return send(response,400,{error:`请选择有效的采集纹样，本次最多 ${maxMotifs} 种`});
    if(typeof instruction!=='string'||instruction.length>300)return send(response,400,{error:'生成描述不得超过 300 字'});
    if(!scales||typeof scales!=='object'||Array.isArray(scales)||positions.some(position=>!Number.isFinite(scales[position])||scales[position]<45||scales[position]>180)||Object.keys(scales).some(position=>!positions.includes(position)))return send(response,400,{error:'各位置的纹样大小必须在 45% 至 180% 之间'});
    if([...jobs.values()].some(job=>['generating-image','generating-model'].includes(job.status)))return send(response,429,{error:'已有一项服饰生成任务正在进行，请稍候'});
    const id=randomUUID(),job={id,productId,status:'generating-image',image:null,model:null,error:null};jobs.set(id,job);
    void generateImage(job,{productId,motifs,request:instruction.trim(),scales,template,previousTaskId,baseColor,accessoryColor});
    return send(response,202,{taskId:id});
   }
   if(request.method==='POST'&&/^\/api\/design3d\/jobs\/[0-9a-f-]{36}\/convert$/.test(url.pathname)){
    if(!modelConfigured)return send(response,503,{error:'请在服务端配置 HUNYUAN_API_KEY'});
    const id=url.pathname.split('/')[4],job=jobs.get(id);
    if(!job)return send(response,404,{error:'任务不存在或服务已重启'});
    if(!['image-ready','model-failed','cancelled'].includes(job.status))return send(response,409,{error:'设计图尚未就绪，或 3D 转换已启动'});
    if([...jobs.values()].some(other=>other.status==='generating-model'))return send(response,429,{error:'已有一项 3D 转换正在进行，请稍候'});
    job.status='generating-model';job.error=null;job.cancelController=new AbortController();
    void convertModel(job);
    return send(response,202,{taskId:id});
   }
   if(request.method==='POST'&&/^\/api\/design3d\/jobs\/[0-9a-f-]{36}\/cancel$/.test(url.pathname)){
    const id=url.pathname.split('/')[4],job=jobs.get(id);
    if(!job)return send(response,404,{error:'任务不存在或服务已重启'});
    if(job.status==='generating-model'){
     job.status='cancelled';job.cancelController?.abort();
     return send(response,200,{status:'cancelled'});
    }
    if(job.status==='cancelled'||job.status==='image-ready')return send(response,200,{status:job.status});
    return send(response,409,{error:'当前任务无法取消'});
   }
   if(request.method==='GET'&&url.pathname.startsWith('/api/design3d/jobs/')){
    const job=jobs.get(url.pathname.slice('/api/design3d/jobs/'.length));
    if(!job)return send(response,404,{error:'任务不存在或服务已重启'});
    return send(response,200,{status:job.status,image:job.image,model:job.model,error:job.error});
   }
   return send(response,404,{error:'接口不存在'});
  }catch(error){return send(response,502,{error:error.message||'生成服务出错'});}
 };
}
