import {createContext,useContext,useState} from 'react';
import {StoreStock} from '../components/Storefront/StoreStock';
import {useWebsiteStoreOptional} from '../components/WebsiteBuilder/WebsiteStoreContext';
import {getProductVariantGroups} from '../utils/productVariants';
import {selection,type Choices,type Facet} from './showcase';
import type {ProductWithCatalogueData} from '../config/catalogueProductUtils';

export const VariantContext=createContext<{
  products:ProductWithCatalogueData[];choices:Choices;facets:Facet[];
  change:(choices:Choices,fromHome?:boolean)=>void;
} | null>(null);

export function VariantFilters(){
  const ctx=useContext(VariantContext);
  if(!ctx)return null;
  const {choices,facets,change}=ctx;
  const groups=new Map<string,Facet>();
  for(const f of facets){
    if(!f.groupId||!f.options.length)continue;
    const prev=groups.get(f.groupId);
    groups.set(f.groupId,prev?{...prev,options:[...prev.options,...f.options.filter(o=>!prev.options.some(x=>x.id===o.id))]}:f);
  }
  if(!groups.size&&!choices.size)return null;
  return <div style={{display:'flex',flexWrap:'wrap',gap:10,margin:'16px auto',alignItems:'center'}}>
    {[...groups.values()].map(f=><label key={f.groupId}>{f.title} <select style={{padding:8,border:'1px solid #ded9de',borderRadius:8,background:'white',color:'#343241'}} value={choices.get(f.groupId)||''} onChange={e=>{
      const next=new Map(choices);
      if(e.target.value)next.set(f.groupId,e.target.value);else next.delete(f.groupId);
      change(next);
    }}><option value="">All</option>{f.options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}
    {!!choices.size&&<button type="button" onClick={()=>change(new Map())}>Clear variants</button>}
  </div>
}

export function ShopTiles({facet:f,preview=false,blush=false,before}:{facet:Facet;preview?:boolean;blush?:boolean;before?:()=>void}){
  const ctx=useContext(VariantContext);
  const site=useWebsiteStoreOptional();
  const stock=useContext(StoreStock);
  const [picked,pick]=useState('');
  if(!f.groupId||!f.options.length)return preview?<p>Choose a variant group and options.</p>:null;
  const products=ctx?.products||site?.products||[];
  const byOption=new Map<string,ProductWithCatalogueData[]>();
  for(const p of products){
    const groups=getProductVariantGroups(p);
    const group=groups.find(g=>g.libraryId===f.groupId);
    for(const link of group?.libraryValues||[]){
      const fixed=selection(groups,new Map([[f.groupId,link.id]]));
      if(!fixed||stock&&!stock.get(p.id)?.available(fixed))continue;
      if(!byOption.has(link.id))byOption.set(link.id,[]);
      byOption.get(link.id)!.push(p);
    }
  }
  const options=f.options.filter(o=>!f.hide||byOption.has(o.id));
  if(!options.length)return preview?<p>{f.title} · No available linked variants</p>:null;
  return <section className={'cs-variant '+f.style+(blush?' cs-blush':'')}>
    <style>{`.cs-variant{text-align:center;padding:24px 12px}.cs-variant h2{margin:0 0 22px}.cs-variant>div{display:flex;justify-content:center;flex-wrap:wrap;gap:18px}.cs-variant.Carousel>div{flex-wrap:nowrap;overflow-x:auto;scroll-snap-type:x mandatory;justify-content:safe center;padding:10px}.cs-variant>div>button{scroll-snap-align:center;display:grid;justify-items:center;align-content:start;gap:9px;white-space:normal;font:inherit;font-size:14px;color:inherit;background:none;border:0;cursor:pointer;min-width:0;padding:0;flex:0 0 112px;width:112px;overflow-wrap:anywhere}.cs-variant button:disabled{opacity:.48;cursor:default}.cs-variant button>span{background:#f2f2f2;display:grid;place-items:center;width:100%;aspect-ratio:1;overflow:hidden;border-radius:14px;font:inherit}.cs-variant.cs-blush button>span{background:#fce6eb;color:#872644}.cs-variant.cs-blush button:nth-child(3n+2)>span{background:#e3f2ed;color:#204940}.cs-variant.cs-blush button:nth-child(3n)>span{background:#fff0d9;color:#754318}.cs-variant button img{width:100%;height:100%;object-fit:cover}.cs-variant.Arch button>span{border-radius:60px 60px 12px 12px;aspect-ratio:4/5}.cs-variant:is(.Circle,.Swatches) button>span{border-radius:50%}.cs-variant.Swatches button>span{width:46px;box-shadow:0 0 0 3px white,0 0 0 4px #ddd}.cs-variant.Minimal button>span{aspect-ratio:auto;padding:12px 4px}.cs-variant.Swatches>div>button{width:80px;flex-basis:80px}@media(prefers-reduced-motion:no-preference){.cs-variant button>span{transition:transform .25s ease}.cs-variant button:enabled:is(:hover,:focus-visible)>span{transform:translateY(-5px) rotate(-2deg)}}`}</style>
    <h2>{f.title}</h2><div>{options.map(o=>{
      const swatch=f.style==='Swatches';
      const image=!swatch&&f.style!=='Minimal'&&o.image;
      return <button key={o.id} type="button" disabled={!byOption.has(o.id)} onClick={()=>{
        if(preview||!ctx){pick(o.id);return}
        before?.();ctx.change(new Map([[f.groupId,o.id]]),true);
      }}><span style={swatch?{backgroundColor:o.color||'#efb5bc'}:undefined}>{image?<img loading="lazy" alt="" src={image}/>:swatch?null:o.label}</span>{(swatch||image)&&o.label}</button>
    })}</div>
    {picked&&<p role="status">{byOption.get(picked)?.map(p=>p.name).join(' · ')||'No matches'}</p>}
  </section>
}
