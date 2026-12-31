export type Covers=Record<string,string|null>;
export const coverKey=(name:string)=>name.trim().toLowerCase();

export function coverMap(source:Covers,local=false):Covers{
  return Object.fromEntries(Object.entries(source).flatMap(([name,value])=>{
    if(value===null||typeof value==='string'&&(/^https:\/\//i.test(value)||local&&/^data:image\/(jpeg|png|webp);base64,/.test(value)))
      return [[coverKey(name),value]];
    return [];
  }));
}

export function coverFor(covers:Covers,name:string){
  const key=coverKey(name);
  return Object.prototype.hasOwnProperty.call(covers,key)?covers[key]||undefined:undefined;
}

// A cleared cover must suppress legacy device copies, including after a rename.
export function changeCover(current:Covers,oldName:string,name:string,url:string|null){
  const next={...current};
  if(oldName)next[coverKey(oldName)]=null;
  if(name)next[coverKey(name)]=url;
  return next;
}

export function publishedCovers(covers:Covers,ids:string[]){
  const publicUrls=coverMap(covers);
  return Object.fromEntries(ids.flatMap(id=>{
    const url=coverFor(publicUrls,id);
    return url?[[coverKey(id),url]]:[];
  })) as Record<string,string>;
}
