import {PGlite} from '@electric-sql/pglite'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {decide,mine,resolve,mediaKey,readProduct,editProduct} from './business.mjs'
import {scopes} from './inventory.mjs'
const file=name=>readFile(new URL(name,import.meta.url),'utf8')
const [a,b,c,store]=Array.from({length:4},()=>randomUUID())
async function seed(db){
  await db.exec(await file('sample.sql'))
  await db.exec(`
    set catshare.disposable='yes';
    create schema auth;
    create role anon; create role service_role; create role authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;
    alter table products add column updated_at timestamptz;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
    insert into auth.users values ('${a}',now()),('${b}',now());
    alter table products add foreign key(user_id) references auth.users on delete cascade;
    insert into products values(gen_random_uuid(),'${a}','p','c','{"imageUrl":"products/${a}/p/photo.png"}');
    insert into fields_definition values(gen_random_uuid(),'${b}','{"saved":"retain"}');
    insert into stores values('${store}','${a}','old-shop');
    insert into store_homepage_configs values(gen_random_uuid(),'${store}','{"title":"draft"}','{"title":"published"}');
    insert into orders values(gen_random_uuid(),'${a}','["p"]',100.10,'${store}','old-shop');
    insert into deleted_products values(gen_random_uuid(),'${a}','archived','{}');
    create role legacy;
    grant select on products to legacy;
    create policy legacy_all on products for select using(true);
    create function sandbox.fail() returns trigger language plpgsql as $$ begin raise exception 'Side effect'; end $$;
    create trigger side_effect after update on products for each row execute function sandbox.fail();
  `)
  await db.exec('begin;'+await file('../../supabase/migrations/20270102125745_business_identity.sql')+'commit;')
}
async function contents(db){
  const all={}
  for(const table of Object.keys(scopes)){
    if(['public.user_subscriptions','public.user_push_tokens','public.seller_integrations'].includes(table))continue
    all[table]=(await db.query('select to_jsonb(t)::text v from '+table+' t order by v')).rows
  }
  return all
}
test('migrate, approve, transfer only the owner, retire login, preserve every business row',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  await seed(db)
  const original=(await db.query('select business_id from cs_identity.businesses where owner_uid=$1',[a])).rows[0].business_id
  await db.exec(await file('business.sql'))
  await db.exec(await file('workspace.sql'))
  const before=await contents(db)
  const [business]=await mine(db,a),[existing]=await mine(db,b)
  assert.notEqual(business.id,a)
  assert.equal(business.id,original)
  await assert.rejects(db.query('update business_private.businesses set generation=3 where id=$1',[original]),/fence/)
  assert.equal(await mediaKey(db,a,business,'p','photo.png'),'products/'+a+'/p/photo.png')
  await db.exec("set role legacy")
  assert.equal((await db.query('select * from products')).rows.length,0)
  await db.exec('reset role')
  await assert.rejects(db.query('delete from auth.users where id=$1',[a]),/foreign key/)
  await assert.rejects(db.query('update products set business_id=$1',[existing.id]),/Cross-business/)
  await assert.rejects(db.query("update products set data='{}'"),/Side effect/)
  const go=(action,id,key=null)=>db.transaction(async tx=>{
    const {rows:[{ms}]}=await tx.query('select floor(extract(epoch from clock_timestamp())*1000)::bigint ms')
    return decide(tx,business,action,{id,signedInAt:Number(ms)},b,key)
  })
  await assert.rejects(go('invite',a),/clearance/)
  await db.query(`insert into business_private.clearance(business_id,generation,recipient,restore_verified,devices_synced,media_verified,billing_cleared,integrations_cleared,valid_until)
    values ($1,1,$2,true,true,true,true,true,now()+interval '1 hour')`,[business.id,b])
  const first=await go('invite',a)
  await db.query('insert into orders(id,seller_user_id,store_id) values(gen_random_uuid(),$1,$2)',[a,store])
  await assert.rejects(go('accept',b,first.id),/clearance/)
  await go('cancel',a,first.id)
  before['public.orders']=(await contents(db))['public.orders']
  await db.query(`insert into business_private.clearance(business_id,generation,recipient,restore_verified,devices_synced,media_verified,billing_cleared,integrations_cleared,valid_until)
    values ($1,1,$2,true,true,true,true,true,now()+interval '1 hour')`,[business.id,b])
  const {id}=await go('invite',a)
  await assert.rejects(go('accept',a,id))
  await go('accept',b,id)
  await db.exec('select pg_sleep(0.01)')
  await assert.rejects(go('confirm',b,id))
  await db.query("insert into user_subscriptions(user_id,product_id) values ($1,'pro')",[b])
  await assert.rejects(go('confirm',a,id),/Transfer blocked/)
  await db.query('delete from user_subscriptions where user_id=$1',[b])
  await db.query('insert into seller_integrations(id,seller_user_id) values(gen_random_uuid(),$1)',[a])
  await assert.rejects(go('confirm',a,id),/Transfer blocked/)
  assert.equal((await mine(db,a))[0].id,business.id)
  await db.query('delete from seller_integrations where seller_user_id=$1',[a])
  assert.equal((await go('confirm',a,id)).status,'confirm')
  await assert.rejects(go('confirm',a,id))
  await assert.rejects(resolve(db,a,business))
  await assert.rejects(resolve(db,b,business))
  const owned=await mine(db,b)
  assert.equal(owned.length,2)
  assert.deepEqual(owned.find(x=>x.id===existing.id),existing)
  const current=owned.find(x=>x.id===business.id)
  assert.equal(current.generation,2)
  assert.equal(await mediaKey(db,b,current,'p','photo.png'),'products/'+a+'/p/photo.png')
  const product=JSON.parse(before['public.products'][0].v)
  await assert.rejects(db.transaction(tx=>readProduct(tx,b,existing,product.id)),/unavailable/)
  const [empty]=await mine(db,a)
  assert.notEqual(empty.id,business.id)
  assert.notEqual((await resolve(db,a,empty)).namespace,a)
  assert.equal((await db.query('select count(*)::int n from products where business_id=$1',[empty.id])).rows[0].n,0)
  await assert.rejects(db.query('delete from auth.users where id=$1',[a]),/foreign key/)
  // Remove only the unused replacement workspace to exercise former-login deletion.
  await db.query('delete from business_private.businesses where id=$1',[empty.id])
  await db.query('delete from auth.users where id=$1',[a])
  assert.deepEqual(await contents(db),before)
  assert.equal((await db.query('select business_id from cs_identity.products')).rows[0].business_id,original)
  await db.query('insert into auth.users values ($1,now())',[c])
  await db.exec('drop trigger side_effect on products')
  const read=()=>db.transaction(tx=>readProduct(tx,b,current,product.id))
  const firstRead=await read()
  const edit=(uid,scope)=>db.transaction(tx=>editProduct(tx,uid,scope,product.id,firstRead.revision,{subtitle:'new'}))
  await assert.rejects(edit(a,business),/Refresh/)
  await assert.rejects(edit(b,business),/Refresh/)
  await edit(b,current)
  await assert.rejects(edit(b,current),/changed/)
  assert.deepEqual((await read()).data,{...product.data,subtitle:'new'})
  const [fresh]=await mine(db,c)
  assert.notEqual((await resolve(db,c,fresh)).namespace,c)
})
test('unmapped records roll back the entire migration',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  await seed(db)
  await db.query('insert into warehouses values(gen_random_uuid(),$1)',[c])
  await assert.rejects(db.exec(await file('business.sql')),/null/)
  await db.exec('rollback;reset role')
  assert.equal((await db.query("select to_regnamespace('business_private') as schema")).rows[0].schema,null)
  assert.equal((await db.query('select * from products')).rows.length,1)
})

test('all 13 seller cascades leave the login while notifications remain personal',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await seed(db)
 const tables=['products','catalogues_definition','categories','deleted_products','fields_definition',
   'product_history','user_settings','category_covers','variant_libraries','orders','share_links',
   'user_subscriptions','r2_cleanup_queue']
 for(const table of [...tables,'user_push_tokens']){
   const key=scopes['public.'+table]
   if(table!=='products')await db.exec('alter table public.'+table+' add foreign key('+key+') references auth.users on delete cascade')
   await db.query('insert into public.'+table+'('+key+') values($1)',[a])
 }
 await db.exec(await file('business.sql'))
 const remaining=await db.query("select conrelid::regclass::text tbl from pg_constraint where confrelid='auth.users'::regclass and confdeltype='c'")
 assert.deepEqual(remaining.rows,[{tbl:'user_push_tokens'}])
 const snapshot=async()=>Promise.all(tables.map(async table=>(await db.query('select to_jsonb(t) as data from public.'+table+' t order by 1')).rows))
 const before=await snapshot()
 await db.query('update business_private.businesses set owner_uid=$1,generation=generation+1 where owner_uid=$2',[b,a])
 await db.query('delete from auth.users where id=$1',[a])
 assert.deepEqual(await snapshot(),before)
 assert.equal((await db.query('select * from user_push_tokens')).rows.length,0)
 await assert.rejects(db.query('delete from auth.users where id=$1',[b]),/foreign key/)
})
test('only individually reviewed orphan rows stay frozen, private and unassigned',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await seed(db)
 const missing=randomUUID()
 await db.exec(`
  insert into stores values('${c}','${c}','orphan');
  insert into warehouses values('${c}','${c}');
  insert into inventories values('${c}','${c}','${c}');
  insert into store_homepage_configs values(gen_random_uuid(),'${missing}','{}','{}'),(gen_random_uuid(),'${c}','{}','{}');
  ${await file('isolation.sql')}
 `)
 const areas=['stores','store_homepage_configs','warehouses','inventories']
 for(const area of areas){
   await db.exec(`insert into cs_identity.held_rows select 'public.${area}',id::text,
      sha256(convert_to(to_jsonb(t)::text,'UTF8')) from public.${area} t
      where id::text in(select id::text from cs_identity.${area} where business_id is null)`)
 }
 const install=async()=>db.exec(await file('business.sql'))
 await db.exec("update stores set store_slug='changed' where store_slug='orphan'")
 await assert.rejects(install(),/Held record mismatch/)
 await db.exec("rollback;update stores set store_slug='orphan' where store_slug='changed'")
 await install()
 for(const area of areas){
   const rows=await db.query('select * from public.'+area+' where business_id is null')
   assert.equal(rows.rows.length,area==='store_homepage_configs'?2:1)
   await assert.rejects(db.exec('delete from public.'+area+' where business_id is null'),/Held record/)
 }
 await assert.rejects(db.query('update stores set seller_user_id=$1 where business_id is null',[a]),/Held record/)
 await assert.rejects(db.query("insert into stores(id,seller_user_id) values($1,$2)",[missing,b]),/reserved/)
 await assert.rejects(db.query('insert into store_homepage_configs(store_id) values($1)',[c]),/Cross-business/)
 await db.exec('set role authenticated')
 await assert.rejects(db.query('select * from cs_identity.held_rows'),/permission/)
})

test('legacy deletion requires a fresh matching identity and is retired at cutover',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await seed(db)
 await db.exec(`
   create function public.delete_user_account(user_id uuid) returns json language plpgsql
   security definer set search_path=public as $$
   begin
     delete from auth.users where id=user_id;
     return json_build_object('success',true);
   end $$;
   begin;
   ${await file('../../supabase/migrations/20270102183126_guard_legacy_account_deletion.sql')}
   commit;
   set role anon;
 `)
 const remove=uid=>db.query('select public.delete_user_account($1) result',[uid])
 await assert.rejects(remove(a),/permission/)
 await db.exec('set role authenticated')
 await assert.rejects(remove(a),/Sign in/)
 await db.exec("set test.actor='"+a+"'")
 await assert.rejects(remove(b),/Sign in/)
 await assert.rejects(remove(null),/Sign in/)
 await assert.rejects(db.query('select cs_identity.delete_user_account($1)',[a]),/permission/)
 await db.exec('begin')
 assert.equal((await remove(a)).rows[0].result.success,true)
 await db.exec('rollback;reset role')
 await db.exec(await file('business.sql'))
 await db.exec('set role authenticated')
 await assert.rejects(remove(a),/permission/)
 await db.exec('reset role')
 assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n,2)
})
