import {loginBusiness} from './loginBusiness.mjs'
// Ordinary uploads resolve the login's existing storage namespace.
// Explicit scope switching stays limited to the isolated preview bucket.
// A scoped request can never fall back to legacy UID storage.
export async function mediaOwner(headers,uid,env=process.env,request=fetch) {
  const bid=headers['x-cs-business'], raw=headers['x-cs-generation']
  const enabled=env.VERCEL_ENV==='preview' && env.CS_BUSINESS_STAGE==='1'
  if(!enabled){
    if((bid===undefined)!==(raw===undefined))return null
    const resolved=await loginBusiness(headers.authorization,uid,env,request)
    return matchesSelection(headers,resolved)?{id:resolved.namespace,scoped:false}:null
  }
  const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
  if(typeof bid!=='string'||!uuid.test(bid)||typeof raw!=='string'||!/^[1-9]\d{0,8}$/.test(raw)||
     !headers.authorization || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY ||
     !env.CS_STAGE_BUCKET || env.CS_STAGE_BUCKET!==env.R2_BUCKET_NAME) return null
  try {
    const res=await request(new URL('/rest/v1/rpc/cs_media_namespace',env.SUPABASE_URL),{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:headers.authorization,'Content-Type':'application/json'},
      body:JSON.stringify({bid,epoch:Number(raw)})
    })
    if(!res.ok) return null
    const id=await res.json()
    return typeof id==='string'&&uuid.test(id) ? {id,scoped:true} : null
  } catch {return null}
}

// Older clients omit both headers. A partial or stale selection must fail.
export function matchesSelection(headers,binding){
 const bid=headers['x-cs-business'],epoch=headers['x-cs-generation']
 return !!binding && ((bid===undefined&&epoch===undefined) ||
    (bid===binding.id && epoch===String(binding.generation)))
}
export function mayDeleteKey(key,namespace){
 if(typeof key!=='string'||typeof namespace!=='string'||!namespace)return false
 if(/[\\%?#\x00-\x1f]/.test(key)||key.split('/').some(x=>!x.trim()||/^\.{1,2}$/.test(x.trim())))return false
 return [namespace,'products/'+namespace,'users/'+namespace].some(root=>key.startsWith(root+'/'))
}
