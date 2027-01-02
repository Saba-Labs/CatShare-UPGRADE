import {createHash} from 'node:crypto'

// Read only. Supply independently provisioned clients and buckets. No deletion,
// copying, permission changes or URL fetching. Include unreferenced prefix files.
async function inventory(store, prefix) {
  const keys=new Map(), seen=new Set()
  let cursor
  do {
    const page=await store.list(prefix,cursor)
    for(const {Key,Size,ETag} of page.Contents??[]) {
      if(!Key?.startsWith(prefix) || keys.has(Key) || !ETag || !Number.isSafeInteger(Size) || Size<=0)
        throw Error('Invalid media inventory')
      keys.set(Key,{Size,ETag})
    }
    cursor=page.NextContinuationToken
    if(page.IsTruncated && (!cursor || seen.has(cursor))) throw Error('Incomplete listing')
    seen.add(cursor)
  } while(cursor)
  return keys
}
async function checksum(store,key,{Size,ETag}){
  const hash=createHash('sha256')
  let count=0
  for await(const chunk of await store.read(key,ETag)){
    hash.update(chunk)
    count+=chunk.byteLength
  }
  if(count!==Size) throw Error('Truncated object')
  return hash.digest('hex')
}
export async function compareMedia(source,backup,owner,required){
  if(!source.id || !backup.id || source.id===backup.id || !/^[a-zA-Z0-9-]+$/.test(owner))
    throw Error('Independent media backup required')
  const prefix='products/'+owner+'/'
  const a=await inventory(source,prefix), b=await inventory(backup,prefix)
  if(!a.size || !required.length || required.some(key=>!a.has(key))) throw Error('Unresolved references')
  const manifest=new Map()
  for(const [key,entry] of a){
    if(entry.Size!==b.get(key)?.Size) throw Error('Missing or incomplete backup')
    const bytes=await checksum(source,key,entry)
    if(bytes!==await checksum(backup,key,b.get(key))) throw Error('Media mismatch')
    manifest.set(key,bytes)
  }
  for(const [store,original] of [[source,a],[backup,b]]){
    const latest=await inventory(store,prefix)
    if(latest.size!==original.size || [...original].some(([key,obj])=>latest.get(key)?.ETag!==obj.ETag))
      throw Error('Media changed while checking')
  }
  return manifest
}
export async function r2Reader(client,bucket){
  const {ListObjectsV2Command,GetObjectCommand}=await import('@aws-sdk/client-s3')
  return {
    id:bucket,
    list:(Prefix,ContinuationToken)=>client.send(new ListObjectsV2Command({Bucket:bucket,Prefix,ContinuationToken})),
    read:async(Key,IfMatch)=>(await client.send(new GetObjectCommand({Bucket:bucket,Key,IfMatch}))).Body
  }
}
