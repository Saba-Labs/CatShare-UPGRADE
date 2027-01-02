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
 create role authenticated; create role anon;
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
 await install('business')
 await install('workspace')
 await db.exec(await sellerSQL())
 const [{id}]=(await db.query('select id from business_private.businesses where owner_uid=$1',[a])).rows
 const login=async(uid,generation)=>db.exec(`reset role;set test.actor='${uid}';set request.headers='{"x-cs-business":"${id}","x-cs-generation":"${generation}","x-user-id":"${b}"}';set role authenticated`)
 await login(a,1)
 const commit=async items=>(await db.query('select cs_commit_business($1,$2::jsonb) r',[a,JSON.stringify(items)])).rows[0].r
 const snap=async()=>(await db.query('select cs_snapshot_business() r')).rows[0].r
 const k='p:hat'
 const revisions=await commit([{id:k,data:{id:'hat',name:'Hat'},position:0},{id:'catalogues',expected:[],data:{name:'Retail'}},{id:'categories',expected:[],data:[{id:'caps',name:'Caps'}]}])
 assert.equal((await snap()).rows[0].row.business_id,id)
 await db.exec(`reset role;update business_private.businesses set owner_uid='${b}',generation=2 where id='${id}'`)
 await login(a,1)
 await assert.rejects(snap,/Refresh/)
 await assert.rejects(commit([{id:k,active:revisions[k],data:{id:'hat'}}]),/Refresh/)
 await login(b,2)
 const snapshot=await snap()
 assert.equal(snapshot.catalogues[0].data.name,'Retail')
 assert.equal(snapshot.categories[0].data.name,'Caps')
 const edit={id:k,active:revisions[k],data:{id:'hat',name:'New'}}
 const updated=await commit([edit])
 await assert.rejects(commit([edit]),/conflict/)
 await commit([{id:'d:hat',active:updated[k],data:edit.data}])
 assert.equal((await snap()).rows[0].id,'d:hat')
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
