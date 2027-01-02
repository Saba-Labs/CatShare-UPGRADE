import { productHandle } from '../utils/websiteStorefront';
import { CoverContext } from '../hooks/useCategoryCovers';
import { coverFor } from '../utils/categoryCovers';
import {sections} from '../variants/showcase';
import {ShopTiles,VariantContext,VariantFilters} from '../variants/ShopByVariant';
import { StoreStock } from '../components/Storefront/StoreStock';
import { useContext } from 'react';
import { stockOrder } from '../utils/storefrontStock';
import { cardAction } from './cardAction';
import { Hangers } from './Clothesline';
import { categoryKey,hangerTiles } from './hangers';
import { useEffect, useRef, useState } from 'react';
import type { ProductWithCatalogueData as Product } from '../config/catalogueProductUtils';
import type { CheckoutTotals } from '../utils/checkoutTotals';
import type { ProductVariantGroup } from '../utils/productVariants';
import { getCats } from '../components/Storefront/storefrontOrderHelpers';
import { visiblePhoto } from './gallery';
import { buildUpiPaymentUrl } from '../utils/upiPayment';
import { createPortal } from 'react-dom';
import { useLayoutEffect, useMemo } from 'react';
import BrandSite, { type SiteProps } from './BrandSite';
import { chooseShelves, shelves, type Shelf } from './shelves';
import css from './BlushShop.css?inline';

type Field = 'name'|'code'|'phone'|'street'|'city'|'state'|'pin'|'note'|'gift'|'coupon';
type Page = 'list'|'detail'|'bag'|'address'|'review'|'done';
type Method = 'cod'|'upi'|'prepaid';
interface Props {
  site:SiteProps; open:boolean; enter:()=>void; sid:string; preview:boolean; home:()=>void; products:Product[]; loading:boolean;
  initialProduct?:string; categories:string[]; symbol:string;
  data:(p:Product)=>{price:number;priceUnit?:string;listPrice?:number;showOffer:boolean;priceFrom?:boolean;
    minQty:number;step:number;qty:number;selection:Record<string,string>;groups:ProductVariantGroup[];
    complete:boolean;gallery:string[];src?:string;available?:number|null;inStock:boolean};
  select:(id:string,group:string,value:string)=>void;
  change:(id:string,delta:number)=>void;editLine:(id:string,delta:number)=>void;
  lines:{lineId:string;productId:string;imageUrl?:string;name:string;quantity:number;unitPrice:number;variantSummary?:string;rowTotal:number}[];
  minimum:number;totals:CheckoutTotals;details:Record<Field,string>;update:Record<Field,(v:string)=>void>;
  shipping:boolean;notes:boolean;gifts:boolean;couponError?:string|null;payment:string;
  choices:{id:Method;label:string}[];choose:(m:Method)=>void;valid:boolean;busy:boolean;
  submit?:()=>Promise<void>;reset:()=>void;
  success:{trackingUrl:string|null;upi?:{vpa:string;amount:number;orderRef:string}|null}|null;
}
function Picture({src,name}:{src?:string;name:string}) {
  const [failed,setFailed]=useState('');
  return src && src!==failed ? <img loading="lazy" src={src} alt={name} onError={()=>setFailed(src)}/> : <span className="bs-fallback">{name.slice(0,1)}</span>;
}
export default function BlushShop(p:Props) {
  const stock=useContext(StoreStock);
  const covers=useContext(CoverContext);
  const buyable=(id:string)=>stock?.get(id)?.available() ?? true;
  const variants=useContext(VariantContext);
  const [page,go]=useState<Page>('list');
  const [id,pick]=useState('');
  const [photo,setPhoto]=useState('');
  const [filter,setFilter]=useState('');
  const [query,search]=useState('');
  const [order,sort]=useState('');
  const [slots,mount]=useState<{doc:Document;shop:HTMLElement;bag:HTMLElement;home?:HTMLElement}>();
  const [shelf,setShelf]=useState<Shelf>();
  const previous=useRef(0);
  const opened=useRef(false);
  const [locked,lock]=useState(false);
  const stage=p.success?'done':page;
  const shelvesByType=useMemo(()=>chooseShelves(p.products,p.site.edits||{},x=>{
    const d=p.data(x);
    return !!(d.showOffer && d.listPrice && d.listPrice>d.price);
  }),[p.products,p.site.edits,p.data]);
  const featured={
    arrivals:stockOrder(shelvesByType.arrivals,buyable),
    best:stockOrder(shelvesByType.best,buyable),
    offers:stockOrder(shelvesByType.offers,buyable)
  };
  const groups=new Map<string,Product>();
  for(const x of p.products)for(const label of getCats(x)){
    const key=categoryKey(label);
    if(key&&!groups.has(key))groups.set(key,x);
  }
  const labels=new Map<string,string>();
  for(const label of [...p.categories,...p.products.flatMap(getCats)]){
    const key=categoryKey(label);
    if(groups.has(key)&&!labels.has(key))labels.set(key,label);
  }
  const categories=Array.from(labels.values());
  const tiles=hangerTiles(p.site.showcase,p.site.edits||{},categories.map(label=>({
    label,imageUrl:coverFor(covers,label)||p.data(groups.get(categoryKey(label))!).src
  })));
  const savedKey='blush-favourites:'+p.sid+(p.preview?':preview':'');
  const [saved,save]=useState<string[]>(()=>{
    try{const ids=JSON.parse(localStorage.getItem(savedKey)||'[]');return Array.isArray(ids)?ids:[]}catch{return []}
  });
  const [onlySaved,showSaved]=useState(false);
  function toggle(id:string){
    const next=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];
    save(next);
    try{localStorage.setItem(savedKey,JSON.stringify(next))}catch{/* Keep this session usable. */}
  }
  useEffect(()=>{if(p.initialProduct && !opened.current){opened.current=true;pick(p.initialProduct);go('detail')}},[p.initialProduct]);
  useLayoutEffect(()=>{
    if(!slots)return;
    const {doc,shop}=slots;
    const main=doc.querySelector('main')!;
    main.hidden=p.open;
    shop.hidden=!p.open;
    doc.body.classList.toggle('shopping',p.open);
    for(const a of doc.querySelectorAll<HTMLAnchorElement>('header a, #mobile a')){
      if(a.textContent?.trim()==='Collections') {
        if(p.open)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
      } else if(p.open && a.hasAttribute('aria-current')){
        a.dataset.restoreCurrent='1';a.removeAttribute('aria-current');
      } else if(!p.open && a.dataset.restoreCurrent)a.setAttribute('aria-current','page');
    }
    if(p.open)doc.defaultView?.scrollTo({top:0,behavior:'instant'});
    else {go('list');doc.defaultView?.scrollTo({top:previous.current,behavior:'instant'});previous.current=0}
  },[slots,p.open,stage,id,p.site.page]);
  function enter(next:Page) {
    if(busy)return;
    if(p.success)p.reset();
    if(!p.open){previous.current=slots?.doc.defaultView?.scrollY||0;p.enter()}
    go(next);
  }
  function browse(c='',key?:Shelf){
    showSaved(false);search('');sort('');setFilter(c);setShelf(key);enter('list');
    slots?.doc.defaultView?.scrollTo({top:0,behavior:'instant'});
  }
  function bind(binding:Parameters<NonNullable<SiteProps['onBind']>>[0]){
    const {doc}=binding;
    p.site.onBind?.(binding);
    const style=doc.createElement('style');style.textContent=css;doc.head.append(style);
    const shop=doc.createElement('div');
    shop.setAttribute('role','main');
    doc.querySelector('main')!.after(shop);
    const bag=doc.createElement('div');bag.className='bs-bag';
    doc.querySelector('.head-inner .burger')!.before(bag);
    const home=doc.getElementById('categories') || undefined;
    if(home){home.replaceChildren();home.className='shell bs-home';binding.apply(p.site.edits||{})}
    mount({doc,shop,bag,home});
  }
  const money=(n:number)=>p.symbol+n.toLocaleString('en-IN',{maximumFractionDigits:2});
  const count=p.lines.reduce((s,l)=>s+l.quantity,0);
  const product=p.products.find(x=>x.id===id);
  const matches=(shelf?featured[shelf]:p.products).filter(x=>(!onlySaved||saved.includes(x.id)) &&
    (!filter||getCats(x).some(label=>categoryKey(label)===categoryKey(filter))) &&
    [x.name,x.subtitle,...getCats(x)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if(order)matches.sort((a,b)=>(p.data(a).price-p.data(b).price)*(order==='low'?1:-1));
  const items=stockOrder(matches,buyable);
  const busy=locked||p.busy;
  const minimum=Math.max(0,p.minimum-p.totals.subtotal);
  const couponIssue=p.details.coupon.trim() && (p.couponError || !p.totals.appliedCouponCode && 'This code has not been applied.');
  const phoneValid=/^\+\d{1,4}$/.test(p.details.code) && /^\d{6,14}$/.test(p.details.phone) && (p.details.code!=='+91'||p.details.phone.length===10);
  const back=()=>{if(stage==='done'){p.reset();go('list');return}if(stage==='list')p.home();else go(stage==='review'?'address':stage==='address'?'bag':'list')};
  const field=(key:Field,label:string,type='text')=><label>{label}<input type={type} value={p.details[key]}
    onChange={e=>p.update[key](e.target.value)} maxLength={key==='pin'?6:key==='phone'?14:key==='code'?5:240}/></label>;
  const price=(x:Product,d=p.data(x))=>{
    return <div className="bs-price">{d.priceFrom && !d.complete?'From ':''}{money(d.price)}
      {d.priceUnit && d.priceUnit!=='None' && <small> / {d.priceUnit.replace(/^\/\s*/, '')}</small>}
      {d.showOffer && !!d.listPrice && d.listPrice>d.price && <del>{money(d.listPrice)}</del>}</div>
  };
  const stepper=(qty:number,adjust:(n:number)=>void,limit=false)=><div className="bs-step">
    <button aria-label="Decrease quantity" onClick={()=>adjust(-1)}>−</button><b>{qty}</b>
    <button disabled={limit} aria-label="Increase quantity" onClick={()=>adjust(1)}>+</button>
  </div>;
  function detail(x:Product){
    const d=p.data(x);
    const gallery=d.gallery;
    const limit=d.available!=null && d.qty+d.step>d.available;
    return <div className="bs-split">
      <section><div className="bs-photo"><Picture src={visiblePhoto(gallery,photo)} name={x.name}/></div>
        {gallery.length>1 && <div className="bs-row">{gallery.map(url=><button key={url} className="bs-thumb" onClick={()=>setPhoto(url)}><Picture src={url} name={x.name}/></button>)}</div>}
      </section>
      <section><small>{getCats(x).join(' · ') || 'urbanKID'}</small><h1>{x.name}</h1>{price(x)}
        <p>{x.subtitle}</p>
        <button type="button" aria-pressed={saved.includes(x.id)} onClick={()=>toggle(x.id)}>
          {saved.includes(x.id)?'Remove from favourites':'Save to favourites'}
        </button>
        {d.groups.map(g=><section key={g.id}><h3>{g.name}</h3><div className="bs-row">{g.options.map(v=>
          <button key={v} disabled={!stock?.get(x.id)?.choose(d.selection,g.id,v)} aria-pressed={d.selection[g.id]===v} onClick={()=>{setPhoto('');p.select(id,g.id,v)}}>{v}</button>)}</div></section>)}
        {(d.minQty>1||d.step>1)&&<p>Minimum {d.minQty} · In steps of {d.step}</p>}
        {!buyable(x.id)?<p>Sold out</p>:!d.complete?<p>Choose your options to add this item.</p>:!d.inStock?<p>Unavailable in this selection</p>:
        d.qty?<><div className="bs-between">{stepper(d.qty,n=>p.change(id,n),limit)}<strong>{money(d.qty*d.price)}</strong></div>
        <button className="bs-primary" onClick={()=>go('bag')}>View bag</button></>:
        <button className="bs-primary" onClick={()=>p.change(id,1)}>Add {d.minQty>1?d.minQty+' ':''}to bag</button>}
        <button onClick={()=>go('list')}>Continue shopping</button>
      </section>
    </div>
  }
  const summary=<section className="bs-summary"><h2>Order summary</h2>
    {p.lines.map(l=><div className="bs-line" key={l.lineId}>
      <div className="bs-thumb"><Picture src={l.imageUrl} name={l.name}/></div>
      <div><strong>{l.name}</strong><small>{l.variantSummary}</small><small>{l.quantity} × {money(l.unitPrice)}</small>
        {stage==='bag'&&stepper(l.quantity,n=>p.editLine(l.lineId,n))}</div><b>{money(l.rowTotal)}</b>
    </div>)}
    {stage==='bag'&&field('coupon','Discount code (optional)')}
    {couponIssue&&<p role="alert">{couponIssue}</p>}
    <div className="bs-between">Subtotal <span>{money(p.totals.subtotal)}</span></div>
    {p.totals.lines.map((l,i)=><div key={i} className="bs-between">{l.label}<span>{money(l.amount)}</span></div>)}
    {p.totals.freeShippingApplied&&<small>Free delivery applied</small>}
    <div className="bs-between bs-total">Total <b>{money(p.totals.grandTotal)}</b></div>
  </section>;
  const finish=async()=>{
    if(busy||!count||minimum||!p.valid||!phoneValid||couponIssue)return;
    if(p.preview){go('done');return}
    lock(true);
    try{await p.submit?.()}finally{lock(false)}
  };
  const title=stage==='bag'?'Your bag':stage==='address'?'Your details':'Review your order';
  function card(x:Product){
    const d=p.data(x);
    const sold=!buyable(x.id);
    const saving=d.showOffer && d.listPrice && d.listPrice>d.price && (!d.priceFrom||d.complete)
      ? money(d.listPrice-d.price) : '';
    const action=sold?'sold':cardAction(d);
    const showDetails=()=>{pick(x.id);setPhoto('');enter('detail')};
    const label=action==='bag'?'View bag':action==='options'?'Choose options for '+x.name:'Add '+x.name+' to bag';
    const contents=<>
        <div className="bs-photo" aria-hidden="true"><Picture src={d.src} name={x.name}/></div>
        {(sold||saving)&&<span className={sold?'bs-tag bs-sold':'bs-tag'}>{sold?'Sold out':'Save '+saving}</span>}
        <div className="bs-caption">
          <strong>{x.name}</strong>
          {x.subtitle?.trim()&&<span className="bs-subtitle">{x.subtitle}</span>}
          {price(x,d)}
        </div>
    </>;
    const handle=productHandle(x);
    const link=!p.preview && /^[a-z0-9][a-z0-9_-]*$/i.test(handle) && window.location.origin==='https://www.urbankid.in';
    return <article className="bs-piece" key={x.id}>
      {link ? <a className="bs-card" href={'/products/'+handle} target="_top"
        style={{color:'inherit',textDecoration:'none'}}
        onClick={event=>{
          if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          showDetails();
        }}>{contents}</a> : <button type="button" className="bs-card" onClick={showDetails}>{contents}</button>}
      {action!=='sold'&&<button type="button" className="bs-quick" title={label} aria-label={label}
        disabled={busy} onClick={()=>{
          if(action==='options'){showDetails();return}
          if(action==='add')p.change(x.id,1);
          enter('bag');
        }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 8h14l1.3 11a2 2 0 0 1-2 2H5.7a2 2 0 0 1-2-2L5 8Z M8.5 10V6a3.5 3.5 0 0 1 7 0v4"/>
          {action==='bag'&&<path d="m9 15 2 2 4-4"/>}
        </svg>
      </button>}
    </article>
  }
  const heading=(name:string,key?:Shelf)=><div className="bs-between"><h2>{name}</h2><button onClick={()=>browse('',key)}>View all</button></div>;
  return <>
    <BrandSite {...p.site} storeId={p.sid} showProducts onBind={bind} onShop={()=>browse()}/>
    {slots&&createPortal(<button disabled={busy} aria-label={'Shopping bag, '+count+' items'} onClick={()=>enter('bag')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 7h14l2 14H3zM9 10V6a3 3 0 0 1 6 0v4"/></svg>{count>0&&<b>{count}</b>}</button>,slots.bag)}
    {slots?.home&&createPortal(<>
      {tiles.length>0&&<div className="bs-rail"><Hangers host={slots.home} tiles={tiles} select={c=>browse(c)}/></div>}
      <div className="bs-shop">
      {p.loading?<p role="status">Loading collection…</p>:<>
        {sections(p.site.edits?.variantSections).map((f,i)=><ShopTiles key={i} facet={f} blush before={()=>{
          showSaved(false);search('');sort('');setFilter('');setShelf(undefined);go('list');
          previous.current=slots?.doc.defaultView?.scrollY||0;
        }}/>)}
        <div className="bs-all"><button onClick={()=>browse()}>View all products</button></div>
        {(Object.keys(shelves) as Shelf[]).map(key=>featured[key].length>0&&<section key={key}>
          {heading(shelves[key],key)}<div className="bs-grid">{featured[key].slice(0,4).map(card)}</div>
        </section>)}
        {!Object.values(featured).some(list=>list.length)&&p.products.length>0&&<section>
          {heading('Explore the Collection')}<div className="bs-grid">{p.products.slice(0,4).map(card)}</div></section>}
        {!p.products.length&&<p>Our next collection is coming soon.</p>}
      </>}
    </div></>,slots.home)}
    {slots&&p.open&&createPortal(<div className="bs-shop">
    {p.preview&&<div className="bs-test">Preview only · Orders and payments are simulated</div>}
    <div className="bs-content">
    <div className="bs-between"><button disabled={busy} onClick={back}>{stage==='list'?'Home':'Back'}</button>
      {stage!=='done'&&<button disabled={busy} onClick={()=>go('bag')}>Bag ({count})</button>}</div>
    {stage==='list'?<>
      <div className="bs-hero"><small>THE URBANKID COLLECTION</small><h1>{filter||(shelf?shelves[shelf]:'Little everyday favourites')}</h1>
        <div className="bs-search"><input aria-label="Find products" type="search" placeholder="Search the collection" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Sort products" value={order} onChange={e=>sort(e.target.value)}><option value="">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></div>
      </div>
      <VariantFilters/>
      <div className="bs-filters">
        <label>Category<select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">All categories</option>
          {categories.map(c=><option key={c} value={c}>{c}</option>)}
        </select></label>
        <label>Collection<select value={shelf||''} onChange={e=>setShelf(e.target.value as Shelf||undefined)}>
          <option value="">All products</option>
          {(Object.keys(shelves) as Shelf[]).map(k=>featured[k].length>0&&<option key={k} value={k}>{shelves[k]}</option>)}
        </select></label>
        <label className="bs-saved"><input type="checkbox" checked={onlySaved} onChange={e=>showSaved(e.target.checked)}/> Favourites</label>
        <span aria-live="polite">{items.length} {items.length===1?'product':'products'}</span>
      </div>
      {p.loading?<p role="status">Loading collection…</p>:!items.length?<p>No items found. <button onClick={()=>{variants?.change(new Map());browse()}}>Clear filters</button></p>:
      <div className="bs-grid">{items.map(card)}</div>}
    </>:stage==='detail'?(product?detail(product):<button onClick={()=>go('list')}>Return to collection</button>):
    stage==='done'?<section className="bs-hero"><h1>{p.preview?'Preview complete':'Thank you for your order'}</h1>
      {p.preview?<p>No order was sent or payment taken.</p>:<>
        {p.success?.upi&&<a className="bs-primary" href={buildUpiPaymentUrl({...p.success.upi,transactionNote:p.success.upi.orderRef})}>Pay {money(p.success.upi.amount)} by UPI</a>}
        {p.success?.trackingUrl&&<a href={p.success.trackingUrl}>Track your order</a>}</>}
      <button onClick={()=>{p.reset();go('list')}}>Return to collection</button></section>:
    !count?<section className="bs-hero"><h1>Your bag is empty</h1><button onClick={()=>go('list')}>Explore the collection</button></section>:
    <div className="bs-split"><section><small>{stage==='bag'?'01':stage==='address'?'02':'03'} / 03</small><h1>{title}</h1>
      {stage==='bag'?<><p>{count} items selected</p><button onClick={()=>go('list')}>Add more items</button></>:
      stage==='address'?<>
        {field('name','Full name')}<div className="bs-phone">{field('code','Code','tel')}{field('phone','WhatsApp number','tel')}</div>
        {p.details.phone&&!phoneValid&&<small>Check the country code and phone number.</small>}
        {p.shipping&&<>{field('street','Delivery address')}{field('city','City')}{field('state','State')}{field('pin','PIN code','tel')}</>}
        {p.notes&&field('note','Order note (optional)')}{p.gifts&&field('gift','Gift message (optional)')}
        <h3>Payment</h3>{p.choices.length?<div className="bs-row">{p.choices.map(c=><button key={c.id} aria-pressed={p.payment===c.label} onClick={()=>p.choose(c.id)}>{c.label}</button>)}</div>:<p>{p.payment}</p>}
      </>:<><h3>{p.details.name}</h3><p>{p.details.code} {p.details.phone}</p>
        {p.shipping&&<p>{[p.details.street,p.details.city,p.details.state,p.details.pin].join(', ')}</p>}
        <p>{p.payment}</p><p>{p.details.note}</p><p>{p.details.gift}</p><button disabled={busy} onClick={()=>go('bag')}>Edit bag</button></>}
      </section><div>{summary}
        {minimum>0&&<p>Add {money(minimum)} more to reach the order minimum.</p>}
        <button className="bs-primary" disabled={busy||!!minimum||!!couponIssue||(stage!=='bag'&&(!p.valid||!phoneValid))}
          onClick={()=>stage==='review'?void finish():go(stage==='bag'?'address':'review')}>
          {stage==='bag'?'Continue to details':stage==='address'?'Review order':busy?'Placing order…':p.preview?'Simulate order':'Place order · '+money(p.totals.grandTotal)}</button>
      </div>
    </div>}
    </div>
    {count>0&&stage==='list'&&<div className="bs-sticky"><button className="bs-primary" onClick={()=>go('bag')}>View bag · {count} · {money(p.totals.subtotal)}</button></div>}
  </div>,slots.shop)}
  </>
}
