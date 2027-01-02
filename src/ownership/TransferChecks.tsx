import React,{useEffect,useState} from 'react'
import {supabase} from '../supabaseClient'
import {readRecovery,recoveryEvent} from '../services/recovery'
import {referenceReader,describeFailure} from './referenceMedia.mjs'
import {reviewArchive} from './reviewArchive.mjs'

export default function TransferChecks({uid,pair,revision,sender}:{uid:string,pair:string,revision:number,sender:boolean}){
 const [report,set]=useState<{sessions:number,changed:boolean,matches:boolean,queued:number}|null>(null)
 const [partial,choose]=useState(false)
 const [note,say]=useState(''),[busy,wait]=useState(false)
 useEffect(()=>{
   let live=true
   const invalidate=()=>{if(live){set(null);say('Refresh review to check for changes.')}}
   window.addEventListener(recoveryEvent,invalidate)
   const check=async()=>{
     try{
       const {data,error}=await supabase.rpc('cs_review_readiness')
       if(error||!data||data.actor!==uid||data.id!==pair||data.revision!==revision)throw Error()
       const queued=(await readRecovery(uid)).length
       if(live)set({sessions:data.sessions,changed:data.changed,matches:data.matches,queued})
     }catch{if(live)say('Checks unavailable. Reopen the review while online.')}
   }
   void check()
   return ()=>{live=false;window.removeEventListener(recoveryEvent,invalidate)}
 },[uid,pair,revision])
 async function backup(file?:File){
   if(busy)return
   let step='Listing cloud images'
   wait(true);say('Checking cloud files…')
   try{
     const call=async(body:any)=>{
       const session=(await supabase.auth.getSession()).data.session
       if(session?.user.id!==uid)throw Error('SESSION')
       const res=await fetch('/api/get-upload-url',{method:'POST',redirect:'error',cache:'no-store',
        headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({...body,pair,revision}),signal:AbortSignal.timeout(30000)})
       if(!res.ok){
         const info=await res.json().catch(()=>null)
         throw Error(info?.code||(res.status===401?'SESSION':'HTTP_'+res.status))
       }
       return body.reviewMedia==='index'?res.json():new Uint8Array(await res.arrayBuffer())
     }
     const reader=partial?referenceReader(uid,async()=>{
       const {data,error}=await supabase.rpc('cs_review_readiness')
       if(error||data?.id!==pair||data?.revision!==revision)throw Error('STALE')
       return data
     }):call
     let count=0
     const result=await reviewArchive(async(body:any)=>{
        step=body.reviewMedia==='index'?(count?'Rechecking folder list':'Listing cloud images'):'Reading file '+(count+1)
        const value=await reader(body)
        if(!count&&body.reviewMedia==='index'&&file)step='Opening saved ZIP'
        return value
     },(n,total)=>{count=n;say('Checked '+n+' of '+total+' files…')},file)
     if((await supabase.auth.getSession()).data.session?.user.id!==uid)throw Error()
     if(file)say(partial?result.count+' referenced images matched. Full folder coverage remains unverified.':result.count+' files matched Cloudflare, including '+result.referenced+' referenced photos. Keep this ZIP safe.')
     else{
       const a=document.createElement('a')
       a.href=URL.createObjectURL(result.blob!)
       a.download=(partial?'CatShare-referenced-':'CatShare-media-')+pair.slice(0,8)+'.zip'
       a.click()
       setTimeout(()=>URL.revokeObjectURL(a.href),60000)
       say('Choose the saved ZIP below to verify the download.')
     }
   }catch(error){say(describeFailure(error,step))}
   finally{wait(false)}
 }
 return <section className="rounded-xl border p-3 space-y-2">
   <strong>Transfer checks</strong>
   {report?<><p>{report.matches?'Account records match the latest snapshot.':'Records changed. A new snapshot is required.'}</p>
    {report.changed&&<p>Updated since the original review. New approval required before transfer.</p>}
    <p>{report.queued} unconfirmed edits in this browser. {report.sessions} sign-in sessions. Other devices still need checking.</p>
    {sender&&report.matches&&<>
     <label className="block">Backup type
       <select className="w-full rounded-lg border p-2 bg-transparent" disabled={busy} value={partial?'refs':'full'}
        onChange={e=>{choose(e.target.value==='refs');say('')}}>
         <option value="full">Full media folders</option>
         <option value="refs">Referenced images only</option>
       </select>
     </label>
     {partial&&<p className="text-xs">Includes only images linked in the reviewed records. This cannot clear the full backup check.</p>}
     <button type="button"  disabled={busy} onClick={()=>backup()} className="w-full rounded-xl bg-blue-600 text-white py-3 font-semibold disabled:opacity-50">{partial?'Download image ZIP':'Download media ZIP'}</button>
     <label className="block">Verify saved ZIP<input disabled={busy} className="block w-full text-xs py-2" type="file" accept=".zip" onChange={e=>{
       const file=e.target.files?.[0];e.target.value='';if(file)void backup(file)
     }}/></label>
     <p className="text-xs">Media only. The ZIP stays on this device. Verification reads Cloudflare again.</p>
    </>}
   </>:!note&&<p>Checking account…</p>}
   <p role="status">{note}</p>
   {!partial&&!busy&&note.includes(' — ')&&<button type="button" className="text-blue-600" onClick={()=>{choose(true);say('')}}>Try referenced images only</button>}
 </section>
}
