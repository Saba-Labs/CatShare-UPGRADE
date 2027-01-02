import JSZip from 'jszip'

const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')

// A saved archive is checked against a second, independent read of the bucket.
// Never extract arbitrary paths or send a selected file to a server.
export async function reviewArchive(call,progress,selected){
 const {files,referenced,partial=false}=await call({reviewMedia:'index'})
 if(!files?.length||!referenced)throw Error('EMPTY')
 const manifestPath=partial?'referenced-images.json':'manifest.json'
 const zip=new JSZip(), manifest=[]
 let saved
 if(selected){
   const total=files.reduce((sum,f)=>sum+f.size,0)
   if(selected.size>195000000||(!partial&&(selected.size>total+6000000||selected.size<total)))throw Error('ZIP')

   try{saved=await JSZip.loadAsync(await selected.arrayBuffer())}catch{throw Error('ZIP')}
   if(!saved.file(manifestPath))throw Error('TYPE')
   if(Object.keys(saved.files).length!==files.length+1||Object.values(saved.files).some(f=>f.dir||f._data?.compression?.magic!=='\x00\x00'))throw Error('ZIP')
 }
 let done=0,totalBytes=0
 for(const {key,size,tag} of files){
   const bytes=partial?await call({reviewMedia:'read',key}):new Uint8Array(size)
   if((totalBytes+=bytes.length)>180*1024*1024)throw Error('LIMIT')
   for(let offset=0;!partial&&offset<size;){
     const part=await call({reviewMedia:'read',key,tag,offset})
     if(!part.length||part.length>size-offset)throw Error('RANGE')
     bytes.set(part,offset)
     offset+=part.length
   }
   const digest=await hash(bytes)
   manifest.push({key,size:bytes.length,sha256:digest})
   if(saved){
     const item=saved.file(key)
     if(!item||item.unsafeOriginalName!==key||await hash(await item.async('uint8array'))!==digest)throw Error('MISMATCH')
   }else zip.file(key,bytes,{createFolders:false})
   progress(++done,files.length)
 }
 if(JSON.stringify((await call({reviewMedia:'index'})).files)!==JSON.stringify(files))throw Error('CHANGED')
 const record=JSON.stringify(manifest)
 if(saved){
   if(await saved.file(manifestPath)?.async('string')!==record)throw Error('MISMATCH')
   return {count:done,referenced}
 }
 zip.file(manifestPath,record)
 return {count:done,referenced,blob:await zip.generateAsync({type:'blob',compression:'STORE'})}
}
