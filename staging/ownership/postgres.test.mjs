import { PGlite } from '@electric-sql/pglite'
import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from './store.mjs'

const db = new PGlite()
after(()=>db.close())
beforeEach(async()=>db.exec(`
  drop schema if exists rehearsal cascade;
  create schema rehearsal;
  create table rehearsal.accounts(id text primary key,verified boolean,occupied boolean);
  insert into rehearsal.accounts values ('owner',true,true),('buyer',true,false);
  create table rehearsal.workspace(id int primary key,owner text references rehearsal.accounts,
    version int,request jsonb,"pendingSync" boolean,billing boolean,integrations boolean);
  insert into rehearsal.workspace values (1,'owner',1,null,false,false,false);
  create table rehearsal.events(details jsonb);
  create table rehearsal.items(workspace_id int references rehearsal.workspace, name text);
  insert into rehearsal.items values(1,'product'),(1,'order'),(1,'warehouse');
`))
const at = 1000000
const act = (action,id='owner',key=null,time=at,login=time)=>apply(db,action,{id,signedInAt:login},key,time)
const read = async()=> (await db.query('select * from rehearsal.workspace')).rows[0]
async function accepted(){
  const key = await act('invite')
  await act('accept','buyer',key,at+10)
  return key
}
test('duplicate confirmations commit once and retain business records',async()=>{
  const key=await accepted()
  const confirm=()=>act('confirm','owner',key,at+20)
  const results=await Promise.allSettled([confirm(),confirm()])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.equal((await read()).owner,'buyer')
  assert.equal((await read()).version,2)
  assert.equal((await db.query("select * from rehearsal.items join rehearsal.workspace on workspace_id=id where owner='buyer'")).rows.length,3)
  assert.equal((await db.query('select * from rehearsal.events')).rows.length,3)
})
test('recipient changes between approvals abort the transfer',async()=>{
  const key=await accepted()
  await db.exec("update rehearsal.accounts set occupied=true where id='buyer'")
  await assert.rejects(act('confirm','owner',key,at+20),/empty/)
  assert.equal((await read()).owner,'owner')
})
test('audit failure rolls back ownership and account updates',async()=>{
  const key=await accepted()
  await db.exec("alter table rehearsal.events add check (details->>'action' <> 'confirm')")
  await assert.rejects(act('confirm','owner',key,at+20),/check constraint/)
  assert.equal((await read()).owner,'owner')
  assert.equal((await read()).request.id,key)
  assert.equal((await db.query("select id from rehearsal.accounts where occupied")).rows[0].id,'owner')
})
test('reject impersonation and stale approvals',async()=>{
  const key=await act('invite')
  await assert.rejects(act('accept','unknown',key))
  await assert.rejects(act('accept','owner',key))
  await assert.rejects(act('confirm','owner',key))
  await act('accept','buyer',key,at+1)
  await assert.rejects(act('confirm','owner',key,at+2,at))
  await act('cancel','owner',key)
  await act('invite')
  await assert.rejects(act('accept','buyer',key))
})
test('decline and timeout leave the original owner in control',async()=>{
  await act('decline','buyer',await act('invite'))
  await act('confirm','owner',await accepted(),at+86400000)
  assert.equal((await read()).request,null)
  assert.equal((await read()).owner,'owner')
})
test('block pending sync, connected services, billing and unverified accounts',async()=>{
  for(const column of ['billing','integrations','pendingSync']){
    await db.exec('update rehearsal.workspace set "'+column+'"=true')
    await assert.rejects(act('invite'))
    await db.exec('update rehearsal.workspace set "'+column+'"=false')
  }
  await db.exec('update rehearsal.accounts set verified=false')
  await assert.rejects(act('invite'))
})
