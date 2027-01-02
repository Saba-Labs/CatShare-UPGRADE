import {PGlite} from '@electric-sql/pglite'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {scopes} from './inventory.mjs'
const read=name=>readFile(new URL(name+'.sql',import.meta.url),'utf8')
const migrate=name=>read('../../supabase/migrations/'+name)
const cascades=['products','catalogues_definition','categories','deleted_products','fields_definition',
 'product_history','user_settings','category_covers','variant_libraries','orders','share_links',
 'user_subscriptions','r2_cleanup_queue']
async function setup(t){
 const db=new PGlite()
 t.after(()=>db.close())
 const [a,b]=[randomUUID(),randomUUID()]
 await db.exec(`
  create role anon;create role authenticated;create role service_role;
  create schema auth;create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
  insert into auth.users values('${a}'),('${b}');
  ${await read('sample')}
  set catshare.disposable='yes';
  begin;
  ${await migrate('20270102125745_business_identity')}
  commit;
 `)
 for(const table of [...cascades,'user_push_tokens']){
  const col=scopes['public.'+table]
  await db.exec(`alter table public.${table} add foreign key(${col}) references auth.users(id) on delete cascade;
    insert into public.${table}(${col}) values('${a}'),('${b}');`)
 }
 await db.exec(`
  create function public.delete_user_account(user_id uuid) returns json language plpgsql security definer set search_path=public as $$
  begin
   ${['products','deleted_products','categories','catalogues_definition','fields_definition','user_settings','user_push_tokens','r2_cleanup_queue'].map(table=>'delete from public.'+table+' t where t.user_id=$1;').join('\n')}
   delete from auth.users where id=$1;
   return json_build_object('success',true);
  end $$;
  begin;
  ${await migrate('20270102183126_guard_legacy_account_deletion')}
  commit;
 `)
 const snapshot=async()=>Promise.all(cascades.map(async table=>(await db.query('select to_jsonb(t) v from public.'+table+' t order by 1')).rows))
 const install=async()=>db.exec('begin;'+await migrate('20270102191922_business_bridge')+'commit;')
 return {a,b,db,snapshot,install}
}
test('bridge protects all business rows on login removal and preserves deliberate self-delete',async t=>{
 const {db,a,b,snapshot,install}=await setup(t)
 const before=await snapshot()
 await install()
 assert.deepEqual(await snapshot(),before)
 await db.query('delete from auth.users where id=$1',[a])
 assert.deepEqual(await snapshot(),before)
 await db.exec("set role authenticated;set test.actor='"+b+"'")
 await assert.rejects(db.query('select delete_user_account($1)',[a]),/Sign in/)
 await db.query('select delete_user_account($1)',[b])
 await db.exec('reset role')
 for(const [i,rows] of (await snapshot()).entries()){
  assert.equal(rows.length,1)
  assert.equal(rows[0].v[scopes['public.'+cascades[i]]],a)
 }
 assert.equal((await db.query('select * from user_push_tokens')).rows.length,0)
 const c=randomUUID()
 await db.query('insert into auth.users values($1)',[c])
 await db.query('insert into products(user_id) values($1)',[c])
})
test('a mismatched constraint aborts the complete bridge and restores the old keys',async t=>{
 const {db,snapshot,install}=await setup(t)
 const before=await snapshot()
 await db.exec('alter table variant_libraries drop constraint variant_libraries_owner_id_fkey')
 await assert.rejects(install(),/no rows/)
 await db.exec('rollback')
 assert.deepEqual(await snapshot(),before)
 assert.equal((await db.query("select count(*)::int n from pg_constraint where confrelid='auth.users'::regclass and confdeltype='c'")).rows[0].n,13)
})

test('business access narrows existing policies while preserving storefront reads and public order intake',async t=>{
 const {db,a,b,install}=await setup(t)
 await install()
 const shop=randomUUID(),order=randomUUID()
 await db.exec(`insert into stores values('${shop}','${a}','original');
 insert into store_homepage_configs(id,store_id) values(gen_random_uuid(),'${shop}');
 update orders set id='${order}' where seller_user_id='${a}';`)
 for(const table of Object.keys(scopes).filter(x=>x.startsWith('public.'))){
   await db.exec(`alter table ${table} enable row level security;
    grant all on ${table} to authenticated,anon;
    create policy broad on ${table} for all using(true) with check(true);`)
 }
 await db.exec('begin;'+await migrate('20270102192057_business_access')+'commit;set role anon')
 const count=async tbl=>(await db.query('select count(*)::int n from '+tbl)).rows[0].n
 const resolve=async()=> (await db.query('select cs_order_business_v1($1) v',[order])).rows[0].v
 await assert.rejects(resolve(),/permission/)
 assert.equal(await count('stores'),1)
 assert.equal(await count('store_homepage_configs'),1)
 assert.equal(await count('orders'),0)
 await db.query('insert into orders(seller_user_id) values($1)',[a])
 await db.exec(`set role authenticated;set test.actor='${b}';set request.headers='{"x-user-id":"${a}"}'`)
 assert.equal(await count('orders'),1)
 assert.equal(await count('products'),1)
 assert.equal((await db.query('update store_homepage_configs set layout=null returning id')).rows.length,0)
 await assert.rejects(db.query('insert into inventories(id,user_id) values(gen_random_uuid(),$1)',[a]),/row-level/)
 await db.exec(`set test.actor='${a}'`)
 assert.equal((await db.query('update store_homepage_configs set layout=null returning id')).rows.length,1)
 await assert.rejects(resolve(),/permission/)
 await db.exec('set role service_role')
 assert.equal((await resolve()).namespace,a)
 await db.exec('reset role')
 await db.query('delete from auth.users where id=$1',[a])
 await db.exec('set role service_role')
 assert.equal(await resolve(),null)
})

import {mediaOwner,mayDeleteKey,matchesSelection} from '../../lib/businessMedia.mjs'
import {verifyOrderBusiness} from '../../lib/orderBusiness.mjs'
test('uploads and cleanup reject stale selections and foreign keys',async()=>{
 const uid=randomUUID(),id=randomUUID()
 const record={id,namespace:uid,generation:1}
 const env={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'test'}
 const request=async()=>({ok:true,json:async()=>record})
 const h={authorization:'Bearer test','x-cs-business':id,'x-cs-generation':'1'}
 assert.deepEqual(await mediaOwner(h,uid,env,request),{id:uid,scoped:false})
 for(const patch of [{'x-cs-business':uid},{'x-cs-generation':'2'},{'x-cs-generation':undefined}]){
   assert.equal(matchesSelection({...h,...patch},record),false)
   assert.equal(await mediaOwner({...h,...patch},uid,env,request),null)
 }
 for(const key of [uid+'/shelf/p.png','products/'+uid+'/p/x.jpg','users/'+uid+'/uploads/p.png'])assert.ok(mayDeleteKey(key,uid))
 for(const key of ['products/'+id+'/p/x.jpg',uid+'/../x',uid+'/%2e%2e/x',uid+'/','users/'+uid+'other/x'])assert.equal(mayDeleteKey(key,uid),false)
})
test('provider requests stop before credentials for wrong, missing or unverified orders',async()=>{
 const order=randomUUID(),ns=randomUUID(),id=randomUUID()
 const data={id,namespace:ns,generation:2}
 const mock=response=>({rpc:async(name,args)=>{
   assert.equal(name,'cs_order_business_v1')
   assert.deepEqual(args,{order_key:order})
   return response
 }})
 assert.equal(await verifyOrderBusiness(mock({data}),order,ns),id)
 for(const bad of [{data:null},{error:true,data},{data:{...data,namespace:id}},{data:{...data,generation:0}}])
   await assert.rejects(verifyOrderBusiness(mock(bad),order,ns),/unavailable/)
})
test('deployed compatibility migrations support the isolated ownership cutover',async t=>{
 const {db,a,b,install}=await setup(t)
 await install()
 for(const table of Object.keys(scopes).filter(x=>x.startsWith('public.')))await db.exec('alter table '+table+' enable row level security')
 await db.exec('begin;'+await migrate('20270102192057_business_access')+'commit;')
 await db.exec('begin;'+await migrate('20270102192334_reserve_business_keys')+'commit;')
 const order=randomUUID()
 await db.query('update orders set id=$1 where seller_user_id=$2',[order,a])
 await db.exec(await read('business'))
 await db.exec(await read('workspace'))
 await db.query('update business_private.businesses set owner_uid=$1,generation=2 where owner_uid=$2',[b,a])
 await db.exec('set role service_role')
 const result=(await db.query('select cs_order_business_v1($1) r',[order])).rows[0].r
 assert.equal(result.namespace,a)
 assert.equal(result.generation,2)
})

test('existing unassigned records are preserved and cannot attach to a new login or store',async t=>{
 const {db,a,install}=await setup(t)
 await install()
 const retired=randomUUID(),missing=randomUUID()
 await db.exec(`insert into warehouses(id,user_id) values(gen_random_uuid(),'${retired}');
 insert into inventories(id,user_id) values(gen_random_uuid(),'${retired}');
 insert into stores values('${retired}','${retired}','old');
 insert into store_homepage_configs(id,store_id) values(gen_random_uuid(),'${missing}');
 begin;
 ${await migrate('20270102192334_reserve_business_keys')}
 commit;`)
 assert.equal((await db.query('select * from cs_identity.reserved_keys')).rows.length,4)
 await assert.rejects(db.query('insert into auth.users values($1)',[retired]),/reserved/)
 await assert.rejects(db.query('insert into stores(id,seller_user_id) values($1,$2)',[missing,a]),/reserved/)
 await db.query('insert into stores(id,seller_user_id) values($1,$2)',[randomUUID(),a])
 await db.query('insert into auth.users values($1)',[randomUUID()])
 assert.equal((await db.query('select * from cs_identity.store_homepage_configs where business_id is null')).rows.length,1)
 await db.exec('set role authenticated')
 await assert.rejects(db.query('select * from cs_identity.reserved_keys'),/permission/)
})
