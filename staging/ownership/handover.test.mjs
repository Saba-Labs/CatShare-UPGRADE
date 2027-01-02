import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {transition} from '../../src/ownership/flow.mjs'
import {restoredBackup,handover,savePhoto} from './handover.mjs'

test('offline transfer, independent restore, access and stale device checks',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  const [from,to,store,order,wh,inventory,other]=Array.from({length:7},()=>randomUUID())
  const [photo,shelf,print]=['top','dress','print'].map(k=>'https://media.invalid/products/'+from+'/'+k)
  await db.exec(await readFile(new URL('sample.sql',import.meta.url),'utf8'))
  await db.exec(`
    insert into sandbox.accounts values ('${from}',true,true,false,1),('${to}',true,false,false,1);
    insert into products values(gen_random_uuid(),'${from}','top','co','{"imageUrl":"${photo}","variants":[{"imageUrls":["${print}"]}]}'),
      (gen_random_uuid(),'${other}','unrelated','other','{}');
    insert into deleted_products values(gen_random_uuid(),'${from}','dress','{"imageUrl":"${shelf}"}');
    insert into categories values(gen_random_uuid(),'${from}','co','{"name":"Co-ords"}');
    insert into category_covers values('${from}','{"co":"${photo}"}');
    insert into variant_libraries values('${from}','{"size":["small","large"]}');
    insert into catalogues_definition values(gen_random_uuid(),'${from}','{"prices":[499,399]}');
    insert into product_history values('${from}','top','{"price":499}');
    insert into fields_definition values(gen_random_uuid(),'${from}','{"field1":"print"}');
    insert into user_settings values(gen_random_uuid(),'${from}','{"currency":"INR"}');
    insert into stores values('${store}','${from}','demo-shop');
    insert into store_homepage_configs values(gen_random_uuid(),'${store}','{"title":"draft"}','{"title":"live"}');
    insert into catshare_blush.search_copy values('${store}','{"description":"test"}');
    insert into orders values('${order}','${from}','["top"]',499.50,'${store}','demo-shop');
    insert into order_payments values(gen_random_uuid(),'${order}','${from}','{}');
    insert into order_shipments values(gen_random_uuid(),'${order}','${from}','{}');
    insert into warehouses values('${wh}','${from}');
    insert into inventories values('${inventory}','${wh}','${from}');
    insert into inventory_levels values(gen_random_uuid(),'${inventory}','${from}','top','small',12);
    insert into inventory_movements values(gen_random_uuid(),'${from}','${inventory}','top','small',-1);
    insert into share_links values('sample','${from}','["top"]');
  `)
  for(const path of [photo,shelf,print]){
    const bytes=Buffer.from('sample bytes for '+path)
    await db.query('insert into sandbox.media values ($1,$2,$3,$4)',[path,from,bytes,createHash('sha256').update(bytes).digest('hex')])
  }
  const backup=await restoredBackup(db,from,to)
  const state={owner:{id:from,verified:true},recipient:{id:to,verified:true,occupied:false},
    workspace:{id:from,owner:from,version:1,pendingSync:false,billing:false,integrations:false},history:[]}
  const requestId=randomUUID()
  const invite=transition(state,'invite',{id:from,signedInAt:100,nonce:requestId},100)
  const approved=transition(invite,'accept',{id:to,signedInAt:105},105)
  await db.query('insert into sandbox.requests values ($1,$2,$3,1)',[requestId,approved.request,backup.baseline])
  const proof={from,to,requestId,actor:{id:from,signedInAt:110},now:110}
  const run=()=>handover(db,proof,backup)
  const first=async sql=>(await db.query(sql)).rows[0]
  await db.query('insert into fields_definition values(gen_random_uuid(),$1,$2)',[to,{}])
  await assert.rejects(run(),/Recipient conflict/)
  await db.query('delete from fields_definition where user_id=$1',[to])
  await db.exec("create function sandbox.damage() returns trigger language plpgsql as $$ begin update inventory_levels set on_hand=0; return new; end $$; create trigger damage after update on stores for each row execute function sandbox.damage()")
  await assert.rejects(run(),/Unexpected change/)
  assert.equal((await first('select on_hand from inventory_levels')).on_hand,'12')
  assert.equal((await first('select seller_user_id from stores')).seller_user_id,from)
  await db.exec('drop trigger damage on stores')
  await run()
  assert.equal((await first('select seller_user_id from orders')).seller_user_id,to)
  assert.equal((await first("select user_id from products where product_id='unrelated'")).user_id,other)
  assert.equal((await first('select user_id from deleted_products')).user_id,to)
  for(const id of [from,to]) await assert.rejects(savePhoto(db,{id,epoch:1},photo,Buffer.from('stale')),/Stale device/)
  await assert.rejects(savePhoto(db,{id:from,epoch:2},shelf,Buffer.from('old')),/access denied/)
  await savePhoto(db,{id:to,epoch:2},shelf,Buffer.from('new'))
  await assert.rejects(run(),/Missing approval/)
  const restored=new PGlite({loadDataDir:backup.archive})
  try {
    assert.equal((await restored.query('select seller_user_id from orders')).rows[0].seller_user_id,from)
    assert.equal((await restored.query('select bytes from sandbox.media where path=$1',[shelf])).rows[0].bytes.length,Buffer.byteLength('sample bytes for '+shelf))
  } finally {await restored.close()}
})
