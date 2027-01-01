import {useEffect,useContext,useRef,useState,type CSSProperties} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {CoverContext} from '../../hooks/useCategoryCovers';
import {coverFor} from '../../utils/categoryCovers';
import {VariantFilters,VariantContext} from '../../variants/ShopByVariant';
import {StoreStock} from '../Storefront/StoreStock';
import {getCatalogueData,isProductInStockForCatalogue,type ProductWithCatalogueData} from '../../config/catalogueProductUtils';
import {productMatchesSearchQuery} from '../../utils/productSearchUtils';
import {getStorefrontPriceAndUnit} from '../Storefront/storefrontOrderHelpers';
import {useWebsiteOrderBridge} from './WebsiteOrderBridge';
import {useWebsiteStore} from './WebsiteStoreContext';
import {ShopCard,useSaved,type Design} from './ShopDesign';

// Keep return visits scoped to a store and browser history entry, without database writes.
const visits=new Map<string,{min:string;max:string;term:string;onlySaved:boolean;onlyStock:boolean;sort:string}>();
export default function ShopCollection({design:d,rows,title,category,categories,choose,sort,onSort,showSort,showPrice,showAvailability,loading,preview,onProduct,query,standalone}:{
 design:Design;rows:ProductWithCatalogueData[];title:string;category:string;categories:string[];
 choose:(category:string)=>void;sort:string;onSort:(s:string)=>void;showSort:boolean;showPrice:boolean;showAvailability:boolean;loading:boolean;
 preview:boolean;onProduct?:(p:ProductWithCatalogueData)=>void;query:string;standalone:boolean
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const {ids}=useSaved(preview);
 const {store}=useWebsiteStore();
 const bridge=useWebsiteOrderBridge();
 const stock=useContext(StoreStock);
 const variants=useContext(VariantContext);
 const location=useLocation(),navigate=useNavigate();
 const visitKey=standalone&&!preview?[store.id,location.pathname,location.key].join('|'):'';
 const prior=visits.get(visitKey);
 const [min,setMin]=useState(prior?.min||''),[max,setMax]=useState(prior?.max||''),[term,setTerm]=useState(prior?.term||'');
 const [onlySaved,saveFilter]=useState(prior?.onlySaved||false),[onlyStock,stockFilter]=useState(prior?.onlyStock||false);
 const initialSort=useRef(prior?.sort);
 useEffect(()=>{
   if(initialSort.current)onSort(initialSort.current);
 },[]);
 useEffect(()=>{
   if(!visitKey)return;
   visits.set(visitKey,{min,max,term,onlySaved,onlyStock,sort});
   if(visits.size>32)visits.delete(visits.keys().next().value);
 },[visitKey,min,max,term,onlySaved,onlyStock,sort]);
 const cover=coverFor(useContext(CoverContext),category);
 const showCover=d.layout==='Showcase'&&category!=='all'&&cover;
 const sidebar=d.layout==='Sidebar'||d.layout==='Gallery';
 const filtered=rows.filter(p=>{
   if(d.hearts!=='Hide'&&onlySaved&&!ids.has(p.id))return false;
   if(showAvailability&&onlyStock&&!(stock?.get(p.id)?.available()??isProductInStockForCatalogue(p,store.catalogueId,bridge?.catalogue??undefined)))return false;
   if(term.trim()&&!productMatchesSearchQuery(p,term.trim()))return false;
   if(showPrice&&(min||max)){
     const {price}=getStorefrontPriceAndUnit(getCatalogueData(p,store.catalogueId),bridge?.catalogue??null,p,bridge?.getVariantSelection(p.id));
     if(min&&price<Number(min)||max&&price>Number(max))return false;
   }
   return true;
 });
 function reset(){
   setMin('');setMax('');setTerm('');stockFilter(false);saveFilter(false);
   if(standalone&&!preview&&(query||category!=='all'||variants?.choices.size)){
     const params=new URLSearchParams(location.search);
     params.delete('category');params.delete('q');params.delete('variant');
     navigate({pathname:location.pathname,search:params.toString()});
   }else choose('all');
 }
 const filters=<>
   <label>Search<input type="search" placeholder="Find a product" value={term} onChange={e=>setTerm(e.target.value)}/></label>
   {categories.length>0&&<label>Category<select value={category} onChange={e=>choose(e.target.value)}>
     <option value="all">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>}
   {showPrice&&<fieldset><legend>Price range</legend><div>
     <input aria-label="Minimum price" type="number" min="0" placeholder="Min" value={min} onChange={e=>setMin(e.target.value)}/>
     <input aria-label="Maximum price" type="number" min="0" placeholder="Max" value={max} onChange={e=>setMax(e.target.value)}/>
   </div></fieldset>}
   {showAvailability&&<label><input type="checkbox" checked={onlyStock} onChange={e=>stockFilter(e.target.checked)}/> In stock only</label>}
   {standalone&&variants&&<VariantFilters/>}
   <button type="button" onClick={reset}>Reset filters</button>
 </>;
 const count=filtered.length+' product'+(filtered.length===1?'':'s');
 return <div className="sd-shop" data-layout={d.layout} style={{'--sd-cols':d.desktop||4,'--sd-mobile':d.mobile||2,'--sd-gap':d.gap==='Compact'?'10px':d.gap==='Airy'?'30px':'18px'} as CSSProperties}>
  <section className="sd-wrap">
   <div className="sd-title">{showCover&&<img alt="" src={cover}/>}<h2>{title}</h2></div>
   <div className="sd-bar">
    <span role="status">{loading?'Loading…':count}</span>
    <button type="button" className="sd-filter" onClick={()=>dialog.current?.showModal()}>Filters</button>
    {d.hearts!=='Hide'&&<button type="button" aria-pressed={onlySaved} onClick={()=>saveFilter(!onlySaved)}>♥ Saved</button>}
    {showSort&&<select aria-label="Sort products" value={sort} onChange={e=>onSort(e.target.value)}>
     <option value="default">Featured</option>
     {showPrice&&<><option value="price-low">Price ↑</option><option value="price-high">Price ↓</option></>}
     <option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option>
    </select>}
   </div>
   <dialog ref={dialog} aria-label="Product filters" className="sd-dialog">
     <div className="sd-fields"><button type="button" onClick={()=>dialog.current?.close()}>Close filters</button>{filters}<button type="button" onClick={()=>dialog.current?.close()}>Show {count}</button></div>
   </dialog>
   <div className="sd-content">
    {(sidebar||d.layout==='Toolbar')&&<aside className="sd-fields">{filters}</aside>}
    {loading?<p>Loading products…</p>:filtered.length?<div className="sd-grid">
     {filtered.map(p=><ShopCard key={p.id} product={p} design={d} showPrice={showPrice} builderPreview={preview} onBuilderProductClick={onProduct}/>)}
    </div>:<div className="sd-empty"><p>{onlySaved?'No saved products match this selection.':'No products match this selection.'}</p>
      <button type="button" onClick={reset}>Clear filters</button>
      {!!variants?.choices.size&&<button type="button" onClick={()=>variants.change(new Map())}>Clear variants</button>}</div>}
   </div>
  </section>
 </div>
}
