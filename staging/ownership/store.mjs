// Isolated PostgreSQL reference adapter. No API route, Supabase client or real account tables.
// actor must come from a trusted identity verifier, never from form fields.
import { transition } from '../../src/ownership/flow.mjs'
import { randomUUID } from 'node:crypto'

export async function apply(db, action, actor, expectedId, now = Date.now()) {
  return db.transaction(async tx => {
    // One isolated pair per rehearsal. Lock both accounts before checking eligibility.
    const { rows } = await tx.query('select * from rehearsal.accounts order by id for update')
    if (rows.length !== 2) throw Error('Invalid rehearsal')
    const [recipient, owner] = rows
    const { rows: [workspace] } = await tx.query('select * from rehearsal.workspace where id = 1 for update')
    if (workspace.owner !== owner.id || (workspace.request?.id ?? null) !== expectedId)
      throw Error('Stale request')
    const result = transition({workspace, owner, recipient, request:workspace.request, history:[]},
      action, {...actor,nonce:randomUUID()}, now)
    await tx.query('update rehearsal.workspace set owner=$1,version=$2,request=$3 where id=1',
      [result.workspace.owner,result.workspace.version,result.request])
    if (result.workspace.owner !== workspace.owner) {
      await tx.query('update rehearsal.accounts set occupied=(id=$1)',[recipient.id])
    }
    await tx.query('insert into rehearsal.events (details) values ($1)',[result.history[0]])
    return result.request?.id ?? null
  })
}
