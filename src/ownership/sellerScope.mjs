import {deviceSession} from './device.mjs'
let device
export function deviceAccess(){
  if(!device)throw Error('Business access required')
  return device.access()
}
export async function verifyShare(){
  if(!businessStage())return
  if(!device)throw Error('Select a business before sharing')
  if(navigator.onLine)await device.refresh()
  device.access()
}
// The selector is a hint. Authority always comes from the signed-in session
// and the database's current ownership generation. Never switch in place.
export const selector='catshare:business-selection:v1'
let current
export const activeBusiness=()=>current
export const businessStage=()=>Boolean(import.meta.env && import.meta.env.OWNERSHIP_PREVIEW && import.meta.env?.VITE_CS_BUSINESS_STAGE==='1')
export function selectBusiness(scope,uid){
  sessionStorage.setItem(selector,JSON.stringify({id:scope.id,generation:scope.generation,uid}))
  location.assign('/')
}

export function scopedStorage(storage,prefix){
  const keys=()=>Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k?.startsWith(prefix)).map(k=>k.slice(prefix.length))
  const api={
    getItem:key=>storage.getItem(prefix+key),
    setItem:(key,value)=>storage.setItem(prefix+key,value),
    removeItem:key=>storage.removeItem(prefix+key),
    key:index=>keys()[index]??null,
    clear:()=>keys().forEach(k=>storage.removeItem(prefix+k)),
    get length(){return keys().length}
  }
  return new Proxy(api,{
    get:(o,k)=>k in o || typeof k!=='string'?o[k]:api.getItem(k)??undefined,
    set:(_,k,v)=>{api.setItem(k,v);return true},
    deleteProperty:(_,k)=>{api.removeItem(k);return true},
    ownKeys:()=>keys(),
    getOwnPropertyDescriptor:(_,k)=>api.getItem(k)!==null?{configurable:true,enumerable:true,value:api.getItem(k)}:undefined
  })
}

export async function mountSeller(client){
  const tab=window.sessionStorage
  const value=tab.getItem(selector)
  if(!value)return
  const requested=JSON.parse(value)
  const verify=async()=>{
    const {data:{session}}=await client.auth.getSession()
    if(!session || requested.uid!==session.user.id)throw Error('Login changed')
    const {data,error}=await client.rpc('cs_device_open',{bid:requested.id,epoch:requested.generation})
    if(error||!data)throw Error('Business access unavailable')
    return data
  }
  const started=Date.now()
  const ns=await verify()
  current=Object.freeze({...requested,namespace:ns})
  const prefix='cs-stage:'+current.uid+':'+current.id+':'+current.generation+':'
  // The Supabase client has captured its original auth storage before this
  // point. Seller modules load afterwards. Do not copy legacy app caches.
  for(const key of ['localStorage','sessionStorage']){
    Object.defineProperty(window,key,{value:scopedStorage(window[key],prefix),configurable:true})
  }
  const close=()=>{tab.removeItem(selector);location.replace('/settings/account')}
  device=deviceSession(current,verify,close,Date.now,started)
  const refresh=()=>{if(navigator.onLine)void device.refresh().catch(()=>{})}
  client.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'||(session && session.user.id!==current.uid))device.revoke()
  })
  window.addEventListener('online',refresh)
  window.addEventListener('pageshow',event=>{if(event.persisted)refresh()})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('cs-stage:handover'):null
  if(channel)channel.onmessage=event=>{if(event.data===current.id)refresh()}
  const timer=setInterval(()=>{if(!document.hidden && navigator.onLine)refresh()},240000)
  window.addEventListener('pagehide',event=>{if(!event.persisted){clearInterval(timer);channel?.close()}})
  return device.revoke
}

const owners={
  products:'user_id',deleted_products:'user_id',catalogues_definition:'user_id',
  categories:'user_id',category_covers:'owner_id',variant_libraries:'owner_id',fields_definition:'user_id',
  product_history:'user_id',user_settings:'user_id',stores:'seller_user_id',orders:'seller_user_id',
  order_payments:'seller_user_id',order_shipments:'seller_user_id',warehouses:'user_id',
  inventories:'user_id',inventory_levels:'user_id',inventory_movements:'user_id',share_links:'seller_user_id',
  store_homepage_configs:null
}
export function sellerRequest(scope,url,init){
  const u=new URL(url)
  const path=u.pathname.split('/rest/v1/')[1]
  if(!scope||!path)return {url,init}
  if(device && path!=='rpc/cs_device_open')device.access()
  const headers=new Headers(init.headers)
  headers.set('x-cs-business',scope.id)
  headers.set('x-cs-generation',String(scope.generation))
  headers.delete('x-user-id')
  let body=init.body
  if(path.startsWith('rpc/')){
    const rpc=path.slice(4)
    if(['cs_snapshot_v1','cs_commit_v1'].includes(rpc)){
      u.pathname=u.pathname.replace(rpc,rpc.replace('_v1','_business'))
      const args=JSON.parse(body||'{}')
      if(rpc==='cs_commit_v1'){
        if(args.owner_id!==scope.uid)throw Error('Account changed')
        args.owner_id=scope.namespace
      }
      body=JSON.stringify(args)
    }else if(['ensure_default_warehouse','adjust_inventory_level','adjust_inventory_levels_batch','transfer_inventory',
      'apply_order_inventory','restore_order_inventory'].includes(rpc)){
      u.pathname=u.pathname.replace(rpc,'cs_stock_business')
      body=JSON.stringify({operation:rpc,args:JSON.parse(body||'{}')})
    }else if(!['cs_device_open','cs_originals','cs_my_businesses','cs_business_checks','cs_business_rows','cs_business_photo','cs_business_subtitle','cs_media_namespace'].includes(rpc)){
      throw Error('This operation is unavailable in isolated staging')
    }
  }else if(Object.hasOwn(owners,path)){
    const col=owners[path]
    if(col && u.searchParams.has(col)){
      const filter=u.searchParams.get(col)
      if(filter!=='eq.'+scope.uid && filter!=='eq.'+scope.namespace)throw Error('Account filter changed')
      u.searchParams.set(col,'eq.'+scope.namespace)
    }
    if(body && col){
      const rows=JSON.parse(body)
      for(const row of Array.isArray(rows)?rows:[rows]){
        if(Object.hasOwn(row,col)){
          if(row[col]!==scope.uid && row[col]!==scope.namespace)throw Error('Account changed')
          row[col]=scope.namespace
        }
      }
      body=JSON.stringify(rows)
    }
  }else if(path!=='user_subscriptions'||!['GET','HEAD'].includes(init.method||'GET')){
    throw Error('Unavailable in business staging')
  }
  return {url:u.href,init:{...init,headers,body}}
}
