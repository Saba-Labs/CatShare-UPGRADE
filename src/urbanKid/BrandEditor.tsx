import { categorySection,categoryKey } from './hangers';
import type { HomepageLayout } from '../types/homepage';
import { pins, shelves, type Shelf } from './shelves';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useBuilderCatalogue } from '../components/HomepageBuilder/catalogue/BuilderCatalogueContext';
import BrandSite from './BrandSite';
import { brandPages } from './policy';
import { type Binding, type Edits, type Field, blocks, maxDraft, orderFor, pageNames, parseDraft, validPhoto } from './edits';
import './BrandEditor.css';

const ShopPreview = lazy(() => import('../pages/StoreView'));

interface Props {
  layout?:HomepageLayout;
  storeSlug?: string;
  shopOpen?: boolean;
  onCloseShop?: () => void;
  onShop?: () => void;
  storeId?: string;
  localPage?: (name: string) => string;
  edits?: Edits;
  onChange?: (value: Edits) => void;
  width: string;
  preview?: boolean;
}

async function photoData(file: File,limit=1440) {
  if (!/^image\/(jpeg|webp|png)$/.test(file.type) || file.size > 12000000) throw Error('Select a JPG, PNG or WebP under 12 MB.');
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, limit / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * ratio));
  canvas.height = Math.max(1, Math.round(img.height * ratio));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const data = canvas.toDataURL('image/webp', .82);
  if (!validPhoto(data)) throw Error('This photo is too large. Try a smaller image.');
  return data;
}

export default function BrandEditor({ layout,storeSlug, shopOpen, onCloseShop, onShop, storeId, localPage, edits: external, onChange, width, preview }: Props) {
  const catalogue = useBuilderCatalogue();
  const showcase=categorySection(layout);
  const [local, setLocal] = useState<Edits>({});
  const edits = external ?? local;
  const [page, setPage] = useState('');
  const [binding, bind] = useState<Binding>();
  const [selected, select] = useState('');
  const [browse, setBrowse] = useState(false);
  const [message, setMessage] = useState('');
  const photo = useRef<HTMLInputElement>(null);
  const importer = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const editing = !preview && !browse && !shopOpen;
  const field = binding?.fields.find(f => f.key === selected);
  const order = orderFor(edits.order || (onShop ? '0,2,1,3,4,5,6' : undefined));
  const latest = useRef(edits);
  latest.current = edits;

  function save(next: Edits) {
    if (JSON.stringify(next).length > maxDraft - 100) {
      setMessage('Draft size limit reached. Restore a photo or choose a smaller one.');
      return;
    }
    setMessage('');
    (onChange ?? setLocal)(next);
  }
  function change(key: string, value?: string) {
    const next = { ...latest.current };
    if (value === undefined) delete next[key];
    else next[key] = value;
    save(next);
  }
  function choosePage(next: string) {
    if (page === next || !brandPages.includes(next)) return;
    select(''); bind(undefined); setPage(next);
  }
  function focus(item: Field) {
    const slide = item.element.closest('.slide');
    if (slide && binding) {
      const i = Array.from(binding.doc.querySelectorAll('.slide')).indexOf(slide);
      binding.doc.querySelector<HTMLButtonElement>('[data-slide="'+i+'"]')?.click();
    }
    item.element.closest('details')?.setAttribute('open','');
    item.element.scrollIntoView({ block: 'center' });
    select(item.key);
    if (panel.current) panel.current.scrollTop = 0;
  }
  useEffect(() => {
    if (!binding || !editing) return;
    const { doc, fields } = binding;
    const style = doc.createElement('style');
    style.textContent = '[data-blush]:hover,[data-blush-focus]{outline:2px dashed #ae3267!important;outline-offset:3px;cursor:pointer!important}';
    doc.head.append(style);
    fields.forEach(f => f.element.setAttribute('data-blush',''));
    function pick(event: MouseEvent) {
      const target = event.target as Element;
      if (!target.closest('main') || target.closest('button, form, input, select, textarea')) return;
      const el = target.closest('[data-blush]') || target.querySelector('[data-blush]');
      const item = fields.find(f => f.element === el);
      if (item || target.closest('a')) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (item) focus(item);
    }
    doc.addEventListener('click', pick, true);
    return () => {
      doc.removeEventListener('click', pick, true);
      fields.forEach(f => f.element.removeAttribute('data-blush'));
      style.remove();
    };
  }, [binding, editing]);
  useEffect(() => {
    if (!editing || !field) return;
    field.element.setAttribute('data-blush-focus','');
    return () => field.element.removeAttribute('data-blush-focus');
  }, [editing, field]);

  function download() {
    const a = document.createElement('a');
    a.download = 'urbanKID-draft.json';
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 'blush-1', edits })], { type:'application/json' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function move(i: number, direction: number) {
    const next = [...order];
    [next[i], next[i + direction]] = [next[i + direction], next[i]];
    change('order', next.join(','));
  }
  const isImage = field?.key.includes(':img');
  return <div className="blush-work">
    {!preview && <aside className="blush-panel">
      <div className="blush-head">
        <strong>urbanKID · Blush</strong>
        <button type="button" onClick={() => { onCloseShop?.(); setBrowse(!browse); }}>{browse ? 'Edit' : 'Preview'}</button>
      </div>
      <select aria-label="Edit page" value={page} onChange={e => { onCloseShop?.(); choosePage(e.target.value); }}>
        {brandPages.map((slug,i) => <option key={slug} value={slug}>{pageNames[i]}</option>)}
      </select>
      {shopOpen && <div className="blush-scroll"><h3>Shopping preview</h3>
        <p>Try a size, change quantities and review an order. No orders or payments will be sent.</p>
        <button onClick={onCloseShop}>Back to website</button>
      </div>}
      {editing && <div className="blush-scroll" ref={panel}>
        {storeId && !page && <details>
          <summary><strong>Category photos</strong></summary>
          <p>Choose the photos on your homepage clothesline. Without a custom photo, the shop uses your category cover or a product image.</p>
          {catalogue.categories.map(c=>{
            const key='hanger:'+c.label;
            const url=edits[key]||showcase?.categoryImages?.[categoryKey(c.label)]||c.imageUrl;
            return <div key={key} className="blush-row" style={{padding:'8px 0'}}>
              {url&&<img alt="" src={url} width="36" height="40" style={{objectFit:'cover'}}/>}
              <span style={{flex:1}}>{c.label}</span>
              <label style={{cursor:'pointer',textDecoration:'underline'}}>Choose
                <input type="file" aria-label={'Photo for '+c.label} accept="image/png,image/jpeg,image/webp" style={{width:1,opacity:0}} onChange={async e=>{
                  const file=e.target.files?.[0];e.target.value='';
                  if(file)try{change(key,await photoData(file,540))}catch{setMessage('Choose a smaller JPG, PNG or WebP.')}
                }}/>
              </label>
              {edits[key]&&<button onClick={()=>change(key)}>Reset</button>}
            </div>
          })}
        </details>}
        {onShop && !page && <details open>
          <summary><strong>Shop on homepage</strong></summary>
          <p>Categories follow your CatShare catalogue. Set prices and offers on each product.</p>
          {(Object.keys(shelves) as Shelf[]).map(key=>{
            const selected=pins(edits[key]);
            return <details key={key} style={{padding:'8px 0'}}>
              <summary>{shelves[key]} · {edits[key]==='off'?'Hidden':selected.length||'Auto'}</summary>
              <label><input type="checkbox" checked={edits[key]!=='off'} onChange={e=>change(key,e.target.checked?undefined:'off')}/> Show section</label>
              {key!=='offers' && edits[key]!=='off' && <>
                <p>{key==='best'?'Auto uses Bestseller badges.':'Auto uses New badges or creation dates.'} Or pick up to 12 in display order.</p>
                {!!selected.length && <button onClick={()=>change(key)}>Reset to auto</button>}
                <div style={{maxHeight:190,overflowY:'auto'}}>{catalogue.products.map(x=>{
                  const i=selected.indexOf(x.id);
                  return <label key={x.id} style={{display:'block',padding:'5px 0'}}><input type="checkbox" checked={i>=0} disabled={i<0&&selected.length>=12} onChange={()=>{
                    const next=i<0?[...selected,x.id]:selected.filter(id=>id!==x.id);
                    change(key,next.length?JSON.stringify(next):undefined);
                  }}/>{i>=0?' '+(i+1)+'. ':' '}{x.name}</label>
                })}</div>
              </>}
            </details>
          })}
        </details>}
        <p>Click text or a photo on the page to edit it. Switch to Preview to follow links.</p>
        <select aria-label="Choose content" value={selected} onChange={e => {
          const item = binding?.fields.find(f => f.key === e.target.value);
          if (item) focus(item); else select('');
        }}>
          <option value="">Choose text or photo</option>
          {binding?.fields.map(f => <option key={f.key} value={f.key}>{f.label} · {f.key.includes(':img') ? f.element.getAttribute('alt') || 'Image' : f.original.trim().slice(0,48)}</option>)}
        </select>
        {field && <div className="blush-field">
          {isImage ? <>
            <button type="button" onClick={() => photo.current?.click()}>Replace photo</button>
            <input hidden type="file" ref={photo} accept="image/png,image/jpeg,image/webp" onChange={async e => {
              const file = e.target.files?.[0]; e.target.value = '';
              if (file) try { change(field.key, await photoData(file)); } catch (err) { setMessage(String(err)); }
            }} />
            <label>Image description<input type="text" value={edits[field.key.replace(':img',':alt')] ?? field.element.getAttribute('alt') ?? ''}
              onChange={e => change(field.key.replace(':img',':alt'), e.target.value)} /></label>
          </> : <label>{field.label}<textarea rows={5} maxLength={3000} value={edits[field.key] ?? field.original}
            onChange={e => change(field.key, e.target.value)} /></label>}
          <button type="button" onClick={() => {
            const next = { ...edits }; delete next[field.key];
            if (isImage) delete next[field.key.replace(':img',':alt')];
            save(next);
          }}>Restore original</button>
        </div>}
        {!page && <>
          <h3>Homepage sections</h3>
          {order.map((id, i) => <div className="blush-row" key={id}>
            <button type="button" onClick={() => binding?.sections[id]?.scrollIntoView({ block: 'center' })}>{blocks[id]}</button>
            {id !== 0 && <>
              <button type="button" disabled={i <= 1} aria-label={'Move '+blocks[id]+' up'} onClick={() => move(i,-1)}>↑</button>
              <button type="button" disabled={i === order.length-1} aria-label={'Move '+blocks[id]+' down'} onClick={() => move(i,1)}>↓</button>
              {id !== 2 && <button type="button" onClick={() => change('hide'+id, edits['hide'+id] ? undefined : 'yes')}>{edits['hide'+id] ? 'Show' : 'Hide'}</button>}
            </>}
          </div>)}
          <button type="button" onClick={() => change('order')}>Reset order</button>
        </>}
      </div>}
      {editing && <div className="blush-files">
        <button type="button" onClick={download}>Download draft</button>
        <button type="button" onClick={() => importer.current?.click()}>Import draft</button>
        <input ref={importer} hidden type="file" accept=".json" onChange={async e => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          try {
            if (file.size > maxDraft * 4) throw Error();
            const next = parseDraft(await file.text());
            if (!Object.keys(edits).length || window.confirm('Replace the current Blush edits with this draft?')) save(next);
          } catch { setMessage('Select a valid urbanKID draft JSON file.'); }
        }} />
        <p role="status">{message || (localPage ? 'Local edits only. Download your draft before closing.' : 'Use Save draft or Publish in the CatShare toolbar.')}</p>
      </div>}
    </aside>}
    <div className="blush-stage"><div style={{height:'100%', width, maxWidth:'100%', margin:'auto'}}>
      {onShop && storeId ? <Suspense fallback={<p>Opening collection…</p>}>
        <ShopPreview blushPreview={{ catalogue, id: storeId, slug: storeSlug || '', close: () => onCloseShop?.(), open:!!shopOpen,
          site:{showcase,preview:true,page,edits,onBind:bind,onShop,onPage:next=>{onCloseShop?.();choosePage(next)}} }} />
      </Suspense> :
      <BrandSite showcase={showcase} onShop={onShop} storeId={storeId} preview localPage={localPage} edits={edits} page={page} onPage={choosePage} onBind={bind} />}
    </div></div>
  </div>;
}
