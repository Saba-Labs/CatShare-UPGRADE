import test from 'node:test';
import assert from 'node:assert/strict';
import {checkAccount} from '../preview/eligibility.js';

const user={id:'fixture',email:'test@example.invalid',email_confirmed_at:'ok',
  identities:[{provider:'google',identity_data:{email:'test@example.invalid'}}]};
function client(account,response,allowed=true) {
  return {rpc:async()=>({data:allowed}),auth:{getUser:async()=>({data:{user:account}}),linkIdentity:async options=>{
    assert.deepEqual(options,{provider:'google',options:{skipBrowserRedirect:true}});
    assert.ok(response);
    return response;
  }}};
}
test('no request on page load, account change, extra identity or unauthorised account',async()=>{
  assert.equal((await checkAccount(client(null))).state,'signin');
  assert.equal((await checkAccount(client(user,null,false),'fixture')).state,'blocked');
  assert.equal((await checkAccount(client(user),undefined)).state,'ready');
  assert.equal((await checkAccount(client(user),'different')).state,'blocked');
  assert.equal((await checkAccount(client({...user,identities:[...user.identities,...user.identities]}),'fixture')).state,'changed');
});
test('discard authorization URLs, distinguish disabled and unknown results',async()=>{
  for(const [response,state] of [
    [{data:{url:'https://accounts.google.com/o/oauth2/auth?state=private'}},'enabled'],
    [{error:{code:'manual_linking_disabled'}},'disabled'],
    [{error:{code:'other'}},'unknown'],
    [{data:{url:'https://example.invalid/'}},'unknown']
  ]) assert.deepEqual(await checkAccount(client(user,response),'fixture'),{state});
});
