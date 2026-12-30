import {InfoButton} from './EditorCard';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiChevronUp, FiChevronDown, FiX } from 'react-icons/fi';
import type { ProductWithCatalogueData as Product } from '../config/catalogueProductUtils';
import { getProductImageUrls } from '../utils/productImages';
import { pins, shelves, type Shelf } from './shelves';
import './ShelfPicker.css';

interface Props {
  shelf: Exclude<Shelf,'offers'>;
  value?: string;
  products: Product[];
  loading: boolean;
  onApply: (value?:string)=>void;
  onClose: ()=>void;
}

export default function ShelfPicker({shelf,value,products,loading,onApply,onClose}:Props){
  const [help,showHelp]=useState(false);
  const modal=useRef<HTMLDialogElement>(null);
  const [ids,setIds]=useState(()=>pins(value));
  const [query,setQuery]=useState('');
  const lookup=new Map(products.map(p=>[p.id,p]));
  const term=query.toLowerCase().trim();
  const results=products.filter(p=>[p.name,p.subtitle,p.category].join(' ').toLowerCase().includes(term));
  useEffect(()=>{
    const el=modal.current!;
    el.showModal();
    el.querySelector('input')?.focus();
    return ()=>el.close();
  },[]);
  function toggle(id:string){
    setIds(prev=>prev.includes(id)?prev.filter(v=>v!==id):prev.length<12?[...prev,id]:prev);
  }
  function move(i:number,by:number){
    const next=ids.slice();
    next.splice(i+by,0,...next.splice(i,1));
    setIds(next);
  }
  return createPortal(<dialog className="blush-picker" ref={modal} aria-labelledby="blush-picker-title"
    onCancel={e=>{e.preventDefault();onClose()}} onKeyDown={e=>e.stopPropagation()}>
    <header><h2 id="blush-picker-title">{shelves[shelf]}</h2>
      <button type="button" aria-label="Close without applying" onClick={onClose}><FiX/></button>
    </header>
    <div className="bp-columns">
      <section>
        <input type="search" aria-label="Search products" placeholder="Search name, subtitle or category" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="bp-scroll">
          {loading?<p>Loading catalogue…</p>:!results.length?<p>{term?'No matching products.':'No products in this catalogue.'}</p>:results.map(p=>{
            const index=ids.indexOf(p.id);
            const src=getProductImageUrls(p)[0];
            return <button type="button" className="bp-product" key={p.id} aria-pressed={index>=0}
              disabled={ids.length>=12&&index<0} onClick={()=>toggle(p.id)}>
              {src?<img loading="lazy" alt="" src={src}/>:<span className="bp-image">{p.name?.slice(0,1)}</span>}
              <span>{p.name}{p.subtitle&&<small>{p.subtitle}</small>}</span>
              <b>{index>=0?<FiCheck/>:'+'}</b>
            </button>
          })}
        </div>
      </section>
      <section>
        <div className="blush-row"><strong aria-live="polite">Selected · {ids.length} of 12</strong>
          <InfoButton id="bp-help" label="product selection" expanded={help} toggle={()=>showHelp(v=>!v)}/>
        </div>
        <p id="bp-help" hidden={!help}>The homepage shows the first four available picks. View all shows the rest. Automatic selection uses {shelf==='best'?'Bestseller badges.':'New badges or creation dates.'}</p>
        <div className="bp-scroll">
          {ids.length===0&&<p>Automatic selection</p>}
          {ids.map((id,i)=>{
            const name=lookup.get(id)?.name||'Unavailable product';
            return <div className="bp-line" key={id}>
              <span>{i+1}. {name}</span>
              <button type="button" aria-label={'Move '+name+' up'} disabled={!i} onClick={()=>move(i,-1)}><FiChevronUp/></button>
              <button type="button" aria-label={'Move '+name+' down'} disabled={i===ids.length-1} onClick={()=>move(i,1)}><FiChevronDown/></button>
              <button type="button" aria-label={'Remove '+name} onClick={()=>toggle(id)}><FiX/></button>
            </div>
          })}
        </div>
      </section>
    </div>
    <footer>
      <button type="button" disabled={!ids.length} onClick={()=>setIds([])}>Reset to auto</button>
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="bp-apply" onClick={()=>onApply(ids.length?JSON.stringify(ids):undefined)}>{ids.length?'Apply selection':'Use automatic selection'}</button>
    </footer>
  </dialog>,document.body);
}
