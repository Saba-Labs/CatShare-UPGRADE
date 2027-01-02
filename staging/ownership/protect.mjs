// Rehearsal only. Compare PostgreSQL text representations without converting
// numeric fields to JS floats. Include duplicate rows, linked files and zero counts.
import { scopes } from './inventory.mjs'
import { createHash } from 'node:crypto'

export async function snapshot(tx) {
  await tx.exec('lock table rehearsal.items, rehearsal.records, rehearsal.objects in share row exclusive mode')
  const {rows:entries}=await tx.query('select area,payload::text as content from rehearsal.records order by area,content')
  const {rows:files}=await tx.query("select path,encode(bytes,'hex') as content from rehearsal.objects order by path")
  const {rows:items}=await tx.query('select to_jsonb(i)::text as content from rehearsal.items i order by content')
  const paths = new Set(files.filter(f=>f.content).map(f=>f.path))
  const areas=new Set()
  function inspect(value){
    if (typeof value==='string' && value.startsWith('fixture://') && !paths.has(value))
      throw Error('Missing media object')
    if (value && typeof value==='object') Object.values(value).forEach(inspect)
  }
  for (const {area,content} of entries) {
    if (!Object.hasOwn(scopes,area)) throw Error('Unknown area')
    areas.add(area)
    inspect(JSON.parse(content))
  }
  if (areas.size!==Object.keys(scopes).length) throw Error('Incomplete coverage')
  return createHash('sha256').update(JSON.stringify({entries,files,items})).digest('hex')
}
