import type { Edits } from './edits';

export const shelves = { arrivals: 'New in the Nursery', best: 'Most Loved by Parents', offers: 'Little Deals, Big Savings' };
export type Shelf = keyof typeof shelves;
export function pins(value?:string):string[] {
  try {
    const ids=JSON.parse(value || '[]');
    if(Array.isArray(ids) && ids.length<=12 && ids.every(id=>typeof id==='string' && id.length<=200)) return ids;
  } catch { /* Ignore invalid drafts */ }
  return [];
}
export function chooseShelves<T extends {id:string;badge?:string;createdAt?:unknown;created_at?:unknown}>(
  products:T[], edits:Edits, discounted:(p:T)=>boolean
) {
  const stamp=(p:T)=> {
    const v=p.createdAt ?? p.created_at;
    return typeof v==='number'?v:Date.parse(String(v))||0;
  };
  const selected=(key:Shelf,auto:()=>T[])=>{
    if(edits[key]==='off')return [];
    const ids=pins(edits[key]);
    if(ids.length)return ids.flatMap(id=>products.filter(p=>p.id===id));
    return auto();
  };
  return {
    arrivals:selected('arrivals',()=>{
      const tagged=products.filter(p=>/\bnew(?: arrivals?)?\b/i.test(p.badge||''));
      return tagged.length?tagged:[...products].filter(stamp).sort((a,b)=>stamp(b)-stamp(a)).slice(0,12);
    }),
    best:selected('best',()=>products.filter(p=>/best[ -]?sellers?/i.test(p.badge||''))),
    offers:edits.offers==='off'?[]:products.filter(discounted)
  };
}

// Keep the existing "off" value readable by older storefronts.
export function toggleShelf(edits:Edits,key:Shelf):Edits{
  const next={...edits};
  const backup='picks:'+key;
  if(edits[key]==='off'){
    if(pins(edits[backup]).length)next[key]=edits[backup];
    else delete next[key];
    delete next[backup];
  }else{
    if(key!=='offers'&&pins(edits[key]).length)next[backup]=edits[key];
    next[key]='off';
  }
  return next;
}
