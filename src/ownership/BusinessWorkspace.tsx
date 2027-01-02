import TransferInbox from './TransferInbox'
import {activeBusiness,selectBusiness} from './sellerScope.mjs'
import React,{useEffect,useState} from 'react'
import {supabase} from '../supabaseClient'
import {protectedSave,readRecovery} from '../services/recovery'
import {uploadProductImageToR2} from '../services/r2Upload'

type Scope={id:string;generation:number;label:string}
type Row={row_id:string;revision:string;item:any}
const areas=['products','shelf','categories','catalogues','orders','stores','pages','stock']
const field='p-2 border rounded-lg max-w-full bg-white text-sm'
async function rpc(name:string,args={}){
  const {data,error}=await supabase.rpc(name,args)
  if(error) throw Error(error.code==='40001'?'Changed on another device. Compare your draft before retrying.':'Could not verify business access. Reopen the workspace.')
  return data
}
export default function BusinessWorkspace({uid}:{uid:string}){
  const [list,setList]=useState<Scope[]>([]),[index,select]=useState(0),[error,setError]=useState('')
  const scope=list[index]
  return <section className="lg:col-span-2 rounded-2xl bg-white border p-5 space-y-3 text-sm">
    <h2 className="text-lg font-semibold">Business workspace · Staging</h2>
    {!activeBusiness() && <TransferInbox uid={uid}/>}
    <button className={field} type="button" onClick={async()=>{
      setList([]);select(0);setError('')
      try{const rows=await rpc('cs_my_businesses');setList(rows);if(!rows.length)setError('No businesses found.')}
      catch(e){setError((e as Error).message)}
    }}>Load my businesses</button>
    {error && <p role="alert">{error}</p>}
    {scope && <><select className={field} aria-label="Business" value={index} onChange={e=>select(Number(e.target.value))}>
      {list.map((b,i)=><option key={b.id} value={i}>{b.label} · {b.id.slice(0,8)}</option>)}
    </select>
    {!activeBusiness() && <button type="button" className={field} onClick={()=>selectBusiness(scope,uid)}>Open seller workspace</button>}
    <Records key={scope.id+scope.generation} scope={scope} uid={uid}/></>}
  </section>
}
function Records({scope,uid}:{scope:Scope;uid:string}){
  const [area,setArea]=useState('products'),[rows,show]=useState<Row[]>([]),[holds,setHolds]=useState<string[]>([])
  const [pages,page]=useState<string[]>([]),[revision,refresh]=useState(0),[error,warn]=useState(''),[busy,wait]=useState(false)
  const [drafts,recover]=useState<any[]>([])
  const key=['business',uid,scope.id,scope.generation].join(':')
  const args={bid:scope.id,epoch:scope.generation}
  useEffect(()=>{
    let active=true
    const invalidate=()=>{if(!document.hidden)refresh(n=>n+1)}
    window.addEventListener('online',invalidate)
    document.addEventListener('visibilitychange',invalidate)
    show([]);setHolds([]);warn('')
    const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(key):null
    if(channel)channel.onmessage=invalidate
    Promise.all([rpc('cs_business_rows',{...args,area,after_id:pages[pages.length-1]||null}),
      rpc('cs_business_checks',args),readRecovery(key)]).then(([records,checks,saved])=>{
      if(active){show(records);setHolds(checks);recover(saved)}
    }).catch(e=>{if(active)warn(e.message)})
    return ()=>{active=false;channel?.close();window.removeEventListener('online',invalidate);document.removeEventListener('visibilitychange',invalidate)}
  },[area,pages,revision,key])
  async function save(row:Row,edit:{subtitle:string}|{photo:string}){
    wait(true);warn('')
    try{
      await protectedSave(key,{pid:row.row_id,expected:row.revision,...edit},async()=>{
        const base={...args,pid:row.row_id,expected:row.revision}
        if('subtitle' in edit) return rpc('cs_business_subtitle',{...base,...edit})
        const result=await uploadProductImageToR2({productId:row.item.productId,dataUrl:edit.photo,scope})
        return rpc('cs_business_photo',{...base,photo:result.url})
      },true)
      refresh(n=>n+1)
      if(typeof BroadcastChannel==='function'){
        const channel=new BroadcastChannel(key);channel.postMessage('changed');channel.close()
      }
    } catch(e){warn((e as Error).message);recover(await readRecovery(key).catch(()=>[]))}
    finally{wait(false)}
  }
  return <div className="space-y-3">
    {holds.length>0 && <p className="p-3 bg-amber-50">Transfer on hold · {holds.join(' · ')}</p>}
    <select disabled={busy} className={field} aria-label="Records" value={area} onChange={e=>{setArea(e.target.value);page([])}}>
      {areas.map(a=><option key={a} value={a}>{a[0].toUpperCase()+a.slice(1)}</option>)}
    </select>
    <button type="button" className={field} disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh</button>
    {error && <p role="alert">{error}</p>}
    {drafts.map(d=><details key={d.id}><summary>Unconfirmed edit · {d.edits.pid}</summary>
      {d.edits.photo?<img className="w-32" src={d.edits.photo} alt="Local draft"/>:<p>{d.edits.subtitle}</p>}</details>)}
    {rows.slice(0,25).map(r=><div key={r.row_id} className="border-t py-2 break-words">
      <strong>{r.item?.name||r.item?.slug||r.item?.productId||r.row_id}</strong>
      {area==='products'?<div className="flex flex-wrap gap-2 my-1 items-center">
        <span>{r.item.subtitle}</span>
        <button type="button" disabled={busy} className={field} onClick={()=>{
          const subtitle=window.prompt('Product subtitle',r.item.subtitle||'')
          if(subtitle!==null && subtitle!==(r.item.subtitle||''))void save(r,{subtitle})
        }}>Edit subtitle</button>
        <label className={field}>Add gallery image<input disabled={busy} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e=>{
          const f=e.target.files?.[0];if(!f)return
          if(f.size>4000000){warn('Choose an image under 4 MB.');return}
          const reader=new FileReader();reader.onload=()=>void save(r,{photo:String(reader.result)});reader.readAsDataURL(f)
        }}/></label>
      </div>:<details><summary>Details</summary><pre className="whitespace-pre-wrap break-all max-h-48 overflow-auto">{JSON.stringify(r.item,null,2)}</pre></details>}
    </div>)}
    {pages.length>0 && <button type="button" className={field} disabled={busy} onClick={()=>page(pages.slice(0,-1))}>Previous</button>}
    {rows.length>25 && <button type="button" className={field} disabled={busy} onClick={()=>page([...pages,rows[24].row_id])}>Next</button>}
  </div>
}
