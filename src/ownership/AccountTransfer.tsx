import TransferChecks from "./TransferChecks"
import React,{useEffect,useState} from 'react'
import {FiRepeat} from 'react-icons/fi'
import {supabase} from '../supabaseClient'

type Review={
 id:string; actor:string; revision:number; other:string; role:'sender'|'recipient'
 phase:'ready'|'requested'|'reviewed'|'withdrawn'; counts:Record<string,number>
 captured:string; expires:string; connections:string[]; theme:boolean; subscription:boolean; storeOpen:boolean
}
const areas:Record<string,string>={
 products:'Products',deleted_products:'Shelf',orders:'Orders',categories:'Categories',
 catalogues_definition:'Catalogue records',warehouses:'Warehouses',stores:'Stores',
 store_homepage_configs:'Homepage records',user_settings:'Settings records',fields_definition:'Field records'
}
const button='rounded-xl border px-3 py-2 min-h-[44px] font-semibold disabled:opacity-50'
export default function AccountTransfer({uid}:{uid:string}){
 const [row,set]=useState<Review|null>(null)
 const [busy,wait]=useState(false),[msg,say]=useState('')
 async function refresh(action?:'request'|'review'|'withdraw'){
   if(busy)return
   set(null)
   wait(true);say('')
   try{
     if((await supabase.auth.getSession()).data.session?.user.id!==uid)throw Error()
     if(action&&row){
       const {error}=await supabase.rpc('cs_review_action',{
         pair_id:row.id,expected_revision:row.revision,action_name:action
       })
       if(error)throw error
     }
     const {data,error}=await supabase.rpc('cs_business_review')
     if(error||data&&data.actor!==uid)throw Error()
     set(data)
     if(!data)say('No active ownership review for this login.')
   }catch{
     set(null);say('Could not verify the current review. Refresh before trying again.')
   }finally{wait(false)}
 }
 useEffect(()=>{if(window.location.hash==='#transfer')void refresh()},[uid])
 const sender=row?.role==='sender'
 return <details id="transfer" open={window.location.hash==='#transfer'}
    onToggle={e=>{if(e.currentTarget.open&&!row&&!busy&&!msg)void refresh()}}
    className="rounded-2xl border bg-white p-4 text-sm dark:bg-slate-900">
   <summary className="cursor-pointer font-semibold"><FiRepeat className="inline mr-2"/>Transfer ownership</summary>
   <div className="space-y-3 pt-3 break-words">
    <p className="rounded-xl bg-amber-50 p-3 text-amber-950"><strong>Ownership unchanged</strong><br/>
      The Aurora Boutique test covered sample data only. Your live workspace stays with you during review.</p>
    {row&&<>
     <p className="break-all">{sender?'Proposed recipient':'Proposed sender'}<br/><strong>{row.other}</strong></p>
     <details open><summary className="cursor-pointer font-semibold">Your account snapshot</summary>
      <p className="my-1 text-xs">{new Date(row.captured).toLocaleString()}</p>
      <dl>{Object.entries(areas).map(([key,label])=><div key={key} className="flex justify-between border-b py-1">
        <dt>{label}</dt><dd>{row.counts['public.'+key]}</dd></div>)}</dl>
      <p className="mt-2">{[...row.connections,row.subscription&&'Active plan',row.theme&&'Private Blush',row.storeOpen&&'Live store'].filter(Boolean).join(' · ')}</p>
     </details>
     <p><strong>Proposed scope</strong><br/>Business records, images, store, Razorpay, Shiprocket, CatShare plan and private Blush access. The recipient’s existing settings stay separate.</p>
     {row.phase==="reviewed"&&<TransferChecks uid={uid} pair={row.id} revision={row.revision} sender={sender}/>}
     <p>Live transfer is locked pending restore, media, device sync and service checks. Reviewing this scope grants no access and moves no data.</p>
     <p role="status" className="font-semibold">{row.phase==='reviewed'?'Scope reviewed by both parties. Fresh approvals will be required for a live move.':
       row.phase==='requested'?'Waiting for recipient review.':row.phase==='withdrawn'?'Review withdrawn.':'Ready for sender review.'}</p>
     {sender&&['ready','withdrawn'].includes(row.phase)&&<button type="button" className={button+' bg-blue-600 text-white'} disabled={busy} onClick={()=>refresh('request')}>Request review</button>}
     {!sender&&row.phase==='requested'&&<button type="button" className={button+' bg-blue-600 text-white'} disabled={busy} onClick={()=>refresh('review')}>Mark scope reviewed</button>}
     {['requested','reviewed'].includes(row.phase)&&<button type="button" className={button} disabled={busy} onClick={()=>refresh('withdraw')}>Withdraw review</button>}
     <p className="text-xs">Review expires {new Date(row.expires).toLocaleString()}</p>
    </>}
    <button type="button" className={button+' w-full'} disabled={busy} onClick={()=>refresh()}>{busy?'Checking…':'Refresh review'}</button>
    <p role="status">{msg}</p>
   </div>
 </details>
}
