import { useEffect, useRef, useState } from 'react';
import type { ProductWithCatalogueData as Product } from '../config/catalogueProductUtils';
import type { CheckoutTotals } from '../utils/checkoutTotals';
import type { ProductVariantGroup } from '../utils/productVariants';
import { getCats } from '../components/Storefront/storefrontOrderHelpers';
import { getProductImageUrls } from '../utils/productImages';
import { buildUpiPaymentUrl } from '../utils/upiPayment';
import { loadBlush } from './access';
import './BlushShop.css';

type Field = 'name'|'code'|'phone'|'street'|'city'|'state'|'pin'|'note'|'gift'|'coupon';
type Page = 'list'|'detail'|'bag'|'address'|'review'|'done';
type Method = 'cod'|'upi'|'prepaid';
interface Props {
  sid:string; preview:boolean; home:()=>void; products:Product[]; loading:boolean;
  initialProduct?:string; categories:string[]; symbol:string;
  data:(p:Product)=>{price:number;priceUnit?:string;listPrice?:number;showOffer:boolean;priceFrom?:boolean;
    minQty:number;step:number;qty:number;selection:Record<string,string>;groups:ProductVariantGroup[];
    complete:boolean;src?:string;available?:number|null;inStock:boolean};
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
  return src && src!==failed ? <img src={src} alt={name} onError={()=>setFailed(src)}/> : <span className="bs-fallback">{name.slice(0,1)}</span>;
}
export default function BlushShop(p:Props) {
  const [page,go]=useState<Page>('list');
  const [id,pick]=useState('');
  const [photo,setPhoto]=useState('');
  const [filter,setFilter]=useState('');
  const [query,search]=useState('');
  const [order,sort]=useState('');
  const [identity,setIdentity]=useState({icon:'',name:'',fonts:''});
  const root=useRef<HTMLDivElement>(null);
  const opened=useRef(false);
  const [locked,lock]=useState(false);
  const stage=p.success?'done':page;
  useEffect(()=>{if(p.initialProduct && !opened.current){opened.current=true;pick(p.initialProduct);go('detail')}},[p.initialProduct]);
  useEffect(()=>{root.current?.scrollTo(0,0)},[stage,id]);
  useEffect(()=>{
    let active=true;
    loadBlush(p.sid,p.preview).then(render=>{
      if(!active)return;
      const html=render('home');
      const logo=html.match(/<a class="brand"[^>]*>(.*?)<\/a>/)?.[1] || '';
      const urls=Array.from(logo.matchAll(/src="(data:image[^"]+)"/g),m=>m[1]);
      const fonts=(html.match(/@font-face\{[^}]+\}/g)||[]).join('').replace(/font-family:DM;/g, 'font-family:BlushDM;').replace(/font-family:Fraunces;/g, 'font-family:BlushSerif;');
      setIdentity({icon:urls[0],name:urls[1],fonts});
    }).catch(()=>{});
    return ()=>{active=false};
  },[p.sid,p.preview]);
  const money=(n:number)=>p.symbol+n.toLocaleString('en-IN',{maximumFractionDigits:2});
  const count=p.lines.reduce((s,l)=>s+l.quantity,0);
  const product=p.products.find(x=>x.id===id);
  const items=p.products.filter(x=>(!filter||getCats(x).includes(filter)) &&
    [x.name,x.subtitle,...getCats(x)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if(order)items.sort((a,b)=>(p.data(a).price-p.data(b).price)*(order==='low'?1:-1));
  const busy=locked||p.busy;
  const minimum=Math.max(0,p.minimum-p.totals.subtotal);
  const couponIssue=p.details.coupon.trim() && (p.couponError || !p.totals.appliedCouponCode && 'This code has not been applied.');
  const phoneValid=/^\+\d{1,4}$/.test(p.details.code) && /^\d{6,14}$/.test(p.details.phone) && (p.details.code!=='+91'||p.details.phone.length===10);
  const back=()=>{if(stage==='done'){p.reset();go('list');return}if(stage==='list')p.home();else go(stage==='review'?'address':stage==='address'?'bag':'list')};
  const field=(key:Field,label:string,type='text')=><label>{label}<input type={type} value={p.details[key]}
    onChange={e=>p.update[key](e.target.value)} maxLength={key==='pin'?6:key==='phone'?14:key==='code'?5:240}/></label>;
  const price=(x:Product)=>{
    const d=p.data(x);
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
    const gallery=Array.from(new Set([d.src,...getProductImageUrls(x)].filter(Boolean) as string[]));
    const limit=d.available!=null && d.qty+d.step>d.available;
    return <div className="bs-split">
      <section><div className="bs-photo"><Picture src={photo||d.src||gallery[0]} name={x.name}/></div>
        {gallery.length>1 && <div className="bs-row">{gallery.map(url=><button key={url} className="bs-thumb" onClick={()=>setPhoto(url)}><Picture src={url} name={x.name}/></button>)}</div>}
      </section>
      <section><small>{getCats(x).join(' · ') || 'urbanKID'}</small><h1>{x.name}</h1>{price(x)}
        <p>{x.subtitle}</p>
        {d.groups.map(g=><section key={g.id}><h3>{g.name}</h3><div className="bs-row">{g.options.map(v=>
          <button key={v} aria-pressed={d.selection[g.id]===v} onClick={()=>{setPhoto('');p.select(id,g.id,v)}}>{v}</button>)}</div></section>)}
        {(d.minQty>1||d.step>1)&&<p>Minimum {d.minQty} · In steps of {d.step}</p>}
        {!d.complete?<p>Choose your options to add this item.</p>:!d.inStock?<p>Unavailable in this selection</p>:
        d.qty?<><div className="bs-between">{stepper(d.qty,n=>p.change(id,n),limit)}<strong>{money(d.qty*d.price)}</strong></div>
        <button className="bs-primary" onClick={()=>go('bag')}>View bag →</button></>:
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
  return <div ref={root} className={'bs-shop '+(p.preview?'bs-preview':'bs-live')}>
    <style>{identity.fonts}</style>
    <header><button disabled={busy} onClick={back}>{stage==='list'?'← Home':'← Back'}</button>
      <button className="bs-logo" disabled={busy} onClick={p.home}>{identity.name?<><img src={identity.icon} alt=""/><img src={identity.name} alt="urbanKID"/></>:'urbanKID'}</button>
      <button disabled={busy||stage==='done'} onClick={()=>go('bag')}>Bag ({count})</button>
    </header>
    {p.preview&&<div className="bs-test">Preview only · Orders and payments are simulated</div>}
    <main>
    {stage==='list'?<>
      <div className="bs-hero"><small>THE URBANKID COLLECTION</small><h1>Little everyday favourites</h1>
        <div className="bs-search"><input aria-label="Find products" type="search" placeholder="Search the collection" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Sort products" value={order} onChange={e=>sort(e.target.value)}><option value="">Featured</option><option value="low">Price ↑</option><option value="high">Price ↓</option></select></div>
      </div>
      <div className="bs-row">{['',...p.categories].map(c=><button key={c} aria-pressed={c===filter} onClick={()=>setFilter(c)}>{c||'All'}</button>)}</div>
      {p.loading?<p role="status">Loading collection…</p>:!items.length?<p>No items found. <button onClick={()=>{search('');setFilter('')}}>Clear filters</button></p>:
      <div className="bs-grid">{items.map(x=><button key={x.id} className="bs-card" onClick={()=>{pick(x.id);setPhoto('');go('detail')}}>
        <div className="bs-photo"><Picture src={p.data(x).src} name={x.name}/><span>↗</span></div>
        <strong>{x.name}</strong>{price(x)}</button>)}</div>}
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
          {stage==='bag'?'Continue to details →':stage==='address'?'Review order →':busy?'Placing order…':p.preview?'Simulate order':'Place order · '+money(p.totals.grandTotal)}</button>
      </div>
    </div>}
    </main>
    {count>0&&stage==='list'&&<footer><button className="bs-primary" onClick={()=>go('bag')}>View bag · {count} · {money(p.totals.subtotal)} →</button></footer>}
  </div>
}
