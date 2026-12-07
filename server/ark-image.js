import {randomUUID} from 'node:crypto';

const ENDPOINT='https://ark.cn-beijing.volces.com/api/v3/images/generations';
const MODEL='doubao-seedream-5-5-261028';

export function createArkImageClient({apiKey,fetchImpl=fetch}){
 return {
  async generate(prompt,image,{watermark=true}={}){
   const response=await fetchImpl(ENDPOINT,{
    method:'POST',
    headers:{'Content-Type':'application/json',Authorization:`Bearer ${apiKey}`},
    body:JSON.stringify({model:MODEL,prompt,image,size:'2K',output_format:'png',background:'opaque',response_format:'b64_json',watermark}),
    signal:AbortSignal.timeout(180000),
   });
   const result=await response.json().catch(()=>null);
   if(!response.ok)throw new Error(`方舟图片生成失败（${response.status}）：${String(result?.error?.message||result?.message||'请检查 API Key 与模型权限').slice(0,180)}`);
   const base64=result?.data?.[0]?.b64_json;
   if(!base64)throw new Error('方舟没有返回生成图片');
   return `data:image/png;base64,${base64}`;
  },
 };
}

function send(response,status,value){
 response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 response.end(JSON.stringify(value));
}
async function readJson(request){
 let raw='';
 for await(const chunk of request){raw+=chunk;if(raw.length>14_000_000)throw new Error('参考图过大，请缩小预览后重试');}
 return JSON.parse(raw);
}

export function arkImageMiddleware(env,{clientFactory=createArkImageClient}={}){
 const configured=Boolean(env.ARK_API_KEY);
 const client=configured?clientFactory({apiKey:env.ARK_API_KEY}):null;
 const jobs=new Map();
 function prune(){const now=Date.now();for(const [id,job]of jobs)if(now-job.created>30*60_000)jobs.delete(id);}
 return async(request,response,next)=>{
  const url=new URL(request.url,'http://localhost');
  if(!url.pathname.startsWith('/api/ark-image/'))return next();
  try{
   if(request.method==='GET'&&url.pathname==='/api/ark-image/health')return send(response,200,{configured,model:MODEL});
   if(!configured)return send(response,503,{error:'未配置 ARK_API_KEY；请在服务端配置火山方舟 API Key'});
   if(request.method==='POST'&&url.pathname==='/api/ark-image/jobs'){
    const {prompt,image}=await readJson(request);
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>800)return send(response,400,{error:'生成描述不得超过 800 字'});
    if(typeof image!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image))return send(response,400,{error:'模型预览图格式无效'});
    prune();
    if([...jobs.values()].some(job=>job.status==='generating'))return send(response,429,{error:'已有一张设计图正在生成，请稍候'});
    const taskId=randomUUID(),job={status:'generating',image:null,error:null,created:Date.now()};jobs.set(taskId,job);
    client.generate(prompt.trim(),image).then(generated=>{job.status='done';job.image=generated;}).catch(error=>{job.status='failed';job.error=error.message||'生成失败';});
    return send(response,202,{taskId});
   }
   if(request.method==='GET'&&url.pathname.startsWith('/api/ark-image/jobs/')){
    const job=jobs.get(url.pathname.slice('/api/ark-image/jobs/'.length));
    if(!job)return send(response,404,{error:'任务不存在或服务已重启'});
    return send(response,200,{status:job.status,image:job.image,error:job.error});
   }
   return send(response,404,{error:'接口不存在'});
  }catch(error){return send(response,502,{error:error.message||'方舟请求失败'});}
 };
}
