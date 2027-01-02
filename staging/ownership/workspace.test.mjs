import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {mediaOwner} from '../../lib/businessMedia.mjs'
const [a,b,pid,store]=Array.from({length:4},()=>randomUUID())
test('staging RPCs enforce roles, ownership changes, lost-update checks and billing isolation',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const install=async name=>db.exec(await readFile(new URL(name+'.sql',import.meta.url),'utf8'))
 await install('sample')
 await db.exec(`
   set catshare.disposable='yes';
   create schema auth;
   create role service_role; create role authenticated; create role anon;
   create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.actor')::uuid $$;
   create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
   insert into auth.users values ('${a}',now()),('${b}',now());
   alter table products add column updated_at timestamptz;
   insert into products(id,user_id,product_id,data) values ('${pid}','${a}','top','{"name":"Top","imageUrl":"original","variants":[1]}'),
    (gen_random_uuid(),'${b}','other','{}');
   insert into stores values ('${store}','${a}','shop');
   insert into orders(id,seller_user_id,store_id) values(gen_random_uuid(),'${a}','${store}');
   insert into catalogues_definition values(gen_random_uuid(),'${a}','{"retail":true}');
   insert into user_subscriptions values('${a}','pro');
   insert into seller_integrations values(gen_random_uuid(),'${a}','{"private":"secret"}');
 `)
 await db.exec('begin');await install('../../supabase/migrations/20270102125745_business_identity');await db.exec('commit')
 await install('business');await install('workspace')
 await db.exec(`insert into business_private.media_origin values(true,'https://media.invalid');set test.actor='${a}';set role anon`)
 await assert.rejects(db.query('select * from cs_my_businesses()'),/permission/)
 await db.exec('set role authenticated')
 const {rows:[{id}]}=await db.query('select * from cs_my_businesses()')
 const rows=async(area,epoch=1)=>(await db.query('select * from cs_business_rows($1,$2,$3)',[id,epoch,area])).rows
 for(const name of ['shelf','categories','pages','stock']) assert.equal((await rows(name)).length,0)
 for(const name of ['stores','orders','catalogues','products']) assert.equal((await rows(name)).length,1)
 await assert.rejects(rows('seller_integrations'),/Unsupported/)
 const check=async()=> (await db.query('select cs_business_checks($1,1) c',[id])).rows[0].c
 assert.deepEqual(await check(),['Review subscriptions','Review seller integrations'])
 const [first]=await rows('products')
 const edit=()=>db.query('select cs_business_subtitle($1,1,$2,$3,$4)',[id,pid,first.revision,'Cotton'])
 await edit();await assert.rejects(edit(),/changed/)
 const [changed]=await rows('products')
 const add=url=>db.query('select cs_business_photo($1,1,$2,$3,$4)',[id,pid,changed.revision,url])
 await assert.rejects(add('https://media.invalid/products/foreign/bad'),/Invalid media/)
 const photo='https://media.invalid/products/'+a+'/top/'+randomUUID()+'.png?v=1'
 await add(photo)
 await db.exec(`reset role;update business_private.businesses set owner_uid='${b}',generation=2 where id='${id}';set role authenticated`)
 await assert.rejects(rows('products',2),/Refresh/)
 await db.exec(`set test.actor='${b}'`)
 await assert.rejects(rows('products'),/Refresh/)
 assert.equal((await rows('products',2))[0].item.subtitle,'Cotton')
 assert.equal((await db.query('select cs_media_namespace($1,2) n',[id])).rows[0].n,a)
 await db.exec('reset role')
 const doc=(await db.query('select data from products where id=$1',[pid])).rows[0].data
 assert.deepEqual(doc.imageUrls,['original',photo]);assert.deepEqual(doc.variants,[1])
 assert.equal((await db.query('select user_id from user_subscriptions')).rows[0].user_id,a)
})
test('upload grant never falls back for missing, expired or foreign scopes',async()=>{
 const env={VERCEL_ENV:'preview',CS_BUSINESS_STAGE:'1',SUPABASE_URL:'https://demo.invalid',SUPABASE_SERVICE_ROLE_KEY:'test',CS_STAGE_BUCKET:'test',R2_BUCKET_NAME:'test'}
 const h={'x-cs-business':store,'x-cs-generation':'2',authorization:'Bearer test'}
 assert.equal(await mediaOwner({},a,env),null)
 assert.equal(await mediaOwner(h,a,{}),null)
 assert.equal(await mediaOwner(h,a,env,async()=>({ok:false})),null)
 assert.equal(await mediaOwner({},a,{}),null)
 const normal={authorization:'Bearer owner'}
 const live={...env,CS_BUSINESS_STAGE:'0'}
 const resolve=namespace=>async(url,options)=>{
   assert.equal(url.pathname,'/rest/v1/rpc/cs_my_business_v1')
   assert.equal(options.headers.Authorization,normal.authorization)
   assert.equal(options.body,'{}')
   return {ok:true,json:async()=>({id:store,generation:1,namespace})}
 }
 assert.deepEqual(await mediaOwner(normal,a,live,resolve(a)),{id:a,scoped:false})
 assert.equal(await mediaOwner(normal,a,live,resolve(b)),null)
 assert.equal(await mediaOwner(normal,a,live,async()=>{throw Error()}),null)
 const result=await mediaOwner(h,b,env,async(url,init)=>{
   assert.equal(init.headers.Authorization,h.authorization)
   assert.deepEqual(JSON.parse(init.body),{bid:store,epoch:2})
   return {ok:true,json:async()=>a}
 })
 assert.deepEqual(result,{id:a,scoped:true})
})
