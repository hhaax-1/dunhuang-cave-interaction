const BASE='https://tokenhub.tencentmaas.com/v1/api/3d';
const MODEL='hy-3d-3.6';

async function post(fetchImpl,apiKey,endpoint,body){
 const response=await fetchImpl(`${BASE}/${endpoint}`,{
  method:'POST',
  headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
  body:JSON.stringify({model:MODEL,...body}),
  signal:AbortSignal.timeout(60_000),
 });
 const result=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(`混元 3D ${endpoint} 失败（${response.status}）：${String(result?.error?.message||result?.message||'请检查 API Key 与模型权限').slice(0,180)}`);
 if(!result||typeof result!=='object')throw new Error('混元 3D 返回了无效响应');
 return result;
}

export function createHunyuan3dClient({apiKey,fetchImpl=fetch}){
 return {
  async submit(imageBase64){
   const result=await post(fetchImpl,apiKey,'submit',{
    image_base64:imageBase64,
    generate_type:'Normal',
    face_count:200000,
    face_strict_mode:true,
    tex_res:'2k',
    tex_fmt:'webp',
   });
   if(!result.id)throw new Error('混元 3D 未返回任务 ID');
   return String(result.id);
  },
  query(id){return post(fetchImpl,apiKey,'query',{id});},
 };
}
