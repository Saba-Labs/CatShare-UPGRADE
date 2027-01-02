import { PGlite } from '@electric-sql/pglite'
import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { scopes, blockers } from './inventory.mjs'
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
  create table rehearsal.objects(path text primary key,bytes bytea not null);
  insert into rehearsal.objects values ('fixture://shelf','photo'),('fixture://variant','print');
  create table rehearsal.records(area text not null,payload jsonb not null);
  insert into rehearsal.records select area,'[]'::jsonb from unnest(array[${Object.keys(scopes).map(k=>"'"+k+"'").join(',')}]) area;
  insert into rehearsal.records values
    ('public.deleted_products','{"imageUrl":"fixture://shelf"}'),
    ('public.products','{"variants":[{"imageUrls":["fixture://variant"]}],"price":123.45}'),
    ('public.store_homepage_configs','{"layout":{"draft":1},"published_layout":{"pages":[1,2]}}');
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

test('a new order invalidates approval without losing the order',async()=>{
  const key=await accepted()
  await db.exec("insert into rehearsal.items values (1,'new order')")
  await assert.rejects(act('confirm','owner',key,at+20),/Business changed/)
  assert.equal((await read()).owner,'owner')
  assert.equal((await db.query('select * from rehearsal.items')).rows.length,4)
})
test('missing nested variant file blocks invitation',async()=>{
  await db.exec("delete from rehearsal.objects where path='fixture://variant'")
  await assert.rejects(act('invite'),/Missing media/)
})
for (const [label,mutation] of [
  ['changed draft',"update rehearsal.records set payload='{}' where area='public.store_homepage_configs'"],
  ['replaced shelf image',"update rehearsal.objects set bytes='wrong' where path='fixture://shelf'"],
  ['missing warehouse',"delete from rehearsal.items where name='warehouse'"]
]) test('roll back '+label+' even after ownership update',async()=>{
  const key=await accepted()
  await db.exec(`create function rehearsal.damage() returns trigger language plpgsql as $$
    begin ${mutation}; return new; end $$;
    create trigger simulate_failure after update of owner on rehearsal.workspace
    for each row execute function rehearsal.damage()`)
  await assert.rejects(act('confirm','owner',key,at+20),/Verification failed/)
  assert.equal((await read()).owner,'owner')
  await db.exec('drop trigger simulate_failure on rehearsal.workspace')
  await act('confirm','owner',key,at+30)
  assert.equal((await read()).owner,'buyer')
})
test('reject partial inventory and flag destination settings',()=>{
  const rows=Object.keys(scopes).map(area=>({area,sender:1,recipient:Number(area==='public.fields_definition'),review_images:0,verified:2}))
  assert.throws(()=>blockers(rows.slice(1)))
  assert.throws(()=>blockers([...rows,rows[0]]))
  assert.ok(blockers(rows).includes('Destination contains public.fields_definition'))
})
