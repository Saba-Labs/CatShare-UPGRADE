import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {sellerSQL} from './build-seller.mjs'
import {sellerRequest,scopedStorage} from '../../src/ownership/sellerScope.mjs'

const a=randomUUID(),b=randomUUID(),other=randomUUID(),inv=randomUUID(),dst=randomUUID()
test('regular seller paths address only the selected business after transfer',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const install=async file=>db.exec(await readFile(new URL(file+'.sql',import.meta.url),'utf8'))
 await install('sample')
 await db.exec(`
 set catshare.disposable='yes';
 create role service_role; create role authenticated; create role anon;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.actor')::uuid $$;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
 insert into auth.users values ('${a}',now()),('${b}',now());
 alter table products add column name text,add column sku text,add column position bigint,add column updated_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,product_id);
 alter table deleted_products add column deleted_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,product_id);
 alter table categories add column name text,add column created_at timestamptz default now(),add column updated_at timestamptz,alter column id set default gen_random_uuid(),add unique(user_id,category_id);
 alter table fields_definition add column updated_at timestamptz,alter column id set default gen_random_uuid();
 alter table catalogues_definition add column updated_at timestamptz,alter column id set default gen_random_uuid();
 insert into stores values(gen_random_uuid()::text,'${a}','original'),(gen_random_uuid()::text,'${b}','separate');
 insert into inventories(id,user_id) values('${inv}','${a}'),('${dst}','${a}'),('${other}','${b}');
 create function public.transfer_inventory(uuid,uuid,text,text,numeric,text) returns jsonb language sql as $$
   select jsonb_build_object('owner',current_setting('request.headers')::json->>'x-user-id') $$;
 `)
 await db.exec('begin');await install('../../supabase/migrations/20270102125745_business_identity');await db.exec('commit')
 await install('business')
 await install('workspace')
 await db.exec(await sellerSQL())
 await db.exec(`
   create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz);
   create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',current_setting('test.sid')) $$;
 `)
 await install('transfer')
 const [{id}]=(await db.query('select id from business_private.businesses where owner_uid=$1',[a])).rows
 const login=async(uid,generation)=>db.exec(`reset role;set test.actor='${uid}';set request.headers='{"x-cs-business":"${id}","x-cs-generation":"${generation}","x-user-id":"${b}"}';set role authenticated`)
 await login(a,1)
 const commit=async items=>(await db.query('select cs_commit_business($1,$2::jsonb) r',[a,JSON.stringify(items)])).rows[0].r
 const snap=async()=>(await db.query('select cs_snapshot_business() r')).rows[0].r
 const k='p:hat'
 const revisions=await commit([{id:k,data:{id:'hat',name:'Hat'},position:0},{id:'catalogues',expected:[],data:{name:'Retail'}},{id:'categories',expected:[],data:[{id:'caps',name:'Caps'}]}])
 assert.equal((await snap()).rows[0].row.business_id,id)
 const sign=async uid=>{
   // PGlite clocks can share a millisecond. A fresh session must follow the prior action.
   await new Promise(resolve=>setTimeout(resolve,5))
   const sid=randomUUID()
   await db.exec(`reset role;insert into auth.sessions values('${sid}','${uid}',clock_timestamp(),null);set test.sid='${sid}'`)
   await login(uid,1)
 }
 const list=async()=> (await db.query('select * from cs_transfer_list()')).rows
 const step=(action,rid=null)=>db.query('select cs_transfer_step($1,1,$2,$3,$4)',[id,b,rid,action])
 const clear=()=>db.exec(`reset role;insert into business_private.clearance(business_id,generation,recipient,restore_verified,devices_synced,media_verified,billing_cleared,integrations_cleared,valid_until)
 values('${id}',1,'${b}',true,true,true,true,true,now()+interval '10 minutes');set role authenticated`)
 await db.exec(`reset role;insert into business_private.originals
   select business_id,product_id,xmin::text,repeat('a',64) from products where business_id='${id}'`)
 const originals=async()=> (await db.query('select * from cs_originals($1)',[id])).rows.length
 await sign(b)
 assert.equal(await originals(),0)
 await sign(a)
 assert.equal(await originals(),1)
 await assert.rejects(step('invite'),/Review backup/)
 const upload=async epoch=>(await db.query('select cs_media_namespace($1,$2) ns',[id,epoch])).rows[0].ns
 assert.equal(await upload(1),a)
 await assert.rejects(clear(),/active devices/)
 await db.exec(`reset role;update business_private.businesses set device_until=now()-interval '1 second' where id='${id}'`)
 await clear()
 await assert.rejects(db.query('select cs_device_open($1,1)',[id]),/under review/)
 await assert.rejects(upload(1),/under review/)
 await step('invite')
 let rid=(await list())[0].request_id
 await assert.rejects(step('accept',rid),/Wrong account/)
 await assert.rejects(step('confirm',rid),/sign in again/)
 await db.exec(`reset role;update stores set store_slug=store_slug where business_id='${id}'`)
 await sign(b)
 await assert.rejects(step('accept',rid),/Review backup/)
 await step('decline',rid)
 const shop=randomUUID()
 await db.exec(`reset role;
   update stores set id='${shop}' where store_slug='original';
   insert into catshare_blush.assignments(store_id,owner_id) values('${shop}','${a}');
   insert into user_subscriptions(user_id,product_id,status,purchase_token) values('${a}','pro','active','private');
   insert into seller_integrations(id,seller_user_id,metadata)
   values(gen_random_uuid(),'${a}','{"provider":"razorpay"}'),(gen_random_uuid(),'${a}','{"provider":"shiprocket"}');
 `)
 const blush=async epoch=>(await db.query('select cs_owns_blush($1,$2,$3) ok',[id,epoch,shop])).rows[0].ok
 await sign(a)
 assert.equal(await blush(1),true)
 await clear()
 await assert.rejects(step('invite'),/holds/)
 const approve=()=>db.exec(`reset role;update business_private.clearance set approved_services=business_private.services('${id}','${a}','${b}') where business_id='${id}'; set role authenticated`)
 await approve()
 await db.exec(`reset role;update seller_integrations set metadata=metadata;set role authenticated`)
 await assert.rejects(step('invite'),/holds/)
 await approve()
 await step('invite')
 const previous=rid
 rid=(await list())[0].request_id
 await sign(b)
 await assert.rejects(step('accept',previous),/Stale/)
 await step('accept',rid)
 await assert.rejects(step('confirm',rid),/Wrong account/)
 await sign(a)
 assert.equal((await list())[0].accepted,true)
 await db.exec(`reset role; alter table business_private.events add constraint force_abort check(false);set role authenticated`)
 await assert.rejects(step('confirm',rid),/force_abort/)
 await db.exec('reset role;alter table business_private.events drop constraint force_abort')
 const checkServices=async uid=>{
   assert.equal((await db.query('select user_id from user_subscriptions')).rows[0].user_id,uid)
   assert.deepEqual((await db.query('select seller_user_id from seller_integrations')).rows.map(x=>x.seller_user_id),[a,a])
 }
 await checkServices(a)
 await sign(a)
 await step('confirm',rid)
 const plan=async (bid,epoch)=>(await db.query('select cs_business_plan($1,$2) p',[bid,epoch])).rows[0].p
 await assert.rejects(upload(2),/Refresh/)
 await assert.rejects(plan(id,1),/Refresh/)
 await assert.rejects(plan(id,2),/Refresh/)
 const service=async epoch=>(await db.query('select cs_service_scope($1,$2) uid',[id,epoch])).rows[0].uid
 await assert.rejects(service(1),/Refresh/)
 await assert.rejects(service(2),/Refresh/)
 assert.equal(await blush(2),false)
 await db.exec('reset role')
 await checkServices(a)
 await login(a,1)
 await assert.rejects(step('confirm',rid),/Refresh/)
 assert.equal((await list()).length,0)
 assert.notEqual((await db.query('select id from cs_my_businesses()')).rows[0].id,id)
 await sign(b)
 assert.equal((await db.query('select id from cs_my_businesses()')).rows.length,2)
 await login(a,1)
 await assert.rejects(db.query('select cs_device_open($1,1)',[id]),/Refresh/)
 await assert.rejects(snap,/Refresh/)
 await assert.rejects(commit([{id:k,active:revisions[k],data:{id:'hat'}}]),/Refresh/)
 await login(b,2)
 const otherBusiness=(await db.query('select id from cs_my_businesses() where id<>$1',[id])).rows[0].id
 assert.equal(await plan(otherBusiness,1),null)
 await assert.rejects(plan(id,1),/Refresh/)
 const paid=await plan(id,2)
 assert.equal(paid.product_id,'pro')
 assert.equal(paid.status,'active')
 assert.equal('purchase_token' in paid,false)
 await assert.rejects(db.query('select * from user_subscriptions'),/permission/)
 assert.equal(await upload(2),a)
 assert.equal(await service(2),a)
 await assert.rejects(service(1),/Refresh/)
 assert.equal(await blush(2),true)
 assert.equal(await originals(),0)
 const snapshot=await snap()
 assert.equal(snapshot.owner,b)
 assert.equal(snapshot.rows[0].row.user_id,b)
 assert.equal(snapshot.catalogues[0].user_id,b)
 assert.equal(snapshot.categories[0].user_id,b)
 const known=(await db.query('select cs_snapshot_business($1) r',[{[k]:revisions[k]}])).rows[0].r
 assert.equal(known.rows[0].row,null)
 assert.equal((await db.query("select user_id from products where product_id='hat'")).rows[0].user_id,a)
 assert.equal(snapshot.catalogues[0].data.name,'Retail')
 assert.equal(snapshot.categories[0].data.name,'Caps')
 const edit={id:k,active:revisions[k],data:{id:'hat',name:'New'}}
 const updated=await commit([edit])
 await assert.rejects(commit([edit]),/conflict/)
 await commit([{id:'d:hat',active:updated[k],data:edit.data}])
 assert.equal((await snap()).rows[0].id,'d:hat')
 assert.equal((await snap()).rows[0].row.user_id,b)
 await db.exec('begin read only')
 assert.deepEqual((await db.query('select store_slug from stores')).rows,[{store_slug:'original'}])
 await db.exec('commit')
 await db.query("insert into orders(id,seller_user_id,items) values(gen_random_uuid(),$1,'[]')",[a])
 await assert.rejects(db.query("insert into orders(id,seller_user_id) values(gen_random_uuid(),$1)",[b]),/row-level security/)
 await assert.rejects(db.query('delete from products'),/permission/)
 const transfer=async to=>(await db.query("select cs_stock_business('transfer_inventory',$1) r",[{p_from_inventory_id:inv,p_to_inventory_id:to,p_qty:1}])).rows[0].r
 await assert.rejects(transfer(other),/Inventory unavailable/)
 assert.equal((await transfer(dst)).owner,a)
 assert.equal((await db.query("select current_setting('request.headers')::json->>'x-user-id' h")).rows[0].h,b)
})
test('scope writes only owner fields and refuses legacy side effects',()=>{
 const scope={id:other,generation:3,namespace:a,uid:b}
 const send=(path,row)=>sellerRequest(scope,'https://example.test/rest/v1/'+path,{headers:{'x-user-id':b},body:JSON.stringify(row)})
 const req=send('orders?seller_user_id=eq.'+b,[{seller_user_id:b,items:[{id:b}]}])
 assert.equal(new URL(req.url).searchParams.get('seller_user_id'),'eq.'+a)
 assert.deepEqual(JSON.parse(req.init.body),[{seller_user_id:a,items:[{id:b}]}])
 assert.equal(req.init.headers.get('x-cs-generation'),'3')
 assert.equal(req.init.headers.has('x-user-id'),false)
 assert.throws(()=>send('products',{user_id:other}))
 assert.throws(()=>send('rpc/delete_user_account',{}))
 assert.match(send('rpc/cs_commit_v1',{owner_id:b}).url,/cs_commit_business/)
 assert.match(send('rpc/transfer_inventory',{}).url,/cs_stock_business/)
})
test('clearing one seller cache preserves other owners, generations and login',()=>{
 const map=new Map([['session','auth']])
 const raw={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
 const old=scopedStorage(raw,'a:1:'),next=scopedStorage(raw,'b:2:')
 old.setItem('products','first');next.setItem('products','second')
 assert.deepEqual(Object.keys(next),['products'])
 next.clear()
 assert.equal(old.getItem('products'),'first')
 assert.equal(raw.getItem('session'),'auth')
})
