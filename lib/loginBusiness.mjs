import {checkedBusiness} from '../src/ownership/identity.mjs'

// Called only after the API authenticates the bearer token. Do not accept a
// namespace or a business ID from a request body. No cross-session caching.
export async function loginBusiness(authorization,actor,env=process.env,send=fetch){
 if(!authorization?.startsWith('Bearer ')||!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return null
 try{
   const result=await send(new URL('/rest/v1/rpc/cs_my_business_v1',env.SUPABASE_URL),{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
     headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:authorization,'Content-Type':'application/json'},
     body:'{}'
   })
   return result.ok?checkedBusiness(actor,await result.json()):null
 }catch{return null}
}
