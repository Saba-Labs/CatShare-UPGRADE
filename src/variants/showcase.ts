import type {ProductVariantGroup} from '../utils/productVariants';
export const styles=['Arch','Swatches','Circle','Minimal','Carousel'] as const;
export type Style=typeof styles[number];
export type Tile={id:string;label:string;color?:string;image?:string};
export type Facet={title:string;groupId:string;style:Style;hide:boolean;options:Tile[]};
export const emptyFacet=():Facet=>({title:'Shop by Variant',groupId:'',style:'Arch',hide:true,options:[]});
export function sections(raw?:string):Facet[]{
  if(!raw)return [];
  try{
    const data=JSON.parse(raw);
    if(Array.isArray(data)&&data.every(f=>typeof f?.groupId==='string'&&typeof f.title==='string'&&
      styles.includes(f.style)&&typeof f.hide==='boolean'&&Array.isArray(f.options)&&
      f.options.every(o=>typeof o?.id==='string'&&typeof o.label==='string'&&
        (!o.image||typeof o.image==='string'&&/^https:\/\//i.test(o.image))&&
        (!o.color||/^#[0-9a-f]{6}$/i.test(o.color)))))return data;
  }catch{ /* malformed imported draft */ }
  return [];
}
export type Choices=Map<string,string>;
export function readChoices(search:string){
  const result:Choices=new Map();
  for(const token of new URLSearchParams(search).getAll('variant')){
    const [group,id,extra]=token.split(':');
    if(group&&id&&!extra)result.set(group,id);
  }
  return result;
}
export function query(choices:Choices,search=''){
  const params=new URLSearchParams(search);
  params.delete('variant');
  choices.forEach((id,key)=>params.append('variant',key+':'+id));
  return params.toString()?'?'+params.toString():'';
}
export function selection(groups:ProductVariantGroup[],choices:Choices){
  const fixed:Record<string,string>={};
  for(const [group,id] of choices){
    const g=groups.find(x=>x.libraryId===group&&x.libraryMode!=='local');
    const value=g?.libraryValues?.find(l=>l.id===id)?.value;
    if(!g||!value||!g.options.includes(value))return null;
    fixed[g.id]=value;
  }
  return fixed;
}
export function firstMatch(groups:ProductVariantGroup[],fixed:Record<string,string>,available:(s:Record<string,string>)=>boolean){
  const result={...fixed};
  for(const g of groups){
    if(result[g.id])continue;
    const option=g.options.find(v=>available({...result,[g.id]:v}));
    if(!option)return fixed;
    result[g.id]=option;
  }
  return result;
}

// Out-of-stock settings may include enabled SKUs with no stock, never retired SKUs.
export function firstEnabled(groups:ProductVariantGroup[],fixed:Record<string,string>,enabled:(s:Record<string,string>)=>boolean){
  const current={...fixed};
  function visit(i:number):boolean{
    if(i===groups.length)return enabled(current);
    const g=groups[i];
    if(fixed[g.id])return visit(i+1);
    return g.options.some(value=>{current[g.id]=value;return visit(i+1)});
  }
  return visit(0)?current:null;
}
