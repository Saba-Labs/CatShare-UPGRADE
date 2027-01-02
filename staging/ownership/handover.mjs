// Offline only. No production connection, HTTP entry point or service keys.
// Keep existing object paths. Manage write access separately from the key prefix.
import { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'
import { scopes } from './inventory.mjs'
import { transition } from '../../src/ownership/flow.mjs'

const blocked = new Set(['public.user_subscriptions','public.seller_integrations',
  'public.user_push_tokens','public.r2_cleanup_queue','catshare_blush.assignments'])
const digest = data => createHash('sha256').update(data).digest('hex')
const areas = Object.entries(scopes)
const hash = rows => digest(JSON.stringify(rows))

async function inspect(tx, from, to, predict=false) {
  const rows=[]
  for (const [table,column] of areas) {
    const direct = column !== 'store_id'
    const expression = predict && direct
      ? `case when t.${column}::text=$1 then jsonb_set(to_jsonb(t),'{${column}}',to_jsonb($2::text)) else to_jsonb(t) end`
      : 'to_jsonb(t)'
    const result=await tx.query(`select (${expression})::text as line from ${table} t order by line`,
      predict && direct ? [from,to] : [])
    rows.push([table,result.rows.map(r=>r.line)])
  }
  const media=await tx.query(`select path,encode(bytes,'hex') as content,
    case when owner=$1 then $2 else owner end as owner from sandbox.media order by path`,
    [from,predict ? to : from])
  return hash([rows,media.rows])
}

async function validate(tx,from,to) {
  for(const [table,col] of areas) {
    if(col==='store_id') continue
    const {rows:[counts]}=await tx.query(`select count(*) filter(where ${col}::text=$1) as source,
      count(*) filter(where ${col}::text=$2) as target from ${table}`,[from,to])
    if(Number(counts.target)) throw Error('Recipient conflict in '+table)
    if(Number(counts.source) && blocked.has(table)) throw Error('Separate clearance required for '+table)
  }
  const {rows:files}=await tx.query("select path,owner,encode(bytes,'hex') as bytes,checksum from sandbox.media")
  const paths=new Set()
  for(const file of files) {
    if(file.owner===to) throw Error('Recipient has media')
    if(file.owner!==from) continue
    if(!file.bytes || digest(Buffer.from(file.bytes,'hex'))!==file.checksum) throw Error('Damaged media')
    paths.add(file.path)
  }
  // Sample file service uses a reserved host. No outbound requests.
  function check(value) {
    if(typeof value==='string' && /^(https?:|blob:|file:|data:)/i.test(value) && !paths.has(value))
      throw Error('Unverified media or external link')
    if(value && typeof value==='object') Object.values(value).forEach(check)
  }
  for(const [table,col] of areas) {
    const condition=col==='store_id' ? 'store_id::text in (select id from public.stores where seller_user_id=$1)' : col+'::text=$1'
    const {rows}=await tx.query(`select to_jsonb(t) as doc from ${table} t where ${condition}`,[from])
    for(const {doc} of rows) {
      if(['public.products','public.deleted_products'].includes(table) && !paths.has(doc.data?.imageUrl))
        throw Error('Missing primary photo')
      check(doc)
    }
  }
}

export async function restoredBackup(db,from,to) {
  if(!(db instanceof PGlite)) throw Error('Offline database required')
  const archive=await db.dumpDataDir('gzip')
  const clone=new PGlite({loadDataDir:archive})
  try {
    const baseline=await inspect(clone,from,to)
    if(baseline!==await inspect(db,from,to)) throw Error('Restore differs from original')
    return {archive,baseline}
  } finally {await clone.close()}
}

export async function handover(db, proof, backup) {
  if(!(db instanceof PGlite)) throw Error('Offline database required')
  const {from,to,requestId,actor,now}=proof
  const clone=new PGlite({loadDataDir:backup.archive})
  try {
    if(await inspect(clone,from,to)!==backup.baseline) throw Error('Invalid backup')
  } finally {await clone.close()}
  return db.transaction(async tx=>{
    await tx.exec('lock table sandbox.accounts,sandbox.requests,sandbox.media,'+
      areas.map(([table])=>table).join(',')+' in share row exclusive mode')
    const {rows:accounts}=await tx.query('select * from sandbox.accounts where id in ($1,$2) order by id for update',[from,to])
    const owner=accounts.find(a=>a.id===from), recipient=accounts.find(a=>a.id===to)
    const {rows:[pending]}=await tx.query('select * from sandbox.requests where id=$1 for update',[requestId])
    if(!owner || !recipient || !pending || pending.info.id!==requestId ||
        pending.info.to!==to || pending.info.from!==from || pending.baseline!==backup.baseline ||
        owner.pending || recipient.pending || pending.target_epoch!==recipient.epoch)
      throw Error('Missing approval or changed device state')
    const workspace={owner:from,id:from,version:owner.epoch,pendingSync:false,billing:false,integrations:false}
    const result=transition({workspace,owner,recipient,request:pending.info,history:[]},'confirm',actor,now)
    if(result.workspace.owner!==to) throw Error('Approval expired')
    await validate(tx,from,to)
    if(await inspect(tx,from,to)!==backup.baseline) throw Error('Records changed since backup')
    const expected=await inspect(tx,from,to,true)
    for(const [table,col] of areas) {
      if(col==='store_id' || blocked.has(table)) continue
      await tx.query(`update ${table} set ${col}=$1 where ${col}::text=$2`,[to,from])
    }
    await tx.query('update sandbox.media set owner=$1 where owner=$2',[to,from])
    await tx.query('update sandbox.accounts set epoch=epoch+1,occupied=(id=$1) where id in ($1,$2)',[to,from])
    await tx.query('delete from sandbox.requests where id=$1',[requestId])
    await tx.query('insert into sandbox.audit values ($1,$2,$3,$4)',[requestId,from,to,expected])
    await tx.exec('set constraints all immediate')
    if(await inspect(tx,from,to)!==expected) throw Error('Unexpected change during transfer')
    return expected
  })
}

// The offline writer checks both current identity and sync generation inside its transaction.
export async function savePhoto(db,actor,path,bytes) {
  if(!(db instanceof PGlite)) throw Error('Offline database required')
  return db.transaction(async tx=>{
    const {rows:[account]}=await tx.query('select epoch from sandbox.accounts where id=$1 for update',[actor.id])
    if(!account || account.epoch!==actor.epoch) throw Error('Stale device')
    const result=await tx.query('update sandbox.media set bytes=$1,checksum=$2 where path=$3 and owner=$4',
      [bytes,digest(bytes),path,actor.id])
    if(result.affectedRows!==1) throw Error('Photo access denied')
  })
}
