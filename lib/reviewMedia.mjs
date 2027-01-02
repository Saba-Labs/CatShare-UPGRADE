// Read-only. Resolve both historical key layouts solely from the authenticated UID.
export function mediaKey(key,uid){
 return typeof key==='string' && key.length<=800 &&
  (key.startsWith('products/'+uid+'/')||key.startsWith(uid+'/')) &&
  key.split('/').every(s=>/^[\w.-]+$/.test(s)&&s!=='.'&&s!=='..') &&
  /\.(png|jpe?g|webp|gif|avif)$/i.test(key)
}
export async function listReviewMedia(uid,urls,origin,list){
 if(!/^https:\/\/[^/]+$/.test(origin)||!urls?.length)throw Error('Missing references')
 const entries=new Map()
 let total=0
 for(const prefix of ['products/'+uid+'/',uid+'/']){
   let cursor
   const seen=new Set()
   do{
     const page=await list(prefix,cursor)
     for(const {Key:key,Size:size,ETag:tag} of page.Contents||[]){
       if(!key?.startsWith(prefix)||!mediaKey(key,uid)||entries.has(key)||!tag||
        !Number.isSafeInteger(size)||size<=0||size>32*1024*1024||
        (total+=size)>180*1024*1024||entries.size>=1500)throw Error('Incomplete inventory')
       entries.set(key,{key,size,tag})
     }
     cursor=page.NextContinuationToken
     if(page.IsTruncated&&(!cursor||seen.has(cursor)))throw Error('Missing page')
     seen.add(cursor)
   }while(cursor)
 }
 if(urls.some(url=>!url.startsWith(origin+'/')||!entries.has(url.slice(origin.length+1))))
   throw Error('Missing referenced photo')
 return [...entries.values()].sort((a,b)=>a.key<b.key?-1:1)
}
