import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDesign3dMiddleware} from '../server/design3d.js';
import {createHunyuan3dClient} from '../server/hunyuan3d.js';
import {createArkImageClient} from '../server/ark-image.js';
import {CATEGORIES,TEMPLATE_REQUIRED,buildMotifPrompt} from '../server/motif-templates.js';

const png=Buffer.from('89504e470d0a1a0a00000000','hex');
const image=`data:image/png;base64,${png.toString('base64')}`;
const glb=Buffer.concat([Buffer.from('glTF'),Buffer.alloc(20)]);
const scales={衣缘:75,前襟:100,裙摆:135};
const clothing={productId:'ruqun',template:image,baseColor:'green',scales,motifs:[
 {name:'莲花',image,positions:['裙摆']},
 {name:'卷草',image,positions:[]},
]};

async function call(middleware,method,path,body){
 const request={method,url:path,async *[Symbol.asyncIterator](){if(body!==undefined)yield Buffer.from(JSON.stringify(body));}};
 const response={status:200,headers:{},data:null,writeHead(status,headers){this.status=status;this.headers=headers;},end(data){this.data=data;}};
 await middleware(request,response,()=>{throw new Error('Unexpected route');});
 return {status:response.status,body:response.headers['Content-Type']?.startsWith('application/json')?JSON.parse(response.data):response.data};
}
async function until(middleware,taskId,status){
 for(let i=0;i<50;i++){
  const result=await call(middleware,'GET',`/api/design3d/jobs/${taskId}`);
  if(result.body.status===status)return result.body;
  await new Promise(resolve=>setTimeout(resolve,5));
 }
 throw new Error(`Job did not reach ${status}`);
}

test('skill covers ten categories and requires templates only for five',()=>{
 assert.equal(Object.keys(CATEGORIES).length,10);
 assert.deepEqual([...TEMPLATE_REQUIRED].sort(),['guanfu','hat','paofu','quju','ruqun']);
 const prompt=buildMotifPrompt({productId:'ruqun',references:clothing.motifs,scales,baseColor:{name:'石绿',hex:'#71877B'}});
 assert.match(prompt,/衣缘75%、前襟100%、裙摆135%/);
 assert.match(prompt,/服饰底色严格采用石绿 #71877B/);
 assert.match(prompt,/其他采集纹样作为少量辅助和过渡/);
 assert.match(prompt,/纯白背景/);
});

test('Seedream receives ordered reference images',async()=>{
 let body;
 const client=createArkImageClient({apiKey:'test-key',fetchImpl:async(_url,options)=>{
  body=JSON.parse(options.body);
  return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{status:200});
 }});
 await client.generate('测试提示词',[image,image],{watermark:false});
 assert.deepEqual(body.image,[image,image]);
 assert.equal(body.watermark,false);
 assert.equal(body.size,'2K');
});

test('TokenHub submit and query use the documented request shape',async()=>{
 const calls=[];
 const client=createHunyuan3dClient({apiKey:'test-key',fetchImpl:async(url,options)=>{
  calls.push({url,options});
  return new Response(JSON.stringify(url.endsWith('/submit')?{id:'remote-1',status:'queued'}:{status:'completed',data:[]}),{status:200});
 }});
 assert.equal(await client.submit('base64-image'),'remote-1');
 await client.query('remote-1');
 assert.deepEqual(JSON.parse(calls[0].options.body),{model:'hy-3d-3.6',image_base64:'base64-image',generate_type:'Normal',face_count:200000,face_strict_mode:true,tex_res:'2k',tex_fmt:'webp'});
 assert.deepEqual(JSON.parse(calls[1].options.body),{model:'hy-3d-3.6',id:'remote-1'});
});

test('first design uses current template; later edit includes previous image; 3D waits for click',async()=>{
 const assetDir=await mkdtemp(join(tmpdir(),'design3d-test-'));
 const arkCalls=[];let submitted3d=0;
 const middleware=createDesign3dMiddleware({ARK_API_KEY:'ark-test',HUNYUAN_API_KEY:'hy-test'},{
  arkFactory:()=>({generate:async(prompt,images)=>{arkCalls.push({prompt,images});return image;}}),
  hunyuanFactory:()=>({submit:async()=>{submitted3d++;return 'remote-1';},query:async()=>({status:'completed',data:[{type:'glb',url:'https://example.com/model.glb'}]})}),
  fetchImpl:async()=>new Response(glb,{status:200}),wait:async()=>{},assetDir,
 });
 try{
  const first=await call(middleware,'POST','/api/design3d/jobs',{...clothing,request:'让裙摆更轻盈'});
  assert.equal(first.status,202);
  const firstId=first.body.taskId;
  const firstJob=await until(middleware,firstId,'image-ready');
  assert.equal(arkCalls.length,1);
  assert.deepEqual(arkCalls[0].images,[image,image,image]);
  assert.match(arkCalls[0].prompt,/本轮用户要求：让裙摆更轻盈/);
  assert.match(arkCalls[0].prompt,/图1是本次请求提供的空白模板/);
  assert.equal(submitted3d,0);
  assert.deepEqual(await readFile(join(assetDir,`${firstId}.png`)),png);

  const second=await call(middleware,'POST','/api/design3d/jobs',{...clothing,request:'把衣缘改得更简洁',previousTaskId:firstId});
  assert.equal(second.status,202);
  const secondId=second.body.taskId;
  await until(middleware,secondId,'image-ready');
  assert.equal(arkCalls.length,2);
  assert.deepEqual(arkCalls[1].images,[image,image,image,image]);
  assert.match(arkCalls[1].prompt,/图1是上一轮已生成的设计图/);
  assert.match(arkCalls[1].prompt,/图2是本次请求提供的空白模板/);
  assert.match(arkCalls[1].prompt,/本轮用户要求：把衣缘改得更简洁/);
  assert.equal(submitted3d,0);

  const convert=await call(middleware,'POST',`/api/design3d/jobs/${secondId}/convert`);
  assert.equal(convert.status,202);
  const ready=await until(middleware,secondId,'ready');
  assert.equal(submitted3d,1);
  assert.deepEqual((await call(middleware,'GET',ready.model)).body,glb);
  assert.equal(firstJob.model,null);
 }finally{await rm(assetDir,{recursive:true,force:true});}
});

test('cancelled 3D jobs stop polling and can be started again from the design image',async()=>{
 const assetDir=await mkdtemp(join(tmpdir(),'design3d-cancel-'));
 let releaseWait,queries=0;
 const middleware=createDesign3dMiddleware({ARK_API_KEY:'ark-test',HUNYUAN_API_KEY:'hy-test'},{
  arkFactory:()=>({generate:async()=>image}),
  hunyuanFactory:()=>({submit:async()=> 'remote-1',query:async()=>{queries++;return {status:'queued'};}}),
  wait:()=>new Promise(resolve=>{releaseWait=resolve;}),assetDir,
 });
 try{
  const submitted=await call(middleware,'POST','/api/design3d/jobs',clothing);
  const id=submitted.body.taskId;
  await until(middleware,id,'image-ready');
  assert.equal((await call(middleware,'POST',`/api/design3d/jobs/${id}/convert`)).status,202);
  await until(middleware,id,'generating-model');
  for(let i=0;i<50&&!releaseWait;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(releaseWait);
  assert.equal((await call(middleware,'POST',`/api/design3d/jobs/${id}/cancel`)).body.status,'cancelled');
  releaseWait();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal((await call(middleware,'GET',`/api/design3d/jobs/${id}`)).body.status,'cancelled');
  assert.equal(queries,1);
  assert.equal((await call(middleware,'POST',`/api/design3d/jobs/${id}/convert`)).status,202);
 }finally{await rm(assetDir,{recursive:true,force:true});}
});

test('accessories omit templates and invalid requests never call Seedream',async()=>{
 let calls=0;
 const assetDir=await mkdtemp(join(tmpdir(),'design3d-validation-'));
 const middleware=createDesign3dMiddleware({ARK_API_KEY:'ark-test',HUNYUAN_API_KEY:'hy-test'},{
  arkFactory:()=>({generate:async(_prompt,images)=>{calls++;assert.deepEqual(images,[image]);return image;}}),
  hunyuanFactory:()=>({submit:async()=>{throw new Error('unexpected');}}),assetDir,
 });
 try{
  assert.equal((await call(middleware,'POST','/api/design3d/jobs',{...clothing,template:null})).status,400);
  const accessory={productId:'zan',template:null,accessoryColor:'青玉',scales:{表面:100,边缘:100,中心:100},motifs:[{name:'莲花',image,positions:[]}]};
  assert.equal((await call(middleware,'POST','/api/design3d/jobs',{...accessory,template:image})).status,400);
  assert.equal(calls,0);
  const submitted=await call(middleware,'POST','/api/design3d/jobs',accessory);
  assert.equal(submitted.status,202);
  await until(middleware,submitted.body.taskId,'image-ready');
  assert.equal(calls,1);
 }finally{await rm(assetDir,{recursive:true,force:true});}
});

test('an Ark key is sufficient for image preview; 3D conversion needs its own key',async()=>{
 const assetDir=await mkdtemp(join(tmpdir(),'design3d-image-only-'));
 const middleware=createDesign3dMiddleware({ARK_API_KEY:'ark-test'},{
  arkFactory:()=>({generate:async()=>image}),assetDir,
 });
 try{
  const health=await call(middleware,'GET','/api/design3d/health');
  assert.equal(health.body.imageConfigured,true);
  assert.equal(health.body.modelConfigured,false);
  const submitted=await call(middleware,'POST','/api/design3d/jobs',clothing);
  assert.equal(submitted.status,202);
  await until(middleware,submitted.body.taskId,'image-ready');
  assert.equal((await call(middleware,'POST',`/api/design3d/jobs/${submitted.body.taskId}/convert`)).status,503);
 }finally{await rm(assetDir,{recursive:true,force:true});}
});
