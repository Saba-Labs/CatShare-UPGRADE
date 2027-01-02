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
async function setup(t,seedRows=true){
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
  await db.exec(`alter table public.${table} add foreign key(${col}) references auth.users(id) on delete cascade;`)
  if(seedRows)await db.exec(`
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
import {reviewArchive} from '../../src/ownership/reviewArchive.mjs'
import {sellerSQL} from './build-seller.mjs'
test('Phase 3 | restore, rollback and hand off a populated business through the approval RPC',async t=>{
 const {a,b,db:source,install}=await setup(t,false)
 let db=source
 const [shop,order,inv,warehouse]=Array.from({length:4},()=>randomUUID())
 await db.exec(`
 alter table auth.users add column email_confirmed_at timestamptz default now();
 alter table products add column name text,add column sku text,add column position bigint,add column updated_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,product_id);
 alter table deleted_products add column deleted_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,product_id);
 alter table categories add column name text,add column created_at timestamptz default now(),add column updated_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,category_id);
 alter table fields_definition add column updated_at timestamptz,alter column id set default gen_random_uuid();
 alter table catalogues_definition add column updated_at timestamptz,alter column id set default gen_random_uuid();
 insert into products(user_id,product_id,name,category_id,data) values
 ('${a}','same','Sender','tops','{"id":"same","name":"Sender","image":"products/${a}/same.png"}'),
 ('${b}','same','Recipient',null,'{"id":"same","name":"Recipient"}');
 insert into categories(user_id,category_id,name,data) values('${a}','tops','Tops','{"id":"tops"}');
 insert into category_covers values('${a}','{"tops":"products/${a}/same.png"}');
 insert into variant_libraries values('${a}','{"size":["S","M"]}');
 insert into deleted_products(user_id,product_id,data) values('${a}','old','{"id":"old"}');
 insert into catalogues_definition(user_id,data) values('${a}','{"name":"Retail"}'),('${b}','{"name":"Other"}');
 insert into fields_definition(user_id,data) values('${a}','{"name":"Material"}');
 insert into user_settings values(gen_random_uuid(),'${a}','{"currency":"INR"}'),(gen_random_uuid(),'${b}','{}');
 insert into product_history values('${a}','same','{"price":150}');
 insert into stores values('${shop}','${a}','original'),(gen_random_uuid()::text,'${b}','separate');
 insert into store_homepage_configs values(gen_random_uuid(),'${shop}','{"draft":1}','{"live":1}');
 insert into catshare_blush.assignments values('${shop}','${a}');
 insert into catshare_blush.search_copy values('${shop}','{"title":"Original"}');
 insert into share_links values('example','${a}','["same"]');
 insert into warehouses values('${warehouse}','${a}');
 insert into inventories values('${inv}','${warehouse}','${a}');
 insert into inventory_levels values(gen_random_uuid(),'${inv}','${a}','same','S',12);
 insert into inventory_movements values(gen_random_uuid(),'${a}','${inv}','same','S',-1);
 insert into orders values('${order}','${a}','["same"]',150,'${shop}','original');
 insert into order_payments values(gen_random_uuid(),'${order}','${a}','{"status":"paid"}');
 insert into order_shipments values(gen_random_uuid(),'${order}','${a}','{"status":"shipped"}');
 insert into user_subscriptions(user_id,product_id,status,purchase_token) values('${a}','pro','active','fake');
 insert into seller_integrations values(gen_random_uuid(),'${a}','{"provider":"razorpay"}'),(gen_random_uuid(),'${a}','{"provider":"shiprocket"}');
 insert into user_push_tokens values(gen_random_uuid(),'${b}');
 insert into r2_cleanup_queue values(1,'${b}');
 `)
 await install()
 for(const table of Object.keys(scopes).filter(x=>x.startsWith('public.')))await db.exec('alter table '+table+' enable row level security')
 for(const m of ['20270102192057_business_access','20270102192334_reserve_business_keys'])
   await db.exec('begin;'+await migrate(m)+'commit;')
 const snapshot=async conn=>{
   const rows={}
   for(const table of Object.keys(scopes)){
     rows[table]=(await conn.query('select to_jsonb(t) v from '+table+' t order by 1')).rows
     assert.ok(rows[table].length,table)
   }
   return rows
 }
 const before=await snapshot(db)
 const backup=await db.dumpDataDir('gzip')
 // Exercise the cutover on the recovered data, leaving the source untouched.
 db=new PGlite({loadDataDir:backup})
 t.after(()=>db.close())
 assert.deepEqual(await snapshot(db),before)
 await db.exec("set catshare.disposable='yes'")
 await db.exec(await read('business'))
 await db.exec(await read('workspace'))
 await db.exec(await sellerSQL())
 await db.exec(`
   create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz);
   create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',current_setting('test.sid')) $$;
 `)
 await db.exec(await read('transfer'))
 const [{id}]=(await db.query('select id from business_private.businesses where owner_uid=$1',[a])).rows
 const sign=async(uid,epoch=1,bid=id)=>{
   await new Promise(resolve=>setTimeout(resolve,5))
   const sid=randomUUID()
   await db.exec(`reset role;insert into auth.sessions values('${sid}','${uid}',clock_timestamp(),null);
    set test.sid='${sid}';set test.actor='${uid}';set request.headers='{"x-cs-business":"${bid}","x-cs-generation":"${epoch}","x-user-id":"${uid}"}';set role authenticated`)
 }
 const step=(action,rid=null)=>db.query('select cs_transfer_step($1,1,$2,$3,$4)',[id,b,rid,action])
 const list=async()=> (await db.query('select * from cs_transfer_list()')).rows
 const products=async()=> (await db.query('select cs_snapshot_business() r')).rows[0].r.rows.map(x=>x.row.product_id+'-'+(x.row.name??'shelf')).sort()
 const checkOwner=async(owner,generation)=>{
   await db.exec('reset role')
   assert.deepEqual((await db.query('select owner_uid,namespace,generation from business_private.businesses where id=$1',[id])).rows,
    [{owner_uid:owner,namespace:a,generation}])
   assert.deepEqual(await snapshot(db),baseline)
   assert.equal((await db.query('select * from business_private.events')).rows.length,generation-1)
 }
 const baseline=await snapshot(db)
 for(const [table,rows] of Object.entries(baseline)){
   const values=records=>records.map(({v:{business_id,...payload}})=>JSON.stringify(payload)).sort()
   assert.deepEqual(values(rows),values(before[table]),table)
 }
 // Local bucket double. Read the original key from the restored dataset.
 const key=before['public.products'].find(x=>x.v.user_id===a).v.data.image
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
 const bucket=async request=>{
   if(request.reviewMedia==='index')return {files:[{key,size:png.length,tag:'fixture'}],referenced:1}
   assert.equal(request.key,key)
   return png.subarray(request.offset)
 }
 const {blob}=await reviewArchive(bucket,()=>{})
 const verifyMedia=async()=>assert.equal((await reviewArchive(bucket,()=>{},blob)).count,1)
 await verifyMedia()
 await sign(a)
 assert.deepEqual(await products(),['old-shelf','same-Sender'])
 await assert.rejects(step('invite'),/holds/)
 // Only the disposable fixture supplies service and device approvals.
 await db.exec(`reset role;insert into business_private.clearance(business_id,generation,recipient,restore_verified,devices_synced,media_verified,billing_cleared,integrations_cleared,valid_until,approved_services)
 values('${id}',1,'${b}',true,true,true,true,true,now()+interval '10 minutes',business_private.services('${id}','${a}','${b}'));set role authenticated`)
 await step('invite')
 const rid=(await list())[0].request_id
 await sign(b)
 // An existing session issued at the boundary cannot count as fresh consent.
 await db.exec(`reset role;update auth.sessions set created_at=(select (info->>'created_at')::timestamptz from business_private.pending)
   where id=current_setting('test.sid')::uuid;set role authenticated`)
 await assert.rejects(step('accept',rid),/sign in again/)
 await sign(b)
 await step('accept',rid)
 await sign(a)
 await db.exec(`reset role;update auth.sessions set created_at=(select (info->>'accepted_at')::timestamptz from business_private.pending)
   where id=current_setting('test.sid')::uuid;set role authenticated`)
 await assert.rejects(step('confirm',rid),/sign in again/)
 await sign(a)
 await db.exec('begin')
 await step('confirm',rid)
 await checkOwner(b,2)
 await db.exec('rollback')
 await checkOwner(a,1)
 await sign(a)
 assert.equal((await list())[0].request_id,rid)
 await step('confirm',rid)
 await checkOwner(b,2)

 // Simulate a lost response. Recover the committed database before retrying.
 const committed=await db.dumpDataDir('gzip')
 await db.close()
 db=new PGlite({loadDataDir:committed})
 await checkOwner(b,2)
 for(const table of ['pending','clearance']){
   assert.deepEqual((await db.query('select 1 from business_private.'+table+' where business_id=$1',[id])).rows,[])
 }
 await sign(a)
 await assert.rejects(step('confirm',rid),/Refresh business access/)
 await checkOwner(b,2)
 await sign(a)
 await assert.rejects(products,/Refresh/)
 await assert.rejects(db.query('select cs_media_namespace($1,2)',[id]),/Refresh/)
 const fresh=(await db.query('select id from cs_my_businesses()')).rows
 assert.equal(fresh.length,1)
 await sign(a,1,fresh[0].id)
 assert.deepEqual(await products(),[])
 await sign(b,2)
 assert.deepEqual(await products(),['old-shelf','same-Sender'])
 const businesses=(await db.query('select id from cs_my_businesses()')).rows
 assert.equal(businesses.length,2)
 const other=businesses.find(row=>row.id!==id).id
 assert.equal((await db.query('select cs_media_namespace($1,2) ns',[id])).rows[0].ns,a)
 assert.equal((await db.query('select cs_service_scope($1,2) ns',[id])).rows[0].ns,a)
 assert.equal((await db.query('select cs_owns_blush($1,2,$2) ok',[id,shop])).rows[0].ok,true)
 await verifyMedia()
 await sign(b,1,other)
 assert.deepEqual(await products(),['same-Recipient'])
 await db.exec('reset role;set role service_role')
 const server={rpc:async(name,{order_key})=>{
   assert.equal(name,'cs_order_business_v1')
   return {data:(await db.query('select cs_order_business_v1($1) r',[order_key])).rows[0].r}
 }}
 assert.equal(await verifyOrderBusiness(server,order,a),id)
 await assert.rejects(verifyOrderBusiness(server,order,b),/unavailable/)
 assert.deepEqual(await snapshot(source),before)
})

