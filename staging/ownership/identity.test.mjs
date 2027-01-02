import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {scopes} from './inventory.mjs'
const read=file=>readFile(new URL(file,import.meta.url),'utf8')
test('additive rollout, existing sessions, signup, stale JWT and all legacy areas',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const [a,b,c,store,orphan]=Array.from({length:5},()=>randomUUID())
 const one=async q=>(await db.query('select '+q+' v')).rows[0].v
 await db.exec(`
 create role anon; create role authenticated; create role service_role; create role signup;
 create schema auth; create table auth.users(id uuid primary key);
 grant usage on schema auth to signup; grant insert on auth.users to signup;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 insert into auth.users values('${a}'),('${b}');
 ${await read('sample.sql')}
 insert into public.stores values('${store}','${a}','shop');
 insert into public.products(user_id,product_id,data) values('${a}','first','{"v":1}');
 insert into public.store_homepage_configs(store_id) values('${store}'),('${orphan}');
 begin;
 ${await read('../../supabase/migrations/20270102133000_business_identity.sql')}
 commit;
 `)
 for(const [table,key] of Object.entries(scopes)){
   if(table==='public.user_push_tokens')continue
   const name=table.split('.')[1]
   if(name!=="stores")await db.exec(`insert into ${table}(${key}) values('${key==='store_id'?store:a}')`)
   assert.ok(await one(`exists(select from cs_identity.${name} where business_id=(select business_id from cs_identity.businesses where owner_uid='${a}'))`))
   assert.equal(await one(`(select count(*) from cs_identity.${name})=(select count(*) from ${table})`),true)
 }
 assert.equal(await one('(select count(*) from cs_identity.store_homepage_configs where business_id is null)'),1)
 await db.exec(`set role signup; insert into auth.users values('${c}');reset role;set role anon`)
 const mine=()=>one('cs_my_business_v1()')
 await assert.rejects(mine(),/permission/)
 await db.exec(`set role authenticated;set test.uid='${a}'`)
 const first=await mine()
 assert.notEqual(first.id,a)
 assert.equal(first.namespace,a)
 await assert.rejects(one('(select count(*) from cs_identity.products)'),/permission/)
 await db.exec(`set test.uid='${c}'`)
 assert.equal((await mine()).namespace,c)
 await db.exec(`reset role; set test.uid='${a}'`)
 await assert.rejects(db.exec(`update cs_identity.businesses set owner_uid=gen_random_uuid() where owner_uid='${a}'`))
 assert.deepEqual(await mine(),first)
 await db.exec(`delete from auth.users where id='${a}'`)
 assert.equal(await mine(),null)
 assert.equal(await one(`(select count(*) from cs_identity.products where business_id='${first.id}')`),2)
 await assert.rejects(db.exec(`insert into auth.users values('${a}')`))
 assert.equal(await mine(),null)
})

import {identityCache,checkedBusiness} from '../../src/ownership/identity.mjs'
test('client coalesces reads and preserves original offline names across login changes',async()=>{
 const [a,b,id]=[randomUUID(),randomUUID(),randomUUID()]
 const cache=identityCache()
 let count=0,finish
 const row={id,namespace:a,generation:1}
 const read=()=>{count++;return row}
 assert.equal(cache.namespace(a),a)
 await Promise.all(Array.from({length:20},()=>cache.resolve(a,read)))
 assert.equal(count,1)
 assert.equal(cache.namespace(a),a)
 assert.equal(cache.namespace(b),b)
 assert.throws(()=>checkedBusiness(a,{...row,generation:2}))
 cache.clear()
 const stale=cache.resolve(a,()=>new Promise(resolve=>{finish=resolve}))
 await Promise.resolve()
 assert.equal(await cache.resolve(b,read),null)
 finish(row)
 assert.equal(await stale,null)
 assert.equal(await cache.resolve('guest-123',read),null)
 assert.equal((await cache.resolve(a,read)).id,id)
})
