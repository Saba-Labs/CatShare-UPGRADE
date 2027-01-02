import JSZip from 'jszip'

const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')

// A saved archive is checked against a second, independent read of the bucket.
// Never extract arbitrary paths or send a selected file to a server.
export async function reviewArchive(call,progress,selected){
 const {files,referenced}=await call({reviewMedia:'index'})
 if(!files?.length||!referenced)throw Error()
 const zip=new JSZip(), manifest=[]
 let saved
 if(selected){
   const total=files.reduce((sum,f)=>sum+f.size,0)
   if(selected.size>total+6000000||selected.size<total)throw Error()
   saved=await JSZip.loadAsync(await selected.arrayBuffer())
   if(Object.keys(saved.files).length!==files.length+1||Object.values(saved.files).some(f=>f.dir||f._data?.compression?.magic!=='\x00\x00'))throw Error()
 }
 let done=0
 for(const {key,size,tag} of files){
   const bytes=new Uint8Array(size)
   for(let offset=0;offset<size;){
     const part=await call({reviewMedia:'read',key,tag,offset})
     if(!part.length||part.length>size-offset)throw Error()
     bytes.set(part,offset)
     offset+=part.length
   }
   const digest=await hash(bytes)
   manifest.push({key,size,sha256:digest})
   if(saved){
     const item=saved.file(key)
     if(!item||item.unsafeOriginalName!==key||await hash(await item.async('uint8array'))!==digest)throw Error()
   }else zip.file(key,bytes,{createFolders:false})
   progress(++done,files.length)
 }
 if(JSON.stringify((await call({reviewMedia:'index'})).files)!==JSON.stringify(files))throw Error()
 const record=JSON.stringify(manifest)
 if(saved){
   if(await saved.file('manifest.json')?.async('string')!==record)throw Error()
   return {count:done,referenced}
 }
 zip.file('manifest.json',record)
 return {count:done,referenced,blob:await zip.generateAsync({type:'blob',compression:'STORE'})}
}
