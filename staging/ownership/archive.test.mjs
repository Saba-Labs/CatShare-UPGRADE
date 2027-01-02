import assert from 'node:assert/strict'
import {test} from 'node:test'
import {reviewArchive} from '../../src/ownership/reviewArchive.mjs'
import {mediaKey,listReviewMedia} from '../../lib/reviewMedia.mjs'
const root='https://assets.test',uid='seller'
const files=['products/seller/1/item.png','seller/logo/icon.png','products/seller/unlinked.jpg']
const list=async prefix=>({Contents:files.filter(k=>k.startsWith(prefix)).map(Key=>({Key,ETag:'etag',Size:4}))})
const index=()=>listReviewMedia(uid,files.slice(0,2).map(x=>root+'/'+x),root,list)
test('both current and older folders, no foreign or incomplete paths',async()=>{
 assert.equal((await index()).length,3)
 for(const key of ['seller/../x.png','products/b/1.png','seller/f.json','seller/%2e%2e/x.jpg'])assert.equal(mediaKey(key,uid),false)
 await assert.rejects(listReviewMedia(uid,[root+'/seller/missing.png'],root,list))
 await assert.rejects(listReviewMedia(uid,[root+'/seller/missing.png'],root,async()=>({IsTruncated:true})))
})
test('a saved ZIP must match a fresh read, including unlinked media',async()=>{
 const call=async body=>body.reviewMedia==='index'?{files:await index(),referenced:2}:new Uint8Array([1,2,3,4])
 const {blob}=await reviewArchive(call,()=>{})
 assert.equal((await reviewArchive(call,()=>{},blob)).count,3)
 await assert.rejects(reviewArchive(b=>b.key===files[2]?new Uint8Array([1,2,3,5]):call(b),()=>{},blob))
 await assert.rejects(reviewArchive(call,()=>{},blob.slice(0,50)))
 let i=0
 await assert.rejects(reviewArchive(b=>b.reviewMedia==='index'&&++i===2?{files:[]}:call(b),()=>{}))
})
import {referenceReader,describeFailure} from '../../src/ownership/referenceMedia.mjs'
test('ignore empty directory markers, reject unexpected nonempty objects',async()=>{
 const rows=await listReviewMedia(uid,[root+'/'+files[0]],root,async prefix=>({
  Contents:[...(await list(prefix)).Contents,{Key:prefix,Size:0}]}))
 assert.equal(rows.length,3)
 await assert.rejects(listReviewMedia(uid,[root+'/'+files[0]],root,async prefix=>({
  Contents:[{Key:prefix+'notes.txt',Size:1}]})),/Unsupported/)
})
test('referenced backup verifies both layouts and cannot satisfy a full ZIP check',async()=>{
 const scope={actor:uid,role:'sender',matches:true,urls:files.slice(0,2).map(k=>'https://pub-abcd.r2.dev/'+k)}
 let b=0
 const reader=referenceReader(uid,async()=>scope,async()=>({ok:true,json:async()=>({
 dataUrl:'data:image/jpeg;base64,'+Buffer.from([255,216,255,b]).toString('base64')
 })}))
 const {blob}=await reviewArchive(reader,()=>{})
 assert.equal((await reviewArchive(reader,()=>{},blob)).count,2)
 b++
 await assert.rejects(reviewArchive(reader,()=>{},blob),/MISMATCH/)
 await assert.rejects(reviewArchive(async()=>({files:await index(),referenced:2}),()=>{},blob),/TYPE/)
 scope.role='recipient'
 await assert.rejects(reviewArchive(reader,()=>{}),/STALE/)
 scope.role='sender'
 scope.urls=['https://pub-abcd.r2.dev/products/other/item.jpg']
 await assert.rejects(reviewArchive(reader,()=>{}),/FORMAT/)
 assert.match(describeFailure(Error('LIST_DENIED'),'Listing'),/denied/)
 assert.doesNotMatch(describeFailure(Error('test-private-key'),'Listing'),/private-key/)
})
