import React, { useState } from 'react'
import { transition } from './flow.mjs'

const sample = {
  owner: { id: 'owner', verified: true },
  recipient: { id: 'buyer', verified: true, occupied: false },
  workspace: { id: 'studio', owner: 'owner', version: 1, pendingSync: false, billing: false, integrations: false },
  request: null, history: []
}
const labels = {invite:'Invitation created', accept:'Recipient accepted', confirm:'Ownership transferred', cancel:'Owner cancelled', decline:'Recipient declined', expire:'Invitation expired'}
export default function TransferPreview() {
  const [data, update] = useState<any>(sample)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const done = data.workspace.owner === 'buyer'
  const step = done ? 3 : !data.request ? 0 : data.request.accepted ? 2 : 1
  function run(action: string) {
    const now = action === 'expire' ? data.request.expires : Date.now()
    const id = ['accept','decline'].includes(action) ? 'buyer' : 'owner'
    try {
      update(transition({...data,workspace:{...data.workspace,pendingSync:busy}}, action,
        {id, signedInAt:now, nonce:crypto.randomUUID()}, now))
      warn('')
    } catch (e) { warn((e as Error).message) }
  }
  return <section className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 p-5 text-sm text-slate-800">
    <div className="flex flex-wrap gap-2 items-center justify-between">
      <h2 className="text-lg font-semibold">Transfer store ownership</h2>
      <span className="bg-blue-50 text-blue-800 rounded-lg px-3 py-1">Practice only</span>
    </div>
    <p className="my-3 text-slate-600">Try both roles with sample accounts. Sign-ins are simulated. Nothing is sent or saved.</p>
    <div className="rounded-xl bg-slate-50 p-4">
      <strong>Aurora Boutique</strong><p>Business ID · {data.workspace.id}</p>
      <p className="my-1">20 products · 48 orders · 1 warehouse</p>
      <p>Owner · {done ? 'buyer' : 'owner'}@example.com</p>
    </div>
    <div aria-live="polite" className="my-4">
      <strong>{['1 of 3 · Owner invitation','2 of 3 · Recipient review','3 of 3 · Final owner approval','Practice transfer complete'][step]}</strong>
      <p className="mt-1">{[
        'Invite buyer@example.com to take over this shop. The invitation expires in 24 hours.',
        'As buyer@example.com, accept this shop as a separate business. Your existing shop and settings stay unchanged.',
        'Give buyer@example.com control of the store, catalogue, stock and orders. The previous owner will lose access. Google logins and payment credentials stay separate.',
        'The buyer now has two separate businesses. The sender has a fresh workspace. Your real account is unchanged.'
      ][step]}</p>
    </div>
    {!done && <label className="flex gap-2 items-center mb-3"><input type="checkbox" checked={busy} onChange={e=>{setBusy(e.target.checked);warn('')}}/>Simulate unsynced changes</label>}
    {error && <p role="alert" className="text-red-700 mb-3">{error}</p>}
    <div className="flex gap-3 flex-wrap">
      {done ? <button className="text-blue-700 font-semibold" onClick={()=>{update(sample);setBusy(false)}}>Start again</button> :
      <button type="button" className="px-4 py-3 bg-blue-600 text-white font-semibold rounded-xl" onClick={()=>run(['invite','accept','confirm'][step])}>
        {['Try sending invitation','Try accepting','Confirm practice transfer'][step]}</button>}
      {step === 1 && <button type="button" onClick={()=>run('decline')}>Decline</button>}
      {data.request && <><button type="button" onClick={()=>run('cancel')}>Cancel invitation</button>
        <button type="button" onClick={()=>run('expire')}>Simulate expiry</button></>}
    </div>
    {data.history.length > 0 && <ol className="border-t mt-4 pt-3 text-slate-600">{data.history.map((event,i)=><li key={i}>{i+1}. {labels[event.action]}</li>)}</ol>}
  </section>
}
