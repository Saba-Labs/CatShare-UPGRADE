// Build a separate dependency graph. These replacements never run during the seller build.
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {readFileSync} from 'node:fs';
const local=new Map([
 ['context/AuthContext.tsx','identity.js'],
 ['context/SubscriptionContext.tsx','identity.js'],
 ['context/SyncContext.tsx','identity.js'],
 ['supabaseClient.ts','localClient.js'],
 ['services/r2Upload.ts','uploads.js']
]);
const visitor={
 name:'visitor-services',enforce:'pre',
 load(id){
   const path=id.split('/src/').pop();
   if(local.has(path))return "export * from "+JSON.stringify('/src/demo/'+local.get(path));
   if(path==='services/catalogueTransport.ts'){
     return readFileSync(id,'utf8').replace(/export const deltaEnabled = [^;]+;/,'export const deltaEnabled = false;');
   }
   if(path==='utils/productImages.ts'){
     return readFileSync(id,'utf8').replace(/^const HTTPS_URL = .*$/m,'const HTTPS_URL = /^(https?:|data:image)/i;');
   }
 },
 generateBundle(){
   for(const id of this.getModuleIds()){
     if(id.includes('/node_modules/@supabase/supabase-js/') && this.getModuleInfo(id)?.isIncluded)
       this.error('Visitor bundle unexpectedly includes the cloud client');
   }
 }
};
await build({
 configFile:false,publicDir:false,envDir:false,plugins:[visitor,react()],
 define:{'import.meta.env.VITE_USE_LOCAL_HOMEPAGE_STORE':'"true"','import.meta.env.VITE_OFFLINE_BUILDER':'"true"'},
 build:{emptyOutDir:false,assetsDir:'visitor-assets',target:'esnext',rollupOptions:{input:'visitor.html'}}
});
