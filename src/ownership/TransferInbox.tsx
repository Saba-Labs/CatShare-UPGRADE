import React,{useState} from 'react'
import {supabase} from '../supabaseClient'

type Entry={business:string; epoch:number; recipient:string; sender:string;
 request_id:string|null; accepted:boolean; expires:string|null; cleared:boolean}

export default function TransferInbox({uid}:{uid:string}){
 const [entries,set]=useState<Entry[]>([]),[busy,wait]=useState(false),[note,say]=useState('')
 async function run(entry?:Entry,step?:string){
   if(busy)return
   if(step==='confirm' && entry && !window.confirm(
     'Transfer test business '+entry.business+' to '+entry.recipient+'? This login will lose access.'))return
   wait(true);say('')
   try{
     if(entry && step){
       const {error}=await supabase.rpc('cs_transfer_step',{bid:entry.business,epoch:entry.epoch,
         target:entry.recipient,expected:entry.request_id,step})
       if(error)throw error
       set([])
       if(step==='confirm'){
         if(typeof BroadcastChannel==='function'){
           const channel=new BroadcastChannel('cs-stage:handover')
           channel.postMessage(entry.business);channel.close()
         }
         window.location.reload()
         return
       }
     }
     const {data,error}=await supabase.rpc('cs_transfer_list')
     if(error)throw error
     set(data||[])
     say(!data?.length?'No pending invitations or approved test transfers.':step==='accept'?
       'Accepted. The sender must sign in again to confirm.':step==='invite'?'Invitation sent to the recipient’s test account.':'')
   }catch(e){
     set([])
     const reason=String((e as Error)?.message)
     say(/sign in again/i.test(reason)?'Sign out and sign in again to approve this step.':
       'Unable to verify the transfer status. Refresh and check the device, backup and account approvals before retrying.')
   }finally{wait(false)}
 }
 const style='rounded-lg border py-2 px-3 disabled:opacity-50'
 return <details className="border-t pt-3">
   <summary className="cursor-pointer font-semibold">Test transfers</summary>
   <p className="py-2">Only pre-approved test pairs appear here. Approved CatShare plan, payment, shipping and private theme access follow the test business. Sign in again before each approval.</p>
   <button type="button" className={style} disabled={busy} onClick={()=>run()}>Check transfers</button>
   <p role="status">{note}</p>
   {entries.map(item=>{
     const sender=item.sender===uid
     const expired=item.expires && Date.parse(item.expires)<=Date.now()
     const action=(step:string,label:string)=><button type="button" disabled={busy} className={style}
       onClick={()=>run(item,step)}>{label}</button>
     return <article key={item.business} className="my-3 p-3 rounded-xl border break-all space-y-2">
       <strong>Business {item.business}</strong>
       <p>From {item.sender}</p><p>To {item.recipient}</p>
       {item.expires && <p>Expires {new Date(item.expires).toLocaleString()}</p>}
       {expired||!item.cleared?<p>Approval expired or data changed. A new review is required.</p>:
        !item.request_id?action('invite','Invite recipient'):
        item.accepted?sender?action('confirm','Confirm transfer'):<p>Waiting for sender confirmation</p>:
        sender?<p>Waiting for acceptance</p>:action('accept','Accept invitation')}
       {item.request_id && (sender?action('cancel','Cancel invitation'):action('decline','Decline'))}
     </article>
   })}
 </details>
}
