import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {devicePath,deviceFiles,deviceSession} from '../../src/ownership/device.mjs'
const scope={id:randomUUID(),generation:1,uid:randomUUID(),namespace:randomUUID()}
const photo='user-'+scope.uid+'/Wholesale/product_1_Wholesale.png'
const options={path:photo,directory:'EXTERNAL'}

test('native save, share URI, copy and deletion stay in one generation',async()=>{
 const disk=new Map([[photo,'legacy']])
 const fs={
   writeFile:({path,data})=>disk.set(path,data),
   readFile:({path})=>disk.get(path),
   getUri:({path})=>'file:///'+path,
   copy:({from,to})=>disk.set(to,disk.get(from)),
   deleteFile:({path})=>disk.delete(path)
 }
 let current=scope
 const files=deviceFiles(fs,()=>current)
 assert.equal(await files.readFile(options),undefined)
 await files.writeFile({...options,data:'render'})
 const uri=await files.getUri(options)
 assert.equal(uri,'file:///'+devicePath(scope,photo))
 await files.copy({directory:'DATA',from:photo,to:'copy'})
 assert.equal(disk.get(devicePath(scope,'copy')),'render')
 for(const next of [{...scope,id:randomUUID()},{...scope,generation:2},{...scope,uid:randomUUID()}]){
   current=next
   assert.equal(await files.readFile(options),undefined)
   await files.deleteFile(options)
 }
 assert.equal(disk.get(photo),'legacy')
 assert.equal(disk.get(devicePath(scope,photo)),'render')
})
test('absolute paths, encoded traversal and unsafe destinations fail closed',async()=>{
 const fs=deviceFiles({},()=>scope)
 for(const path of ['','/x','..','x/../a','x/%2e%2e/a','x\\a','file:///x','x//a','x/./b']){
   await assert.rejects(fs.readFile({...options,path}),/Invalid/)
   await assert.rejects(fs.rename({...options,from:photo,to:path}),/Invalid/)
 }
 await assert.rejects(fs.deleteFile({path:photo}),/Relative/)
 assert.throws(()=>devicePath({...scope,uid:'../'},photo))
})
test('offline lease expires, reconnect coalesces checks, revoked owner cannot share',async()=>{
 let now=0,checks=0,closed=0
 const session=deviceSession(scope,async()=>++checks===1?scope.namespace:'different',()=>closed++,()=>now)
 now=299999
 assert.equal(session.access(),scope)
 now++
 assert.throws(session.access)
 await Promise.all([session.refresh(),session.refresh()])
 assert.equal(checks,1)
 const pending=session.refresh()
 assert.throws(session.access)
 await assert.rejects(pending)
 assert.throws(session.access)
 assert.equal(closed,1)
})
test('a logout during URI lookup prevents returning the share target',async()=>{
 const s=deviceSession(scope,async()=>scope.namespace,()=>{})
 const fs=deviceFiles({getUri:()=>{s.revoke();return 'secret'}},s.access)
 await assert.rejects(fs.getUri(options),/Reconnect/)
})

import {copyOriginals} from '../../src/ownership/device.mjs'
import {createHash} from 'node:crypto'
test('verified originals migrate once without overwriting, trusting other owners or deleting sources',async()=>{
 const s={...scope,namespace:scope.uid}
 const path='user-'+s.uid+'/Products/product-one.png'
 const disk=new Map([[path,btoa('original')],[path.replace('one','two'),btoa('mismatch')]])
 const plugin={
  mkdir:async()=>{},
  readdir:({path})=>({files:[...disk.keys()].filter(k=>k.startsWith(path+'/')).map(k=>({name:k.split('/').pop()}))}),
  readFile:({path})=>({data:disk.get(path)}),
  writeFile:({path,data})=>disk.set(path,data)
 }
 const manifest=['one','two','../wrong'].map(product_key=>({product_key,sha256:createHash('sha256').update('original').digest('hex')}))
 const copy=owner=>copyOriginals(plugin,'EXTERNAL',()=>owner,manifest)
 assert.deepEqual(await copy(s),{copied:1,skipped:2})
 assert.equal(disk.get(path),disk.get(devicePath(s,path)))
 disk.set(devicePath(s,path),'new')
 assert.equal((await copy(s)).copied,0)
 assert.equal(disk.get(devicePath(s,path)),'new')
 assert.equal((await copy({...s,generation:2})).copied,0)
 assert.equal((await copy(scope)).copied,0)
 assert.equal(disk.size,3)
})
