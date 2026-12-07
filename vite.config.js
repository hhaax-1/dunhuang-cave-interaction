import {defineConfig,loadEnv} from 'vite';
import {fileURLToPath} from 'node:url';
import {arkImageMiddleware} from './server/ark-image.js';
import {createDesign3dMiddleware} from './server/design3d.js';
export default defineConfig(({mode})=>({
 plugins:[{name:'ai-design-local-api',configureServer(server){
  const env=loadEnv(mode,process.cwd(),'');
  server.middlewares.use(arkImageMiddleware(env));
  server.middlewares.use(createDesign3dMiddleware(env));
 }}],
 build:{rollupOptions:{input:{
 main:fileURLToPath(new URL('./index.html',import.meta.url)),
 editor:fileURLToPath(new URL('./editor.html',import.meta.url)),
}}}
}));
