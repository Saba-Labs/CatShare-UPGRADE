import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('pair review cannot change ownership or expose private copies',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const [a,b,c,id]=Array.from({length:4},()=>randomUUID())
 await db.exec(`
 create role authenticated; create role anon; create schema auth;
 create table auth.users(id uuid,email text,email_confirmed_at timestamptz);
 create table auth.sessions(user_id uuid,id uuid,created_at timestamptz,not_after timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',current_setting('test.sid'))$$;
 create role service_role;
 alter table auth.users add column deleted_at timestamptz;
 create schema cs_trial_private;
 create table cs_trial_private.shops(sender uuid,recipient uuid,state text,owner_id uuid,enabled_until timestamptz);
 insert into cs_trial_private.shops values('${a}','${b}','completed','${b}',now()+interval '1 day');
 ${await readFile(new URL('sample.sql',import.meta.url),'utf8')}
 alter table stores add column is_live boolean;
 alter table seller_integrations add column provider text,add column status text;
 -- Subscription fields are part of sample.sql.
 insert into user_subscriptions(user_id,product_id,status,purchase_token) values('${a}','pro','active','secret');
 insert into seller_integrations values(gen_random_uuid(),'${a}','{"key":"secret"}','razorpay','connected');
 insert into products(user_id) values('${a}');
 ${[a,b,c].map(x=>`insert into auth.users values('${x}','${x}@example.org',now(),null);
 insert into auth.sessions values('${x}','${x}',now(),null);`).join('')}
 ${(await import('./review.mjs')).reviewSQL}
 `)
 await db.exec(await readFile(new URL('readiness.sql',import.meta.url),'utf8'))
 await db.exec(await readFile(new URL('checkpoint.sql',import.meta.url),'utf8'))
 const ready=()=>one('cs_review_readiness()')
 const exec=q=>db.exec(q)
 const one=async q=>(await db.query('select '+q+' as result')).rows[0].result
 const login=x=>exec(`reset role; set test.actor='${x}';set test.sid='${x}';set role authenticated`)
 const read=()=>one('cs_business_review()')
 const act=(n,op)=>one(`cs_review_action('${pair}',${n},'${op}')`)
 await assert.rejects(one(`cs_review_private.enroll('${a}','${c}')`))
 await one(`cs_review_private.enroll('${a}','${b}')`)
 await assert.rejects(one(`cs_review_private.enroll('${a}','${b}')`))
 assert.equal(await one("(select count(*) from cs_review_private.copies where payload::text like '%secret%')"),0)
 await exec('set role anon')
 await assert.rejects(read())
 await login(c)
 assert.equal(await read(),null)
 await login(a)
 const {id:pair,counts}=await read()
 assert.equal(counts['public.products'],1)
 await assert.rejects(one('(select count(*) from cs_review_private.copies)'))
 assert.equal(await ready(),null)
 await act(1,'request')
 await assert.rejects(act(2,'review'))
 await login(b)
 assert.equal((await read()).counts['public.products'],0)
 await assert.rejects(act(1,'review'))
 await act(2,'review')
 assert.equal((await read()).canTransfer,false)
 assert.equal((await ready()).urls,null)
 await login(a)
 assert.equal((await ready()).matches,true)
 assert.deepEqual((await ready()).urls,[])
 await exec("reset role;update products set data='{}';set role authenticated")
 assert.equal((await ready()).matches,false)
 await assert.rejects(one(`cs_review_private.checkpoint('${pair}')`))
 await exec(`reset role;select cs_review_private.checkpoint('${pair}');set role authenticated`)
 assert.equal((await ready()).matches,true)
 assert.equal((await ready()).changed,true)
 await login(b)
 await act(3,'withdraw')
 assert.equal(await ready(),null)
 await exec(`set test.sid='${a}'`)
 assert.equal(await read(),null)
 await exec('reset role')
 assert.equal(await one('(select user_id from products)'),a)
})
