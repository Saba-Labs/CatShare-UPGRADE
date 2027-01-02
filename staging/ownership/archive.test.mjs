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
