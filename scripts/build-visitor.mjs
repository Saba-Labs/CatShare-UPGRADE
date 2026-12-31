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
   if(path==='components/DesktopWorkspace.tsx'||path==='CatalogueApp.tsx'){
     return readFileSync(id,'utf8').replace(/https:\/\/cdn\.builder\.io[^"]*f76700758c784ae1b7f01d6405d61f53[^"]*/g,'/icons/icon-192.png');
   }
   if(local.has(path))return "export * from "+JSON.stringify('/src/demo/'+local.get(path));
   if(path==='services/catalogueTransport.ts'){
     return readFileSync(id,'utf8').replace(/export const deltaEnabled = [^;]+;/,'export const deltaEnabled = false;');
   }
   if(path==='services/homepageService.ts'){
     return readFileSync(id,'utf8').replace('if (isPersistedStoreId(local.storeId))', 'if (false)')
       .replace('if (!isPersistedStoreId(storeId)) return null;', 'return localGetHomepageConfig(storeId);');
   }
   if(path==='components/HomepageBuilder/HomepageBuilder.tsx'){
     return readFileSync(id,'utf8')
       .replace('Drafts save on this device — Publish pushes the live site to Supabase so your subdomain stays in sync.', 'Demo mode · Drafts and published previews stay in this browser.')
       .replace('Site published — customers will see your latest changes','Saved a local preview. No public site was changed.')
       .replace('to update the live storefront','to update the demo storefront')
       .replace('await syncBrandToBusinessProfileCloud();','');
   }
   if(path==='variants/optionPhotos.ts'||path==='variants/ManageVariants.tsx'){
     return readFileSync(id,'utf8').replaceAll(String.raw`/^https:\/\//i`,'/^(https:|data:image)/i');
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
 build:{cssCodeSplit:false,emptyOutDir:false,assetsDir:'visitor-assets',target:'esnext',rollupOptions:{input:'visitor.html'}}
});
