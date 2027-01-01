import type {Library} from './model';

type Snapshot={library:Library;revision:string};
export async function firstSync(owner:string, cloud:Snapshot|null, saved:unknown, migrated:string|null,
  insert:(draft:Snapshot)=>Promise<Snapshot|null>, reread:()=>Promise<Snapshot|null>
):Promise<{cloud:Snapshot|null;backup?:Library;confirmed?:string}>{
  const draft=saved as Snapshot & {owner:string;local?:boolean};
  if(!draft?.local || draft.owner!==owner || !draft.revision || draft.revision===migrated ||
    !Array.isArray(draft.library?.groups) || !Array.isArray(draft.library?.templates) ||
    !(draft.library.groups.length || draft.library.templates.length)) return {cloud};
  // Only the first device can create the row. Never replace an existing library.
  if(!cloud) cloud=await insert({library:draft.library,revision:draft.revision}) ?? await reread();
  if(!cloud)throw Error('Library transfer unconfirmed');
  return cloud.revision===draft.revision ? {cloud,confirmed:draft.revision} : {cloud,backup:draft.library};
}
