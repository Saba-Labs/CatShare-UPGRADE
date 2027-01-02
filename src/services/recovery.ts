import {activeBusiness} from '../ownership/sellerScope.mjs'
// Never replay an ambiguous save automatically. Keep a local copy until confirmation or explicit dismissal.
interface Recovery { id:string; uid:string; created:number; edits:unknown }
export const recoveryEvent='catshare:recovery-changed';
function database():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const scope=activeBusiness()
    const suffix=scope ? ':'+scope.uid+':'+scope.id+':'+scope.generation : ''
    const request=indexedDB.open('catshare-unconfirmed-edits'+suffix,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('edits',{keyPath:'id'}).createIndex('uid','uid');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}
async function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await database();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('edits',mode);
      const request=run(tx.objectStore('edits'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}
export async function readRecovery(uid:string):Promise<Recovery[]>{
  return transaction('readonly',s=>s.index('uid').getAll(uid));
}
export async function dismissRecovery(id:string){
  await transaction('readwrite',s=>s.delete(id));
  window.dispatchEvent(new Event(recoveryEvent));
}
export async function protectedSave<T>(uid:string,edits:unknown,action:()=>Promise<T>,requireBackup=false):Promise<T>{
  const id=crypto.randomUUID();
  let stored=false;
  try { await transaction('readwrite',s=>s.put({id,uid,created:Date.now(),edits})); stored=true; }
  catch { /* Browsers may disable IndexedDB. Live saves can still succeed. */ }
  if((requireBackup || activeBusiness()) && !stored) throw Error('Save stopped. Local recovery storage is unavailable.');
  let result:T;
  try { result=await action(); }
  catch(error){
    if(!stored) throw Error('Cloud save unconfirmed and device backup unavailable. Keep this tab open and copy your edits.');
    window.dispatchEvent(new Event(recoveryEvent));
    throw error;
  }
  if(stored) await dismissRecovery(id).catch(()=>{});
  return result;
}
