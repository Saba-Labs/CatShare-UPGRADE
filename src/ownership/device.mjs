// Only used by the isolated preview. No permission to read unscoped device files.
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export function deviceRoot(scope){
  if(!scope || !uuid.test(scope.id)||!uuid.test(scope.uid)||
    !Number.isSafeInteger(scope.generation)||scope.generation<1)throw Error('Select a verified business')
  return 'cs-stage/business-'+scope.id+'/generation-'+scope.generation+'/actor-'+scope.uid+'/'
}
export function devicePath(scope,path){
  if(typeof path!=='string'||/[\\:%\x00-\x1f?#]/.test(path)||
     path.split('/').some(p=>!p.trim()||/^\.{1,2}$/.test(p.trim())))
    throw Error('Invalid local file path')
  return deviceRoot(scope)+path
}

// Keep the plugin API intact, including both ends of copy and rename.
export function deviceFiles(plugin,access){
  const plain=new Set(['checkPermissions','requestPermissions','removeAllListeners','addListener'])
  const single=new Set(['readFile','writeFile','appendFile','deleteFile','mkdir','rmdir',
    'readdir','getUri','stat','readFileInChunks'])
  return new Proxy({}, {get(_,method){
    if(method==='then'||typeof method!=='string')return undefined
    if(plain.has(method))return (...args)=>plugin[method](...args)
    return async (options,...rest)=>{
      const scope=access()
      if(!options?.directory)throw Error('Relative device directory required')
      const args={...options}
      if(single.has(method))args.path=devicePath(scope,args.path)
      else if(method==='copy'||method==='rename'){
        args.from=devicePath(scope,args.from)
        args.to=devicePath(scope,args.to)
      }else throw Error('Unsupported business file operation')
      const result=await plugin[method](args,...rest)
      if(access()!==scope)throw Error('Workspace changed')
      return result
    }
  }})
}

// Offline reads are limited to an already verified session. Never persist a grant.
export function deviceSession(scope,verify,close,now=Date.now,started=now()){
  deviceRoot(scope)
  let checked=started,closed=false,pending,blocked=false
  const revoke=()=>{
    if(closed)return
    closed=true
    close()
  }
  function access(){
    const age=now()-checked
    if(closed||blocked||age<0||age>=300000)throw Error('Reconnect to verify business access')
    return scope
  }
  async function refresh(){
    if(closed)throw Error('Business closed')
    if(!pending){
      const start=now()
      blocked=true
      pending=Promise.resolve().then(verify).then(ns=>{
        if(ns!==scope.namespace||closed)throw Error('Access changed')
        checked=start
        blocked=false
      }).catch(error=>{revoke();throw error}).finally(()=>{pending=undefined})
    }
    return pending
  }
  return {access,refresh,revoke}
}

// Copy only approved originals before mounting the seller UI. Never enumerate
// other logins, delete old files, or carry pre-transfer price renders forward.
export async function copyOriginals(plugin,directory,access,manifest){
  const scope=access()
  const report={copied:0,skipped:0}
  if(scope.namespace!==scope.uid || scope.generation!==1 || !manifest.length)return report
  const folder='user-'+scope.uid+'/Products'
  const destination=devicePath(scope,folder)
  const digest=async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  }
  try{await plugin.mkdir({path:destination,directory,recursive:true})}catch{/* existing directory */}
  const files=await plugin.readdir({path:destination,directory})
  const names=new Set(files.files.map(f=>f.name))
  for(const {product_key,sha256} of manifest){
    if(access()!==scope)throw Error('Business changed')
    const name='product-'+product_key+'.png'
    if(!/^[a-zA-Z0-9_-]{1,128}$/.test(product_key)||names.has(name)){
      report.skipped++
      continue
    }
    const path=destination+'/'+name
    let data
    try{data=(await plugin.readFile({directory,path:folder+'/'+name})).data}
    catch{report.skipped++;continue}
    {
      if(!data || await digest(data)!==sha256){report.skipped++;continue}
      if(access()!==scope)throw Error('Business changed')
      await plugin.writeFile({directory,path,data})
      names.add(name)
      if(await digest((await plugin.readFile({directory,path})).data)!==sha256)
        throw Error('Copy verification failed')
      report.copied++
    }
  }
  return report
}
