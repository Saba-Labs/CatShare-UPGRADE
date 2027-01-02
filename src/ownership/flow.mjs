// Pure business rules. The server must supply the locked snapshot, actor,
// sign-in time and clock. Never accept these fields from an API request.
const day = 86400000
export function transition(snapshot, action, actor, now) {
  const { owner, recipient, request, workspace } = snapshot
  const sender = actor.id === owner.id
  if (!sender && actor.id !== recipient.id) throw Error('Access denied.')
  if (request && (request.from !== owner.id || request.to !== recipient.id ||
      request.workspace !== workspace.id || request.version !== workspace.version))
    throw Error('Ownership changed. Start again.')
  const next = structuredClone(snapshot)
  const expired = request && now >= request.expires
  if (expired) action = 'expire'
  if (action === 'cancel' || action === 'decline' || action === 'expire') {
    if (!request || (action === 'expire' ? !expired : sender !== (action === 'cancel')))
      throw Error('This action is unavailable.')
    next.request = null
  } else {
    if (!owner.verified || !recipient.verified || owner.id === recipient.id ||
        workspace.owner !== owner.id) throw Error('Two different verified accounts are required.')
    if (recipient.occupied !== false) throw Error('The receiving account must be empty. No data will be merged.')
    if (workspace.pendingSync !== false) throw Error('Finish syncing every device first.')
    if (workspace.billing !== false || workspace.integrations !== false)
      throw Error('Resolve billing and connected services before transferring.')
    if (!Number.isFinite(actor.signedInAt) || actor.signedInAt > now ||
        now - actor.signedInAt > 300000) throw Error('Sign in again to continue.')
    if (action === 'invite' && sender && !request && actor.nonce) {
      next.request = { id: actor.nonce, from: owner.id, to: recipient.id,
        workspace: workspace.id, version: workspace.version, expires: now + day, created: now }
    } else if (action === 'accept' && !sender && request && !request.accepted &&
               actor.signedInAt >= request.created) {
      next.request.accepted = now
    } else if (action === 'confirm' && sender && request?.accepted &&
               actor.signedInAt > request.accepted) {
      next.workspace.owner = recipient.id
      next.workspace.version++
      next.recipient.occupied = true
      next.request = null
    } else throw Error('Approval missing or out of date.')
  }
  next.history.push({ action, at: now, by: actor.id, requestId: request?.id ?? actor.nonce })
  return next
}
