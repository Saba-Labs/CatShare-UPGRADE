type Choice = Record<string,string>;
type Group = {id:string; options:string[]};

// Preserve the seller's order (or the customer's chosen sort) inside each group.
export function stockOrder<T extends {id:string}>(rows:readonly T[], available:(id:string)=>boolean, show=true) {
  const first:T[]=[], last:T[]=[];
  for (const row of rows) {
    if (available(row.id)) first.push(row);
    else if (show) last.push(row);
  }
  return first.concat(last);
}

// Stop at the first buyable match. Never materialize the entire variant matrix.
export function variantStock(groups:Group[], check:(selection:Choice)=>boolean) {
  const cache = new Map<string,boolean>();
  function available(selection:Choice={}) {
    const key=JSON.stringify(groups.map(g=>selection[g.id] || null));
    const previous=cache.get(key);
    if (previous!==undefined) return previous;
    const draft:Choice={};
    function visit(i:number):boolean {
      if (i===groups.length) return check(draft);
      const {id,options}=groups[i];
      if (selection[id]) {
        draft[id]=selection[id];
        return options.includes(selection[id]) && visit(i+1);
      }
      return options.some(value=>{draft[id]=value; return visit(i+1);});
    }
    const result=visit(0);
    cache.set(key,result);
    return result;
  }
  // Changing an earlier choice may require clearing an incompatible later choice.
  function choose(current:Choice, group:string, value:string) {
    const next={...current,[group]:value};
    if (available(next)) return next;
    const prefix:Choice={};
    for (const {id} of groups) {
      if(next[id]) prefix[id]=next[id];
      if(id===group) break;
    }
    return available(prefix) ? prefix : null;
  }
  return {available,choose};
}
