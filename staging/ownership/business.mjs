// Trusted server adapter. tx is a transaction-scoped PostgreSQL query interface.
// Authentication must supply uid and verified sign-in time, never browser form fields.
import {randomUUID} from 'node:crypto'
import {transition} from '../../src/ownership/flow.mjs'

export async function mine(tx,uid){
  const {rows}=await tx.query('select id,generation from business_private.businesses where owner_uid=$1 order by id',[uid])
  return rows
}

// Every seller read/write and media authorization must acquire this lock in the
// same transaction. A queued request from a previous generation cannot write.
export async function resolve(tx,uid,scope,exclusive=false){
  const {rows:[row]}=await tx.query(`select id,namespace,owner_uid,generation
    from business_private.businesses where id=$1 and owner_uid=$2 and generation=$3
    for ${exclusive?'update':'share'}`,[scope.id,uid,scope.generation])
  if(!row) throw Error('Refresh business access')
  return row
}

export async function mediaKey(tx,uid,scope,product,file){
  const {namespace}=await resolve(tx,uid,scope)
  if(![product,file].every(v=>typeof v==='string' && /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)?$/.test(v)))
    throw Error('Invalid object name')
  return 'products/'+namespace+'/'+product+'/'+file
}

export async function decide(tx,scope,action,actor,target,expectedId){
  const {rows:[clock]}=await tx.query('select floor(extract(epoch from clock_timestamp())*1000)::bigint as ms')
  const now=Number(clock.ms)
  const {rows:[pending]}=await tx.query('select info from business_private.pending where business_id=$1 for update',[scope.id])
  const request=pending?.info??null
  if((request?.id??null)!==expectedId) throw Error('Stale invitation')
  const sender=request?.from??actor.id
  const recipient=request?.to??target
  const b=await resolve(tx,sender,scope,true)
  const {rows:users}=await tx.query('select id from auth.users where id in ($1,$2) and email_confirmed_at is not null for share',[sender,recipient])
  if(users.length!==2) throw Error('Two verified identities required')
  // A recipient may have other businesses. They remain completely separate.
  const {rows:[gate]}=await tx.query(`select * from business_private.clearance
    where business_id=$1 and generation=$2 and valid_until>clock_timestamp() for update`,[b.id,b.generation])
  if(['invite','accept','confirm'].includes(action) && (!gate || gate.recipient!==recipient))
    throw Error('Missing verified clearance')
  if (action==="invite" || action==="confirm") {
    await tx.query("lock table public.user_subscriptions, public.seller_integrations, public.user_push_tokens in share mode nowait")
    const {rows:[{holds}]}=await tx.query("select business_private.holds($1,$2,$3) as holds",[b.id,sender,recipient])
    if(holds.length) throw Error("Transfer blocked. Review billing, integrations, devices and media.")
  }
  const workspace={id:b.id,owner:sender,version:b.generation,pendingSync:false,billing:false,integrations:false}
  const result=transition({workspace,owner:{id:sender,verified:true},recipient:{id:recipient,verified:true,occupied:false},
    request,history:[]},action,{...actor,nonce:randomUUID()},now)
  if(result.workspace.owner!==sender){
    if(request.clearance!==gate.id) throw Error('Approval needs renewal')
    const {rows:[saved]}=await tx.query(`update business_private.businesses set owner_uid=$1,generation=generation+1
      where id=$2 and owner_uid=$3 and generation=$4 returning generation`,[recipient,b.id,sender,b.generation])
    if(saved?.generation!==b.generation+1) throw Error('Ownership update failed')
    await tx.query(`insert into business_private.businesses(owner_uid)
      select $1::uuid where not exists(select 1 from business_private.businesses where owner_uid=$1)`,[sender])
    await tx.query('insert into business_private.events(request_id,business_id,previous_owner,next_owner,generation) values ($1,$2,$3,$4,$5)',
      [request.id,b.id,sender,recipient,saved.generation])
  }
  if(!request){
    await tx.query('insert into business_private.pending values ($1,$2)',[b.id,{...result.request,clearance:gate.id}])
  } else if(result.request){
    await tx.query('update business_private.pending set info=$1 where business_id=$2',[result.request,b.id])
  } else {
    await tx.query('delete from business_private.pending where business_id=$1',[b.id])
    await tx.query('delete from business_private.clearance where business_id=$1',[b.id])
  }
  return {id:result.request?.id??null,status:result.history[0].action}
}

// Exercise tenant resolution on actual product rows. The authenticated caller
// supplies a version from a previous read. Never replay against another business.
export async function readProduct(tx,uid,scope,id){
  await resolve(tx,uid,scope)
  const {rows:[row]}=await tx.query(
    'select id,data,xmin::text revision from public.products where business_id=$1 and id=$2',[scope.id,id])
  if(!row) throw Error('Product unavailable')
  return row
}
export async function editProduct(tx,uid,scope,id,revision,patch){
  await resolve(tx,uid,scope)
  if(!patch || typeof patch!=='object' || Array.isArray(patch) ||
     Object.keys(patch).some(key=>!['description','subtitle'].includes(key) || typeof patch[key]!=='string'))
    throw Error('Invalid edit')
  const {rows:[row]}=await tx.query(`update public.products set data=data || $1::jsonb
    where business_id=$2 and id=$3 and xmin::text=$4 returning xmin::text revision`,
    [JSON.stringify(patch),scope.id,id,revision])
  if(!row) throw Error('Product changed or unavailable')
  return row
}
