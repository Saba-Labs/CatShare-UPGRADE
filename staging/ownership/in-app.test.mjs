import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('signed-in trial isolates two logins from all live seller records',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const [a,b,c,id]=Array.from({length:4},()=>randomUUID())
 await db.exec(`
 create role authenticated; create role anon; create schema auth;
 create table auth.users(id uuid,email text,email_confirmed_at timestamptz);
 create table auth.sessions(user_id uuid,id uuid,created_at timestamptz,not_after timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',current_setting('test.sid'))$$;
 create table public.stores(owner_uid uuid);
 insert into public.stores values('${a}');
 insert into auth.users values('${a}','a@example.test',now()),('${b}','b@example.test',now()),('${c}','c@example.test',now());`)
 await db.exec(await readFile(new URL('in-app.sql',import.meta.url),'utf8'))
 await db.exec(`insert into cs_trial_private.shops(id,sender,recipient,owner_id) values('${id}','${a}','${b}','${a}'); set role anon`)
 const call=async(op='list',version=null,email=null)=>(await db.query('select cs_trial_transfer($1,$2,$3,$4) data',[op,id,version,email])).rows[0].data
 const login=async uid=>{
   // PGlite clocks can share a millisecond. A fresh session must follow the prior action.
   await new Promise(resolve=>setTimeout(resolve,5))
   const sid=randomUUID()
   await db.exec(`reset role;insert into auth.sessions values('${uid}','${sid}',clock_timestamp(),null);
    set test.actor='${uid}';set test.sid='${sid}';set role authenticated`)
 }
 await assert.rejects(call(),/permission/)
 await login(c)
 assert.deepEqual(await call(),[])
 await assert.rejects(call('invite',1,'b@example.test'))
 await login(a)
 await assert.rejects(db.query('select * from cs_trial_private.shops'))
 const original=(await call())[0].sample
 await assert.rejects(call('invite',1,'c@example.test'),/approved/)
 await call('invite',1,'B@example.test')
 await assert.rejects(call('accept',2))
 await login(b)
 assert.equal((await call())[0].sample,null)
 await call('decline',2)
 await login(a)
 await call('invite',3,'b@example.test')
 await login(b)
 await assert.rejects(call('accept',2))
 await call('accept',4)
 await assert.rejects(call('confirm',5))
 await login(a)
 assert.equal((await call('confirm',5))[0].sample,null)
 await assert.rejects(call('confirm',5))
 await login(b)
 assert.deepEqual((await call())[0].sample,original)
 await db.exec('reset role')
 assert.deepEqual((await db.query('select * from public.stores')).rows,[{owner_uid:a}])
})
