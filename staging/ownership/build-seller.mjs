// Generate the staged catalogue RPCs from the same revision-checked implementation
// the seller uses. Fail if the authority source or function signatures change.
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
export async function sellerSQL(){
 const read=p=>readFile(new URL(p,import.meta.url),'utf8')
 const stock=await read('./warehouse.sql')
 const sql=(await read('./seller.sql')).replace('-- STOCK_FUNCTIONS',()=>stock)
 const source=await read('../../supabase/migrations/20261230061000_catalogue_sync_v1.sql')
 if(source.match(/auth\.uid\(\)/g)?.length!==2 || source.match(/security invoker/g)?.length!==2 ||
    !source.includes('create function public.cs_commit_v1(')||!source.includes('create function public.cs_snapshot_v1('))
   throw Error('Review catalogue authority before staging')
 const functions=source.replaceAll('cs_commit_v1','cs_commit_business').replaceAll('cs_snapshot_v1','cs_snapshot_business')
    .replaceAll('auth.uid()','business_private.selected_namespace()')
    .replaceAll('security invoker','security definer').replace('plpgsql stable','plpgsql volatile')
 return sql.replace('-- CATALOGUE_FUNCTIONS',()=>functions)
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) process.stdout.write(await sellerSQL())
