// Phase one is a strict one-to-one bridge. Never infer ownership from storage.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export function checkedBusiness(actor,row){
 if(!uuid.test(actor)||!uuid.test(row?.id)||row.namespace!==actor||row.generation!==1||row.id===actor)
   throw Error('Unverified business binding')
 return Object.freeze({id:row.id,namespace:row.namespace,generation:1})
}
export function identityCache(){
 let slot
 function clear(){slot=undefined}
 function resolve(uid,read){
   if(!uuid.test(uid))return Promise.resolve(null)
   if(slot?.uid===uid)return slot.task
   const current={uid}
   slot=current
   current.task=Promise.resolve().then(read).then(row=>{
     if(slot!==current)return null
     current.value=checkedBusiness(uid,row)
     return current.value
   }).catch(()=>{if(slot===current)clear();return null})
   return current.task
 }
 // For legacy disk paths and sync while ownership changes are locked.
 // Offline callers retain their original directory. Never substitute a different login.
 const namespace=uid=>slot?.uid===uid&&slot?.value ? slot.value.namespace : uid
 return {resolve,clear,namespace}
}
export const identity=identityCache()
