import {activeBusiness} from '../ownership/sellerScope.mjs'
import { protectedSave } from './recovery';
import { CatalogueDelta } from './catalogueDelta';
import { getSupabaseClient } from '../supabaseClient';
import { assertProductsHaveCloudImageUrlForSync } from '../utils/syncImageValidation';

// Apply to every theme on the review deployment. Production stays on its existing client.
export const deltaEnabled = Boolean(activeBusiness()) || typeof location !== 'undefined' &&
  location.hostname === 'cat-share-upgrade-git-feature-cf53df-bazelwings-7854s-projects.vercel.app';
let instance: CatalogueDelta | undefined;
export function catalogue(uid:string) {
  if(!instance || instance.uid!==uid) instance=new CatalogueDelta(uid);
  return instance;
}
export function clearCatalogue() {
  if(instance) {
    try { sessionStorage.removeItem('cs:delta:1:'+instance.uid); } catch {}
  }
  instance=undefined;
}
export async function snapshot(uid:string,signal?:AbortSignal) {
  const current=catalogue(uid);
  const rows=await current.load(async known=>{
    const req=getSupabaseClient().rpc('cs_snapshot_v1',{known});
    if(signal) req.abortSignal(signal);
    const {data,error}=await req;
    if(current!==instance || error || !data) throw Error('Catalogue unavailable. Your local copy is unchanged.');
    const scope=activeBusiness()
    if(scope){
      if(uid!==scope.uid || data.owner!==scope.namespace)throw Error('Workspace changed')
      data.owner=uid
      for(const entry of data.rows){
        if(entry.row){
          if(entry.row.business_id!==scope.id || entry.row.user_id!==scope.namespace)throw Error('Unexpected business')
          entry.row.user_id=uid
        }
      }
    }
    return data;
  },signal);
  return rows.map(data=>({data,error:null}));
}

export async function sendChanges(uid:string,changes:any[]) {
  const {data,error}=await getSupabaseClient().rpc('cs_commit_v1',{owner_id:uid,changes});
  if(error || !data) throw Error(error?.code==='P0001' || error?.code==='23505'
    ? 'Another device changed the catalogue. Save stopped. Compare your edits before retrying.'
    : 'Cloud save unconfirmed. Keep your edits and check the cloud before retrying.');
  return data;
}
export async function saveChanges(uid:string,active:any[],deleted:any[],order=active,skipCheck=false) {
  if(!skipCheck && active.length) assertProductsHaveCloudImageUrlForSync(active,'syncProducts');
  if(deleted.length) assertProductsHaveCloudImageUrlForSync(deleted,'syncDeletedProducts');
  await protectedSave(uid,{active,deleted},()=>catalogue(uid).save(active,deleted,order,sendChanges));
}
