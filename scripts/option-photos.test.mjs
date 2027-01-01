import test from 'node:test';
import assert from 'node:assert/strict';
import {photoSize,uploadOptions,previewPhoto} from '../src/variants/optionPhotos.ts';
import {sections,emptyFacet} from '../src/variants/showcase.ts';
const photo='data:image/png;base64,AA==';
const url='https://example.com/age.png?v=1';
const group={id:'age',name:'Age',mode:'shared',options:[
  {id:'one',label:'0–3 months',image:photo},
  {id:'two',label:'3–6 months',image:'https://example.com/old.jpg'},
  {id:'three',label:'6–12 months',color:'#123456'}
]};
test('photo sizing respects orientation and does not upscale',async()=>{
  assert.deepEqual(photoSize(2400,3200),[360,480]);
  assert.deepEqual(photoSize(2400,1200),[480,240]);
  assert.deepEqual(photoSize(180,240),[180,240]);
  await assert.rejects(previewPhoto({type:'text/plain'}),/Choose/);
});
test('uploads only the staged file and preserves existing links, colours and IDs',async()=>{
  const calls=[];
  const result=await uploadOptions(group,new Map(),async args=>{calls.push(args);return {url}});
  assert.deepEqual(calls,[{productId:'variant_option_one',dataUrl:photo}]);
  assert.equal(result.options[0].image,url);
  assert.equal(group.options[0].image,photo);
  assert.deepEqual(result.options.slice(1),group.options.slice(1));
  assert.equal(sections(JSON.stringify([{...emptyFacet(),groupId:'age',options:result.options}]))[0].options[0].image,url);
});
test('failed batch can retry without reuploading completed photos',async()=>{
  const cache=new Map(),calls=[];
  const batch={...group,options:[group.options[0],{...group.options[1],image:photo}]};
  const send=async args=>{calls.push(args.productId);if(calls.length===2)throw Error();return {url}};
  await assert.rejects(uploadOptions(batch,cache,send),/3–6 months/);
  await uploadOptions(batch,cache,send);
  assert.deepEqual(calls,['variant_option_one','variant_option_two','variant_option_two']);
  await uploadOptions({...group,options:[{...group.options[0],image:photo+'AA'}]},cache,send);
  assert.equal(calls.length,4);
});
test('rejects invalid links and insecure upload results',async()=>{
  await assert.rejects(uploadOptions(group,new Map(),async()=>({url:'http://example.com'})));
  await assert.rejects(uploadOptions({...group,options:[{image:'javascript:bad'}]},new Map(),async()=>({url})));
});
