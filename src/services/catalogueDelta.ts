// Only server-confirmed rows enter this cache. Local edits are kept separate.
type Row = Record<string,any>;
type Entry = { rev:string; row:Row };
type Commit = (uid:string, changes:Row[]) => Promise<Record<string,any>>;
type Meta = 'categories'|'catalogues'|'fields';
const conflict = 'This product changed on another device. Your cloud save stopped. Keep your edits and compare with the latest catalogue before retrying.';
function content(p:Row) {
  const copy = {...p};
  for(const key of ['image','imageBase64','imageData','imageFilename','renderedImages','_csVersion']) delete copy[key];
  return copy;
}
function signature(p:Row) {
  const copy = content(p);
  delete copy.updatedAt;
  return JSON.stringify(copy,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}

export class CatalogueDelta {
  private versions = new Map<string,string>();
  private baseline = new Map<string,string>();
  private metadata = new Map<Meta,string[]>();
  private epoch = 0;
  private busy = false;
  readonly uid:string;
  constructor(uid:string) { this.uid=uid; }

  async load(read:(known:Record<string,string>)=>Promise<Row>, signal?:AbortSignal) {
    if (this.busy) throw Error('A save is in progress.');
    const epoch=++this.epoch;
    const cacheKey='cs:delta:1:'+this.uid;
    let cache=new Map<string,Entry>();
    try {
      const stored=JSON.parse(sessionStorage.getItem(cacheKey)||'[]');
      for(const [key,e] of stored) {
        if(e?.row?.user_id===this.uid && e.row.product_id===key.slice(2) && typeof e.rev==='string') cache.set(key,e);
      }
    } catch {cache.clear();}
    const snapshot=await read(Object.fromEntries([...cache].map(([k,v])=>[k,v.rev])));
    if(epoch!==this.epoch || signal?.aborted) throw Error('Snapshot superseded');
    if(snapshot.owner!==this.uid || !['rows','fields','catalogues','categories'].every(k=>Array.isArray(snapshot[k])) ||
       !('settings' in snapshot)) throw Error('Invalid catalogue response');
    const next=new Map<string,Entry>();
    const products:Row[]=[],deleted:Row[]=[];
    for (const {id,rev,row} of snapshot.rows) {
      const prev=cache.get(id);
      const value=row ?? (prev?.rev===rev ? prev?.row : undefined);
      if(!value || value.user_id!==this.uid || !/^[pd]:./.test(id) || id.slice(2)!==value.product_id ||
        !rev || next.has(id)) throw Error('Incomplete catalogue. Refresh to retry.');
      next.set(id,{rev,row:value});
      (id.startsWith('p:')?products:deleted).push(value);
    }
    try { sessionStorage.setItem(cacheKey,JSON.stringify([...next])); }
    catch { /* Quota or privacy restrictions: server will resend missing rows. */ }
    this.versions=new Map([...next].map(([k,v])=>[k,v.rev]));
    this.baseline.clear();
    for(const name of ['fields','catalogues','categories'] as const) this.metadata.set(name,snapshot[name].map((v:Row)=>v.rev));
    return [products,deleted,snapshot.categories,snapshot.catalogues,snapshot.fields,snapshot.settings];
  }

  mark(active:Row[],deleted:Row[]) {
    for(const [list,prefix] of [[active,'p:'],[deleted,'d:']] as const) {
      list.forEach((row,index)=>{
        const key=prefix+row.id;
        row._csVersion=this.versions.get(key);
        this.baseline.set(key,signature(row)+'/'+(prefix==='p:' ? index : 0));
      });
    }
  }

  private async write(changes:Row[],send:Commit) {
    if(this.busy) throw Error('Another save is in progress. Please retry.');
    this.busy=true;
    this.epoch++;
    try {
      const result=await send(this.uid,changes);
      if(!result || changes.some(c=>!result[c.id])) throw Error('Save unconfirmed. Check the cloud before retrying.');
      return result;
    } finally { this.busy=false; }
  }

  async definitions(id:Meta,data:unknown,send:Commit) {
    const expected=this.metadata.get(id);
    if(!expected) throw Error('Refresh your catalogue before changing settings.');
    const result=await this.write([{id,expected,data}],send);
    this.metadata.set(id,result[id]);
  }

  async save(active:Row[],deleted:Row[],all:Row[],send:Commit) {
    const changes:Row[]=[];
    const positions=new Map(all.map((p,i)=>[String(p.id),i]));
    const seen=new Set<string>();
    const pending=new Map<string,{product:Row; sig:string}>();
    for(const [list,prefix] of [[active,'p:'],[deleted,'d:']] as const) {
      list.forEach((product,index)=>{
        const id=String(product.id);
        if(product.id==null || !id || seen.has(id)) throw Error('Duplicate or missing product ID. Refresh before saving.');
        seen.add(id);
        const key=prefix+id;
        const position=prefix==='p:' ? positions.get(id) ?? index : 0;
        const sig=signature(product)+'/'+position;
        if(this.baseline.get(key)===sig) return;
        const a=this.versions.get('p:'+id),d=this.versions.get('d:'+id);
        if ((a && d) || product._csVersion !== (a || d)) throw Error(conflict);
        const data=content(product);
        if (prefix==='d:' && typeof data.deletedAt==='number') data.deletedAt=new Date(data.deletedAt).toISOString();
        changes.push({id:key,active:a,shelf:d,position,data});
        pending.set(key,{product,sig});
      });
    }
    if(!changes.length) return;
    const result=await this.write(changes,send);
    for(const [key,{product,sig}] of pending) {
      const other=(key.startsWith('p:')?'d:':'p:')+key.slice(2);
      this.versions.delete(other);
      this.baseline.delete(other);
      this.versions.set(key,result[key]);
      this.baseline.set(key,sig);
      product._csVersion=result[key];
    }
  }
}
