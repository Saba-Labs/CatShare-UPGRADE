import {mediaKey} from '../../lib/reviewMedia.mjs'

// Only the public R2 URLs in the signed-in sender's reviewed snapshot.
// This separate backup cannot prove coverage of unreferenced objects.
export function referenceReader(uid,review,request=fetch){
 let references
 return async body=>{
   if(body.reviewMedia==='index'){
     const r=await review()
     if(!r?.matches||r.actor!==uid||r.role!=='sender'||!r.urls?.length)throw Error('STALE')
     const map=new Map()
     for(const raw of r.urls){
       const url=new URL(raw),key=url.pathname.slice(1)
       if(!/^https:\/\/pub-[a-f0-9]+\.r2\.dev\//i.test(raw)||!mediaKey(key,uid)||
           raw!==url.origin+'/'+key||map.has(key))throw Error('FORMAT')
       map.set(key,raw)
     }
     references=map
     return {files:[...map.keys()].sort().map(key=>({key})),referenced:map.size,partial:true}
   }
   const raw=references?.get(body.key)
   if(!raw)throw Error('KEY')
   const response=await request('/api/fetch-public-image?url='+encodeURIComponent(raw),{
     redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)})
   if(!response.ok)throw Error('PUBLIC_'+response.status)
   const {dataUrl}=await response.json()
   if(typeof dataUrl!=='string'||dataUrl.length>6000000||!/^data:(image\/[\w.+-]+|application\/octet-stream);base64,/i.test(dataUrl))
      throw Error('IMAGE')
   const bytes=Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',')+1)),v=>v.charCodeAt(0))
   const sig=Array.from(bytes.slice(0,12),n=>n.toString(16).padStart(2,'0')).join('')
   if(!/^(ffd8ff|89504e470d0a1a0a|47494638|52494646........57454250|........6674797061766966)/.test(sig))throw Error('IMAGE')
   return bytes
 }
}

const problems={
 CONFIG:'Preview storage configuration is incomplete.', SESSION:'Sign in again to check this account.',
 STALE:'The review or account has changed. Refresh the review.',
 LIST:'Cloudflare did not return the folder list.',LIST_DENIED:'Cloudflare denied folder listing.',
 READ_DENIED:'Cloudflare denied file access.',READ:'Cloudflare could not read a file.',
 KEY:'The storage key or version is invalid.',RANGE:'Cloudflare returned an incomplete file.',
 FORMAT:'A storage item uses an unsupported name or format.',INCOMPLETE:'The file list is incomplete.',
 LIMIT:'The media exceeds the browser backup limit.',EMPTY:'No reviewed images were found.',
 PAGES:'Cloudflare did not return the next folder page.',MISSING:'A referenced image is absent from the folder list.',
 ORIGIN:'The saved image domain differs from the configured storage domain.',
 CHANGED:'Cloud files changed during the check. Download a fresh ZIP.',
 ZIP:'Choose an intact, unmodified CatShare media ZIP.',TYPE:'The ZIP belongs to a different backup type.',
 MISMATCH:'The saved bytes differ from the current files. Keep the old ZIP and download a fresh one.',
 IMAGE:'The public file did not return a supported image.',TIMEOUT:'The request timed out. Try again.',
 NETWORK:'The network request failed. Check your connection and retry.'
}
export function describeFailure(error,step){
 const code=error?.name==='TimeoutError'?'TIMEOUT':error?.message
 const reason=Object.hasOwn(problems,code)?problems[code]:
    /^(PUBLIC|HTTP)_\d{3}$/.test(code)?'Image service returned '+code.split('_')[1]+'.':'The operation failed.'
 return step+' — '+reason
}
