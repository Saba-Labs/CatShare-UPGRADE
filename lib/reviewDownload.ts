import type {VercelRequest,VercelResponse} from '@vercel/node'
import {GetObjectCommand,ListObjectsV2Command,S3Client} from '@aws-sdk/client-s3'
import {mediaKey,listReviewMedia} from './reviewMedia.mjs'

export async function reviewDownload(req:VercelRequest,res:VercelResponse,r2:S3Client,uid:string){
 res.setHeader('Cache-Control','private, no-store')
 const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:apikey,R2_BUCKET_NAME:Bucket,R2_PUBLIC_BASE_URL:base}=process.env
 const fail=(status:number,code:string)=>res.status(status).json({code})
 if(process.env.VERCEL_ENV!=='preview'||!url||!apikey||!Bucket||!base||!req.headers.authorization)
   return fail(403,'CONFIG')
 let stage='SESSION'
 try{
   const index=req.body.reviewMedia==='index'
   const rpc=index?'cs_review_readiness':'cs_business_review'
   const result=await fetch(new URL('/rest/v1/rpc/'+rpc,url),{
     method:'POST',headers:{apikey,Authorization:req.headers.authorization,'Content-Type':'application/json'},
     body:'{}',redirect:'error',signal:AbortSignal.timeout(8000)
   })
   if(!result.ok)return fail(403,'SESSION')
   const r=await result.json()
   if(!r||r.actor!==uid||r.role!=='sender'||r.id!==req.body.pair||r.revision!==req.body.revision||
      (index?!r.matches:r.phase!=='reviewed'))return fail(409,'STALE')
   if(index){
     stage='LIST'
     const files=await listReviewMedia(uid,r.urls,base.replace(/\/+$/,''),(Prefix,ContinuationToken)=>
       r2.send(new ListObjectsV2Command({Bucket,Prefix,ContinuationToken})))
     return res.json({files,referenced:r.urls.length})
   }
   const {key,tag,offset}=req.body
   if(req.body.reviewMedia!=='read'||!mediaKey(key,uid)||typeof tag!=='string'||!/^"?[a-f0-9-]{16,96}"?$/i.test(tag)||
     !Number.isSafeInteger(offset)||offset<0||offset>=32*1024*1024)return fail(400,'KEY')
   stage='READ'
   const chunk=await r2.send(new GetObjectCommand({Bucket,Key:key,IfMatch:tag,Range:'bytes='+offset+'-'+(offset+2097151)}))
   if(chunk.ETag!==tag||!chunk.Body)return fail(409,'CHANGED')
   if(!chunk.ContentRange?.startsWith('bytes '+offset+'-')&&
      !(offset===0&&!chunk.ContentRange&&chunk.ContentLength&&chunk.ContentLength<=2097152))
      return fail(409,'RANGE')
   res.setHeader('Content-Type','application/octet-stream')
   return res.send(Buffer.from(await chunk.Body.transformToByteArray()))
 }catch(error){
   const e=error as Error & {$metadata?:{httpStatusCode?:number}}
   const known:Record<string,string>={'Unsupported key':'FORMAT','Incomplete inventory':'INCOMPLETE',
     'Export limit':'LIMIT','Missing references':'EMPTY','Missing page':'PAGES',
     'Missing referenced photo':'MISSING','Origin mismatch':'ORIGIN'}
   if(e.$metadata?.httpStatusCode===403)return fail(403,stage+'_DENIED')
   if(e.$metadata?.httpStatusCode===412)return fail(409,'CHANGED')
   return fail(502,known[e.message]||stage)
 }
}
