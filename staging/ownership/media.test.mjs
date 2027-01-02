import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compareMedia} from './media.mjs'
const key='products/test/active'
function reader(id,data='abc'){
  return {id,list:async(prefix,cursor)=>({
    Contents:[{Key:prefix+(cursor?'shelf':'active'),Size:3,ETag:'v1'}],
    IsTruncated:!cursor,NextContinuationToken:cursor?undefined:'more'
  }),read:async()=>[Buffer.from(data)]}
}
test('compare all pages including unreferenced files',async()=>{
  assert.equal((await compareMedia(reader('a'),reader('b'),'test',[key])).size,2)
})
test('reject same-size corruption, missing keys and truncated reads',async()=>{
  await assert.rejects(compareMedia(reader('a'),reader('b','xyz'),'test',[key]),/mismatch/)
  await assert.rejects(compareMedia(reader('a'),reader('b'),'test',[key+'2']),/Unresolved/)
  await assert.rejects(compareMedia(reader('a'),reader('b','ab'),'test',[key]),/Truncated/)
})
