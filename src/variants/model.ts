import type { ProductVariantGroup as Group } from '../utils/productVariants';

export type Mode = 'shared'|'local'|'mixed';
export type Option = {id:string; label:string; color?:string; image?:string; archived?:boolean};
export type Definition = {id:string; name:string; style?:import('./showcase').Style; mode:Mode; options:Option[]; archived?:boolean};
export type Template = {id:string; name:string; ids:string[]};
export type Library = {groups:Definition[]; templates:Template[]};
export const empty:Library={groups:[],templates:[]};
export const modes:Record<Mode,string>={shared:'Shared',local:'Product-specific',mixed:'Shared + custom'};
export const key=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
export const uid=()=>crypto.randomUUID();
export function splitValues(input:string){
  return input.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);
}
export function checkValues(values:string[]){
  if(values.some(v=>v.length>64||/[|=]/.test(v))) throw Error('Use up to 64 characters per value and avoid | and =.');
  if(new Set(values.map(key)).size!==values.length) throw Error('Remove duplicate values.');
}
export function checkSize(groups:Group[]){
  if(groups.length>6) throw Error('Choose up to six groups per product.');
  if(groups.some(g=>g.options.length>24)) throw Error('Choose up to 24 options per group.');
  if(groups.reduce((n,g)=>n*g.options.length,1)>2048) throw Error('Choose fewer options to stay within 2,048 combinations.');
}
export function applyGroups(existing:Group[], defs:Definition[], choices:Record<string,string[]>, custom:Record<string,string>){
  const result=[...existing];
  for(const def of defs){
    const index=result.findIndex(g=>g.libraryId===def.id || key(g.name)===key(def.name));
    const old=result[index];
    if(old?.libraryId && old.libraryId!==def.id) throw Error('A different group already uses '+def.name);
    const options=def.options.filter(o=>!o.archived && choices[def.id]?.includes(o.id));
    const selected=options.map(o=>o.label);
    if(def.mode!=='shared') selected.push(...splitValues(custom[def.id]||''));
    if(!selected.length) throw Error('Select or enter values for '+def.name);
    checkValues(selected);
    // Linking must preserve the exact spelling and group ID used by historical SKUs.
    const values=old?.options.filter(Boolean) || [];
    const additions=selected.filter(v=>!values.some(x=>key(x)===key(v)));
    const labels=[...values,...additions];
    const links=options.map(o=>({id:o.id,value:labels.find(x=>key(x)===key(o.label))!}));
    const group:Group={id:old?.id || uid(),name:old?.name||def.name,options:labels,libraryId:def.id,libraryMode:def.mode,
      libraryValues:[...(old?.libraryValues||[]).filter(prev=>!links.some(l=>prev.id===l.id)),...links]};
    if(old) result[index]=group;
    else result.push(group);
  }
  checkSize(result);
  return result;
}
export function setDisabled(previous:string[],ids:string[],enabled:boolean) {
  const set=new Set(previous);
  for(const id of ids) enabled?set.delete(id):set.add(id);
  return [...set];
}
