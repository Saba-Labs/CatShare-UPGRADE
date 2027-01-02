import React, {useState} from 'react'
import {FiRepeat, FiChevronDown} from 'react-icons/fi'
import {supabase} from '../supabaseClient'

type Shop = {
  id:string; version:number; sender:boolean; owner:boolean; other:string|null
  state:'ready'|'invited'|'accepted'|'completed'; expires:string|null
  sample:null|{name:string; products:string[]; catalogue:string; orders:string[]}
}
type Action='list'|'invite'|'accept'|'confirm'|'cancel'|'decline'
const button='min-h-[44px] rounded-xl px-4 py-2 font-semibold disabled:opacity-50'
const primary=button+' bg-blue-600 text-white hover:bg-blue-700'
export default function AccountTransfer({uid}:{uid:string}){
  const [open,toggle]=useState(()=>window.location.hash==='#transfer')
  const [shops,setShops]=useState<Shop[]>([])
  const [busy,wait]=useState(false)
  const [message,say]=useState('')
  const [email,edit]=useState('')
  const [review,select]=useState('')
  async function run(op:Action='list',row?:Shop){
    if(busy)return
    wait(true);say('');select('')
    try{
      const session=await supabase.auth.getSession()
      if(session.data.session?.user.id!==uid)throw Error('Sign in again')
      const {data,error}=await supabase.rpc('cs_trial_transfer',{
        op,shop:row?.id??null,version:row?.version??null,address:op==='invite'?email.trim():null
      })
      if(error)throw error
      if(!Array.isArray(data))throw Error('Invalid response')
      setShops(data);edit('')
      if(!data.length)say('This login has no approved test store or invitation.')
      else if(op==='invite')say('Invitation saved. The recipient can sign in and open Transfer ownership here.')
      else if(op==='accept')say('Accepted. The sender must sign in again and confirm.')
      else if(op==='cancel'||op==='decline')say('Invitation closed. Ownership is unchanged.')
    }catch(e){
      setShops([])
      const err=e as {code?:string;message?:string}
      say(err.code==='PGRST202'||err.code==='42883'?'The two-account test is not enabled on this preview yet.':
          err.message==='Sign in again'?'Sign out and sign back in, then reopen Transfer ownership. Each approval needs a fresh login.':
          err.message==='Use the approved recipient'?'Enter the email approved for this test.':
          'Could not verify the transfer. Check your connection and refresh before trying again.')
    }finally{wait(false)}
  }
  return <section id="transfer" className="rounded-2xl border bg-white text-sm text-slate-800 shadow-sm">
    <button type="button" aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left" onClick={()=>toggle(!open)}>
      <FiRepeat className="h-10 w-10 shrink-0 rounded-xl bg-blue-50 p-2.5 text-blue-700"/>
      <span className="flex-1"><strong className="block">Transfer ownership</strong>
        <span className="text-xs text-slate-500">Send or review an invitation</span></span>
      <FiChevronDown className={open?'rotate-180':''}/>
    </button>
    {open && <div className="space-y-3 border-t p-4">
      <p className="rounded-xl bg-blue-50 p-3 text-blue-900"><strong>Test store only</strong><br/>
        Two approved logins can transfer a sample store. Your live store and Google account stay unchanged.</p>
      <button type="button" disabled={busy} className={button+' w-full border'} onClick={()=>run()}>
        {busy?'Checking…':shops.length?'Refresh status':'Check transfers'}</button>
      <div role="status">{message}</div>
      {shops.map(row=>{
        const expired=row.expires && Date.parse(row.expires)<=Date.now()
        const act=(op:Action,label:string,secondary=false)=><button type="button" disabled={busy}
          className={secondary?button+' text-slate-600':primary} onClick={()=>run(op,row)}>{label}</button>
        return <article key={row.id} className="space-y-3 border-t pt-3">
          <h3 className="font-bold">{row.sample?.name||'Aurora Boutique'}</h3>
          <p className="text-xs text-slate-500">Test store · {row.id.slice(0,8)}</p>
          {row.sample && <details><summary className="cursor-pointer text-blue-700">View test catalogue and orders</summary>
            <p>{row.sample.catalogue} · {row.sample.products.join(', ')}</p><p>{row.sample.orders.join(', ')}</p></details>}
          {row.other && <p className="break-all">{row.sender?'Recipient':'Sender'} · {row.other}</p>}
          {row.state==='completed'?<strong>{row.owner?'Transfer complete. You now own this test store.':'Transfer complete. Your access to this test catalogue has ended.'}</strong>:
           row.state==='ready'?row.sender?<form className="space-y-3" onSubmit={e=>{e.preventDefault();run('invite',row)}}>
            <label className="block">Recipient’s CatShare email
              <input type="email" required autoComplete="off" value={email} onChange={e=>edit(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-3 text-base"/></label>
            <button type="submit" disabled={busy} className={primary}>Send in-app invitation</button>
          </form>:<p>Waiting for the sender to invite you.</p>:
          <div className="space-y-3">
            <p>{expired?'Invitation expired':row.expires?'Expires '+new Date(row.expires).toLocaleString():''}</p>
            {!expired && (row.state==='invited'?row.sender?<p>Waiting for acceptance</p>:act('accept','Accept invitation'):
              !row.sender?<p>Waiting for final confirmation</p>:review===row.id?
              <div className="space-y-2 rounded-xl bg-amber-50 p-3"><p>You will lose access to this test catalogue and its orders. Check the recipient above.</p>
                {act('confirm','Confirm transfer')}<button type="button" className={button} onClick={()=>select('')}>Back</button></div>:
              <button type="button" className={primary} onClick={()=>select(row.id)}>Review transfer</button>)}
            {row.sender?act('cancel','Cancel invitation',true):act('decline','Decline',true)}
          </div>}
        </article>
      })}
    </div>}
  </section>
}
