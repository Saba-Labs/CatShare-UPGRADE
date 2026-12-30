import VariantEditor from '../variants/VariantEditor';
import {sections} from '../variants/showcase';
import ShelfPicker from './ShelfPicker';
import SidebarFrame from '../components/HomepageBuilder/SidebarFrame';
import { SIDEBAR_TAB_META } from '../components/HomepageBuilder/builderSidebarIcons';
import { useBuilderMediaOptional } from '../components/HomepageBuilder/media/BuilderMediaContext';
import MediaLibraryPanel from '../components/HomepageBuilder/media/MediaLibraryPanel';
import { FiLayers, FiShoppingBag, FiEye, FiEyeOff, FiChevronUp, FiChevronDown } from 'react-icons/fi';
import { categorySection,categoryKey } from './hangers';
import type { HomepageLayout } from '../types/homepage';
import { pins, shelves, type Shelf } from './shelves';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useBuilderCatalogue } from '../components/HomepageBuilder/catalogue/BuilderCatalogueContext';
import BrandSite from './BrandSite';
import { brandPages } from './policy';
import { blushColours, type Binding, type Edits, type Field, blocks, maxDraft, orderFor, pageNames, parseDraft, validPhoto } from './edits';
import './BrandEditor.css';

const ShopPreview = lazy(() => import('../pages/StoreView'));

const tabs=['sections','templates','pages','photos','theme','shop','site'] as const;
type Tab=typeof tabs[number];
const meta={
  ...SIDEBAR_TAB_META,
  sections:{label:'Sections',hint:'Edit content and arrange the homepage',Icon:FiLayers},
  templates:{...SIDEBAR_TAB_META.templates,hint:'Manage the Blush theme'},
  shop:{label:'Shop',hint:'Products, categories and homepage shelves',Icon:FiShoppingBag},
  site:{...SIDEBAR_TAB_META.site,hint:'Blush draft and site settings'},
};

interface Props {
  viewport?:string;
  publishing?:boolean;
  onProductsChange?:(show:boolean)=>void;
  onExitTheme?:()=>void;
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

export default function BrandEditor({ viewport,publishing,onProductsChange,onExitTheme,layout,storeSlug, shopOpen, onCloseShop, onShop, storeId, localPage, edits: external, onChange, width, preview }: Props) {
  const media=useBuilderMediaOptional();
  const [tab,setTab]=useState<Tab>('sections');
  const integrated=!!onProductsChange;
  const catalogue = useBuilderCatalogue();
  const [picker,setPicker]=useState<Exclude<Shelf,'offers'>|null>(null);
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
  const active=shopOpen?'shop':tab;
  function switchTab(next:Tab){
    if(shopOpen)onCloseShop?.();
    setTab(next);
    setBrowse(false);
    if(panel.current)panel.current.parentElement?.scrollTo(0,0);
  }
  function pickMedia(key:string){
    if(!media||!storeId)return;
    media.openMediaPicker({storeId,assetKey:'blush-'+key.replace(/[^a-z0-9]/gi,'-'),title:'Choose a photo',
      onSelect:url=>{
        if(!validPhoto(url)){setMessage('Choose a hosted image or upload a photo from your device.');return}
        change(key,url);
      }});
  }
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
    setTab('sections');
    select(item.key);
    if(integrated)panel.current?.parentElement?.scrollTo(0,0);
    if (panel.current) panel.current.scrollTop = 0;
  }
  useEffect(() => {
    if (!binding || !editing) return;
    const { doc, fields } = binding;
    const visible=fields.filter(f=>doc.contains(f.element));
    const style = doc.createElement('style');
    style.textContent = '[data-blush]:hover,[data-blush-focus]{outline:2px solid #1a73e8!important;outline-offset:3px;cursor:pointer!important}';
    doc.head.append(style);
    visible.forEach(f => f.element.setAttribute('data-blush',''));
    function pick(event: MouseEvent) {
      const target = event.target as Element;
      if(integrated&&target.closest('#categories')&&!target.closest('button, a, input, select')){
        switchTab('shop');return;
      }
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
  const fields=binding?.fields.filter(f=>binding.doc.contains(f.element))||[];
  const pages=<select className="panel-input" aria-label="Edit page" value={page} onChange={e=>{choosePage(e.target.value);switchTab('sections')}}>
    {brandPages.map((slug,i)=><option key={slug} value={slug}>{pageNames[i]}</option>)}
  </select>;
  const controls=<div ref={panel} className={integrated?'sidebar-panel blush-tools':'blush-panel'}>
    {!integrated&&<><div className="blush-head"><strong>urbanKID · Blush</strong>
      <button onClick={()=>setBrowse(!browse)}>{browse?'Edit':'Preview'}</button></div>{pages}</>}
    {integrated&&active==='templates'&&<div className="blush-group">
      <strong>urbanKID · Blush</strong><p>Current theme</p>
      <button disabled={publishing} onClick={()=>{
        if(window.confirm('Return to Theme Hub and remove Blush edits from the draft?'))onExitTheme?.();
      }}>Return to Theme Hub</button>
    </div>}
    {integrated&&active==='pages'&&<div className="blush-group">
      {brandPages.map((slug,i)=><button key={slug} aria-current={page===slug?'page':undefined}
        onClick={()=>{choosePage(slug);switchTab('sections')}}>{pageNames[i]}</button>)}
    </div>}
    {integrated&&active==='photos'&&storeId&&<>
      <p>Click a photo in the canvas to replace it from this library.</p>
      <MediaLibraryPanel storeId={storeId}/>
    </>}
    {integrated&&active==='theme'&&<div className="blush-group">
      <strong>Blush colours</strong>
      {Object.entries(blushColours).map(([name,value])=><label key={name} className="blush-row">{name}
        <input type="color" value={edits['colour:'+name]||value} onChange={e=>change('colour:'+name,e.target.value)}/>
      </label>)}
      <button onClick={()=>save(Object.fromEntries(Object.entries(edits).filter(([k])=>!k.startsWith('colour:'))))}>Reset colours</button>
    </div>}
    {integrated&&active==='shop'&&!shopOpen&&<div className="blush-group">
      <label><input type="checkbox" disabled={publishing} checked={!!onShop} onChange={e=>onProductsChange?.(e.target.checked)}/> Show CatShare products</label>
      {onShop?<button className="btn-primary" onClick={onShop}>Preview products</button>:<p>Product listings and checkout are hidden.</p>}
    </div>}
      {shopOpen && <div className="blush-scroll"><h3>Shopping preview</h3>
        <p>Try a size, change quantities and review an order. No orders or payments will be sent.</p>
        <button onClick={onCloseShop}>Back to website</button>
      </div>}
      {editing && (!integrated||active==='shop') && <>
        <VariantEditor multiple storeId={storeId} slug={storeSlug} items={sections(edits.variantSections)}
          save={items=>change('variantSections',items.length?JSON.stringify(items):undefined)}/>
        {storeId && <details>
          <summary><strong>Category photos</strong></summary>
          <p>Choose the photos on your homepage clothesline. Without a custom photo, the shop uses your category cover or a product image.</p>
          {catalogue.categories.map(c=>{
            const key='hanger:'+c.label;
            const url=edits[key]||showcase?.categoryImages?.[categoryKey(c.label)]||c.imageUrl;
            return <div key={key} className="blush-row" style={{padding:'8px 0'}}>
              {url&&<img alt="" src={url} width="36" height="40" style={{objectFit:'cover'}}/>}
              <span style={{flex:1}}>{c.label}</span>
              {media&&<button onClick={()=>pickMedia(key)}>Library</button>}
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
        {onShop && <details open>
          <summary><strong>Shop on homepage</strong></summary>
          <p>Categories follow your CatShare catalogue. Set prices and offers on each product.</p>
          {(Object.keys(shelves) as Shelf[]).map(key=>{
            const selected=pins(edits[key]);
            return <details key={key} style={{padding:'8px 0'}}>
              <summary>{shelves[key]} · {edits[key]==='off'?'Hidden':selected.length||'Auto'}</summary>
              <label><input type="checkbox" checked={edits[key]!=='off'} onChange={e=>change(key,e.target.checked?undefined:'off')}/> Show section</label>
              {key==='offers'?<p>Automatically shows products with an active offer below list price. The first four appear in catalogue order. View all shows every match.</p>:
                edits[key]!=='off'&&<>
                  <p>{selected.length?selected.length+' selected':key==='best'?'Auto uses Bestseller badges.':'Auto uses New badges or creation dates.'}</p>
                  <button type="button" aria-haspopup="dialog" onClick={()=>setPicker(key)}>
                    {selected.length?'Edit selection':'Choose products'}
                  </button>
                </>}
            </details>
          })}
        </details>}
      </>}
      {editing && (!integrated||active==='sections') && <div className="blush-scroll">
        {integrated&&pages}
        <p>Click text or a photo to edit it. Use Preview to follow links.</p>
        <select className="panel-input" aria-label="Choose content" value={selected} onChange={e => {
          const item = binding?.fields.find(f => f.key === e.target.value);
          if (item) focus(item); else select('');
        }}>
          <option value="">Choose text or photo</option>
          {fields.map(f => <option key={f.key} value={f.key}>{f.label} · {f.key.includes(':img') ? f.element.getAttribute('alt') || 'Image' : f.original.trim().slice(0,48)}</option>)}
        </select>
        {field && <div className="blush-field">
          {isImage ? <>
            {media&&storeId&&<button onClick={()=>pickMedia(field.key)}>Choose from library</button>}
            <button type="button" onClick={() => photo.current?.click()}>Upload photo</button>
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
            <button type="button" onClick={() => {
              binding?.sections[id]?.scrollIntoView({block:'center'});
              if(integrated&&id===2)switchTab('shop');
            }}>{blocks[id]}</button>
            {id !== 0 && <>
              <button type="button" disabled={i <= 1} aria-label={'Move '+blocks[id]+' up'} onClick={() => move(i,-1)}><FiChevronUp/></button>
              <button type="button" disabled={i === order.length-1} aria-label={'Move '+blocks[id]+' down'} onClick={() => move(i,1)}><FiChevronDown/></button>
              {id !== 2 && <button type="button" aria-label={(edits['hide'+id]?'Show ':'Hide ')+blocks[id]} onClick={() => change('hide'+id, edits['hide'+id] ? undefined : 'yes')}>{edits['hide'+id] ? <FiEyeOff/> : <FiEye/>}</button>}
            </>}
          </div>)}
          <button type="button" onClick={() => change('order')}>Reset order</button>
        </>}
      </div>}
      {editing && (!integrated||active==='site') && <div className="blush-files">
        {integrated&&<><strong>Blush draft</strong><p>Export text, photos, layout and homepage selections. Store products stay in CatShare.</p></>}
        {integrated && import.meta.env.BLUSH_LOCAL_REVIEW && <>
          <button type="button" onClick={() => {
            const tab = window.open('about:blank','_blank');
            if (!tab) {setMessage('Allow a new tab for local review.');return;}
            try {
              tab.opener = null;
              const archive = sessionStorage.getItem('catshare:blush:editor:' + storeId);
              if (!archive) throw Error();
              tab.sessionStorage.removeItem('catshare:blush:editor:' + storeId);
              tab.sessionStorage.setItem('blush:local:zip',archive);
              tab.sessionStorage.setItem('blush:local:draft',JSON.stringify({version:'blush-1',edits}));
              tab.location.replace('/blush-preview.html');
            } catch {
              tab.close();
              setMessage('Could not copy the design. Download your draft and open /blush-preview.html with the original ZIP.');
            }
          }}>Open local design preview</button>
          <p>Copy this design into a separate tab for repeated reloads. Live products, orders and publishing stay off. Download edits before closing.</p>
        </>}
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
    {picker&&<ShelfPicker shelf={picker} products={catalogue.products} loading={catalogue.loading}
      value={edits[picker]} onClose={()=>setPicker(null)}
      onApply={value=>{change(picker,value);setPicker(null)}}/>}
    {message&&active!=='site'&&integrated&&<p role="status">{message}</p>}
  </div>;
  const canvas=<>
      {onShop && storeId ? <Suspense fallback={<p>Opening collection…</p>}>
        <ShopPreview blushPreview={{ catalogue, id: storeId, slug: storeSlug || '', close: () => onCloseShop?.(), open:!!shopOpen,
          site:{showcase,preview:true,page,edits,onBind:bind,onShop,onPage:next=>{onCloseShop?.();choosePage(next)}} }} />
      </Suspense> :
      <BrandSite showcase={showcase} onShop={onShop} storeId={storeId} preview localPage={localPage} edits={edits} page={page} onPage={choosePage} onBind={bind} />}
  </>;
  if(!integrated)return <div className="blush-work">{!preview&&controls}
    <div className="blush-stage"><div style={{height:'100%',width,maxWidth:'100%',margin:'auto'}}>{canvas}</div></div>
  </div>;
  return <div className={'sites-editor-body blush-editor viewport-'+viewport}>
    <main className={'sites-canvas-area viewport-'+viewport}>
      <div className={'sites-page-frame viewport-'+viewport} style={{height:'100%',minHeight:0}}>{canvas}</div>
    </main>
    {!preview&&<SidebarFrame<Tab> tabs={tabs} activeTab={active} meta={meta} onTabChange={switchTab}
      onRestoreOriginal={publishing?undefined:onExitTheme}
      restoreOriginalMessage="Remove Blush from this draft and return to the previous layout?">
      {controls}
    </SidebarFrame>}
  </div>;
}
