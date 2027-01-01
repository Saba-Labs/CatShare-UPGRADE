import {cartAppearance} from './cartAppearance';
import {createContext,useContext,useSyncExternalStore,type CSSProperties} from 'react';
import {Link} from 'react-router-dom';
import {getCatalogueData,isProductInStockForCatalogue,type ProductWithCatalogueData} from '../../config/catalogueProductUtils';
import {getProductVariantGroups,getVariantCombinationData,getVariantPrimaryImageUrl} from '../../utils/productVariants';
import {getProductOrderQuantityRules,getEffectiveMinimumOrderQuantity} from '../../utils/quantityPricingUtils';
import {formatStorePrice,getWebsiteProductImageUrl} from '../../utils/websiteStorefront';
import {getStorefrontPriceAndUnit,unitLabel} from '../Storefront/storefrontOrderHelpers';
import {ProductImagePlaceholder} from '../Storefront/StorefrontIcons';
import {useItemStock} from '../Storefront/StoreStock';
import {useWebsiteOrderBridge} from './WebsiteOrderBridge';
import {useWebsiteStore} from './WebsiteStoreContext';
import './shop-design.css';

export const styles=['Classic','Editorial','Boutique','Minimal','Luxury','Playful','Marketplace','Wholesale'];
export const layouts=['Sidebar','Lookbook','Gallery','Toolbar','Showcase','Mosaic'];
export type Design=Record<string,string>;
export const ShopDesign=createContext<Design>({});
export function useShopDesign(override?:Design){
 const inherited=useContext(ShopDesign);
 const d=override||inherited;
 return styles.includes(d.shop)?d:null;
}
const saved=new Map<string,Set<string>>();
const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
export function useSaved(preview:boolean){
 const {slug,store}=useWebsiteStore();
 const key='catshare:saved:'+ (preview?'preview:':'')+(store.id||slug);
 function read(){
   if(!saved.has(key)){
     let list:string[]=[];
     try{if(!preview)list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
     saved.set(key,new Set(Array.isArray(list)?list:[]));
   }
   return saved.get(key)!;
 }
 const ids=useSyncExternalStore(subscribe,read,read);
 function toggle(id:string){
   const next=new Set(read());
   if(next.has(id))next.delete(id);else next.add(id);
   saved.set(key,next);
   try{if(!preview)localStorage.setItem(key,JSON.stringify([...next]))}catch{}
   listeners.forEach(fn=>fn());
 }
 return {ids,toggle};
}

export function CartContent({design:d,label}:{design:Design;label:string}){
 const icon=d.cartMode==='Icon only';
 const glyph=d.cartIcon==='Plus'?'M12 4v16M4 12h16':d.cartIcon==='Bag'
   ?'M5 7h14l2 14H3L5 7ZM9 10V6a3 3 0 0 1 6 0v4'
   :'M2 3h3l3 13h11l3-10H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0M20 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0';
 return <>
   {(icon||d.cartMode==='Icon + text')&&<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0,order:d.cartSide==='After'?1:0}}><path d={glyph}/></svg>}
   {!icon&&<span>{label}</span>}
 </>;
}

export function ShopCard({product:p,design:d,builderPreview=false,onBuilderProductClick,showPrice=true,showSubtitle=true}:{
 product:ProductWithCatalogueData;design:Design;builderPreview?:boolean;
 onBuilderProductClick?:(p:ProductWithCatalogueData)=>void;showPrice?:boolean;showSubtitle?:boolean
}){
 const {store,productPath}=useWebsiteStore();
 const bridge=useWebsiteOrderBridge();
 const cat=bridge?.catalogue??null;
 const data=getCatalogueData(p,store.catalogueId);
 const selection=bridge?.getVariantSelection(p.id);
 const detail=selection&&Object.keys(selection).length?getVariantCombinationData(p,selection,store.catalogueId):undefined;
 const image=getVariantPrimaryImageUrl(p,detail)||getWebsiteProductImageUrl(p);
 const {price,priceUnit,listPrice,showOffer}=getStorefrontPriceAndUnit(data,cat,p,selection);
 const discounted=showPrice&&price>0&&showOffer&&listPrice>price;
 const money=(v:number)=>formatStorePrice(v,store.sellerCurrencyCode);
 const stock=useItemStock(p.id);
 const available=stock?.available()??isProductInStockForCatalogue(p,store.catalogueId,cat??undefined);
 const options=getProductVariantGroups(p).length>0;
 const rules=getProductOrderQuantityRules(data,detail?.customFields);
 const qty=bridge?.getProductQty(p.id)||0;
 const {ids,toggle}=useSaved(builderPreview);
 const liked=ids.has(p.id);
 const link=(children:React.ReactNode,title?:string)=>builderPreview?
   <button type="button" className="sd-link" aria-label={title} title={title} onClick={e=>{e.stopPropagation();onBuilderProductClick?.(p)}}>{children}</button>:
   <Link className="sd-link" aria-label={title} title={title} to={productPath(p)} state={{storeProductId:p.id}}>{children}</Link>;
 const buy=cartAppearance(d);
 const {overlay,hidden:hide}=buy;
 const label=options?buy.variant:!bridge?'View details':buy.label;
 const title=buy.iconOnly?label+' · '+p.name:undefined;
 const content=<CartContent design={d} label={label}/>;
 const action=!available||hide?null:<div className="sd-action" data-original={!Object.keys(d).some(k=>k.startsWith("cart")&&d[k])} style={buy.vars as CSSProperties}
   data-align={buy.align} data-width={qty&&!options?'step':buy.iconOnly?'icon':buy.full?'full':'fit'}>
   {options||!bridge?link(content,title):qty?
    <div className="sd-step"><button type="button" aria-label={'Decrease '+p.name} onClick={()=>bridge.changeProductQty(p.id,-1,rules.step)}>−</button>
     <output aria-live="polite">{qty}</output><button type="button" aria-label={'Increase '+p.name} onClick={()=>bridge.changeProductQty(p.id,1,rules.step)}>+</button></div>:
    <button type="button" aria-label={title} title={title} onClick={e=>{e.stopPropagation();bridge.changeProductQty(p.id,1,rules.step)}}>{content}</button>}
 </div>;
 return <div role="article" className="sd-card" data-style={d.shop} style={{'--sd-ratio':d.ratio==='Square'?'1':d.ratio==='Landscape'?'4/3':'4/5','--sd-fit':d.fit==='Contain'?'contain':'cover'} as CSSProperties}>
  <div className="sd-photo">
   {link(image?<img loading="lazy" decoding="async" src={image} alt={p.name}/>:<ProductImagePlaceholder size={42}/>)}
   {!available?<span className="sd-badge sd-out">Sold out</span>:discounted&&d.badge!=='Hide'?<span className="sd-badge">{d.badge==='Sale'?'Sale':Math.round(100*(1-price/listPrice))+'% off'}</span>:null}
   {d.hearts!=='Hide'&&<button type="button" className="sd-save" aria-pressed={liked} aria-label={(liked?'Unsave ':'Save ')+p.name} onClick={e=>{e.stopPropagation();toggle(p.id)}}>
   <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill={liked?'currentColor':'none'}><path d="M12 21 3 12C-2 6 6-1 12 6 18-1 26 6 21 12Z"/></svg></button>}
   {overlay&&action}
  </div>
  <div className="sd-body">
    {link(p.name)}
    {showSubtitle&&d.subtitle!=='Hide'&&p.subtitle&&<div className="sd-sub">{p.subtitle}</div>}
    {showPrice&&price>0&&<div className="sd-price">{money(price)}{discounted&&<del>{money(listPrice)}</del>}{d.shop==='Wholesale'&&priceUnit&&<small> / {unitLabel(priceUnit)}</small>}</div>}
    {d.shop==='Wholesale'&&!options&&<div className="sd-sub">Minimum {getEffectiveMinimumOrderQuantity(rules.moq,rules.step)} · Step {rules.step}</div>}
    {!overlay&&action}
  </div>
 </div>
}
