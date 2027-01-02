import {test} from 'node:test';
import assert from 'node:assert/strict';
import {urbanKidEnquiry} from '../lib/urbanKidEnquiry.mjs';
import {mailDraft} from '../src/urbanKid/enquiry.ts';

const env={VERCEL_ENV:'production',URBANKID_ENQUIRY_SALT:'test',SUPABASE_SERVICE_ROLE_KEY:'mock',URBANKID_RESEND_API_KEY:'test'};
const fields={name:'Test',email:'buyer@example.org',topic:'Wholesale order',quantity:'50–99',products:['Cotton muslin'],details:'Bulk order: Rose & Blue'};
const message=fields.details;
async function run({config={},headers={},body={},state='pending',ok=true}={}){
 const calls=[],sent=[];
 const req={method:'POST',headers:{host:'www.urbankid.in',origin:'https://www.urbankid.in','content-type':'application/json','x-vercel-forwarded-for':'192.0.2.1',...headers},
 body:{fields,requestId:'f3f9c013-b508-449f-9d96-0b27c68afbe1',...body}};
 const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
 const db={async rpc(name,params){calls.push([name,params]);return {data:state}}};
 await urbanKidEnquiry(req,res,db,{...env,...config},async(url,opts)=>{
   sent.push(JSON.parse(opts.body));return Response.json(ok?{id:'mock'}:{},{status:ok?200:500});
 });
 return {calls,sent,res};
}
test('fixed recipient and encoded fallback draft',async()=>{
 const {sent,res,calls}=await run({body:{to:'another@example.org'}});
 assert.equal(res.data.accepted,true);
 assert.deepEqual(sent[0].to,['business@urbankid.in']);
 assert.ok(sent[0].text.includes(message));
 assert.ok(sent[0].text.includes('Cotton muslin'));
 assert.equal(sent[0].reply_to,fields.email);
 assert.equal(sent[0].subject,'urbanKID · Wholesale order');
 assert.equal(calls[1][0],'accept_urbankid_enquiry');
 assert.doesNotMatch(JSON.stringify(calls),/192\.0\.2\.1/);
 const link=new URL(mailDraft(message+'&bcc=other@example.org'));
 assert.equal(link.pathname,'business@urbankid.in');
 assert.equal(link.searchParams.has('bcc'),false);
});
test('preview, wrong origin, spam, invalid inputs and unavailable settings fail closed',async()=>{
 for (const options of [{config:{VERCEL_ENV:'preview'}},{headers:{origin:'https://other.example'}},
   {body:{website:'spam'}},{body:{fields:{...fields,details:'X'.repeat(1201)}}},{config:{URBANKID_RESEND_API_KEY:''}},
   {state:'limited'},{state:'closed'}]){
   const {sent,res}=await run(options);
   assert.equal(sent.length,0);
   assert.equal(res.data.accepted,false);
 }
});
test('failed provider never confirms and accepted requests do not resend',async()=>{
 const failed=await run({ok:false});
 assert.equal(failed.res.data.accepted,false);
 assert.equal(failed.calls.length,1);
 const retry=await run({state:'sent'});
 assert.equal(retry.sent.length,0);
 assert.equal(retry.res.data.accepted,true);
});

test('invalid email headers, unknown topics, missing contact and oversized inputs are rejected before storage',async()=>{
 for(const changes of [{email:'buyer@example.org\r\nBcc: other@example.org'},{topic:'Other\nSubject'},{email:''},{name:' '},{phone:'123'},{details:' '},{quantity:'unknown'}]){
   const {res,calls,sent}=await run({body:{fields:{...fields,...changes}}});
   assert.equal(res.code,400);
   assert.deepEqual(calls,[]);
   assert.deepEqual(sent,[]);
 }
});
test('only selected public product labels are forwarded, without arbitrary fields',async()=>{
 const {sent}=await run({body:{fields:{...fields,products:['Frocks & dresses','unknown'],private:'ignored',phone:'+91 90000 00000'}}});
 assert.match(sent[0].text,/Frocks & dresses/);
 assert.doesNotMatch(sent[0].text,/unknown|ignored/);
});
