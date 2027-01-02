import enquiryStyles from './enquiry.css?inline';
import { bindEnquiry } from './enquiry';
import { ReadingGuide } from './ReadingGuide';
import { createPortal } from 'react-dom';
import { Hangers } from './Clothesline';
import { hangerTiles,type categorySection } from './hangers';
import { bindContent, type Binding, type Edits } from './edits';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { blushSeo } from './seo';
import { brandPages } from './policy';

export interface SiteProps {
  showcase?:ReturnType<typeof categorySection>;
  edits?: Edits;
  onBind?: (binding: Binding) => void;
  onPage?: (page: string) => void;
  onShop?: () => void;
  storeId?: string;
  localPage?: (name: string) => string;
  page?: string;
  base?: string;
  preview?: boolean;
  showProducts?: boolean;
}

// Keep original typography, document scrolling, media queries and scripts isolated from the app.
// Only load our own packaged documents. No HTML, scripts or URLs are accepted from seller data.
export default function BrandSite({ showcase,onShop, storeId, edits, onBind, onPage, localPage, page = '', base = '/', preview = false, showProducts = false }: SiteProps) {
  const [guideHost,setGuideHost]=useState<HTMLElement>();
  const [rail,setRail]=useState<HTMLElement>();
  const tiles=hangerTiles(showcase,edits||{});
  const [sample, setSample] = useState('');
  const [failure, setFailure] = useState(false);
  const [html, setHtml] = useState('');
  const [retry, setRetry] = useState(0);
  const loaded = useRef<{ key: string; promise: Promise<(name: string, liveBrand?: boolean) => string> } | null>(null);
  const shopPreview = useRef(onShop);
  shopPreview.current = onShop;
  const pageAction=useRef(onPage);
  pageAction.current=onPage;
  const frame = useRef<HTMLIFrameElement>(null);
  const jump = useRef(false);
  const current = preview && !onPage ? sample : page;
  const binding = useRef<Binding | null>(null);
  useEffect(() => { binding.current?.apply(edits || {}); }, [edits]);
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = base.replace(/\/$/, '');
  const shopRoute = /^(products|collections|checkout)(\/|$)/.test(location.pathname.slice(prefix.length).replace(/^\//, ''));
  const anchor = preview ? '' : location.hash;

  useEffect(() => {
    if (!brandPages.includes(current)) return;
    const controller = new AbortController();
    setFailure(false);
    setHtml('');
    const name = current.split('/').join('-') || 'home';
    if (preview && localPage) {
      setHtml(localPage(name));
      return;
    }
    if (!storeId) { setFailure(true); return; }
    const key = storeId + '/' + preview;
    if (loaded.current?.key !== key) {
      loaded.current = { key, promise: import('./access').then(m => m.loadBlush(storeId, preview)) };
    }
    loaded.current.promise.then(render => {
      const liveBrand = !preview && window.location.origin === 'https://www.urbankid.in'
        && !!document.querySelector('meta[name="store-base"][content="https://www.urbankid.in/"]')
        && !!document.getElementById('storefront-jsonld');
      if (!controller.signal.aborted) setHtml(render(name, liveBrand));
    })
      .catch(() => { if (!controller.signal.aborted) setFailure(true); });
    return () => controller.abort();
  }, [current, retry, preview, localPage, storeId]);

  useEffect(() => {
    if (anchor === '#categories') frame.current?.contentDocument?.getElementById('categories')?.scrollIntoView();
  }, [anchor]);

  useEffect(() => {
    if (preview) return;
    const original = document.title;
    return () => { document.title = original; };
  }, [preview]);

  function ready() {
    const doc = frame.current?.contentDocument;
    if (!doc || !doc.querySelector('main')) return;
    binding.current = bindContent(doc, current);
    binding.current.apply(edits || {});
    if(storeId && !showProducts){
      const line=doc.querySelector<HTMLElement>('#categories .clothesline');
      if(line){
        line.previousElementSibling?.remove();
        line.replaceChildren();line.className='bs-rail';setRail(line);
      } else setRail(undefined);
    }
    onBind?.(binding.current);
    if (current === "business-enquiry") bindEnquiry(doc,preview,enquiryStyles);
    if (!preview) {
      const marker=document.querySelector<HTMLMetaElement>('meta[name="store-base"]');
      // The shop renders the home frame behind product and checkout overlays.
      // Keep the metadata for the requested URL while that frame loads.
      setGuideHost(doc.querySelector<HTMLElement>('footer') || doc.querySelector<HTMLElement>('main') || undefined);
      if (!shopRoute && (!marker || marker.dataset.route!==current)) {
        const metadata = marker?.content === 'https://www.urbankid.in/' ? blushSeo.get(current) : undefined;
        const title = metadata?.[0] ?? doc.title;
        document.title=title;
        if (marker) {
          const canonical=marker.content+current;
          const description=metadata?.[1] || doc.querySelector<HTMLMetaElement>('meta[name="description"]')?.content || '';
          document.querySelector('link[rel="canonical"]')?.setAttribute('href',canonical);
          for (const field of ['description','og:description','twitter:description','og:title','twitter:title','og:url','og:type']) {
            const content=field==='og:url'?canonical:field==='og:type'?(current.startsWith('parent-guides/')?'article':'website'):field.endsWith('title')?title:description;
            document.querySelector('meta[name="'+field+'"],meta[property="'+field+'"]')?.setAttribute('content',content);
          }
          const json=document.getElementById('storefront-jsonld');
          if(json) json.textContent=JSON.stringify({'@context':'https://schema.org','@type':current.startsWith('parent-guides/')?'Article':'WebPage',name:title,url:canonical,description});
          marker.dataset.route=current;
        }
      }
    }
    if (anchor === '#categories') doc.getElementById('categories')?.scrollIntoView();
    for (const a of doc.querySelectorAll('a[href]')) {
      const path = a.getAttribute('href') || '';
      if (path.startsWith('#')) {
        a.addEventListener('click', event => {
          event.preventDefault();
          doc.getElementById(path.slice(1))?.scrollIntoView();
        });
        continue;
      }
      if (!path.startsWith('/')) {
        if (path.startsWith('https://')) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener');
        }
        continue;
      }
      const shop = path === '/collections/all';
      const categories = shop && (!showProducts || preview);
      const url = prefix + (categories ? '/#categories' : path);
      a.setAttribute('href', preview ? '#' : url);
      a.setAttribute('target', preview ? '_self' : '_top');
      a.addEventListener('click', event => {
        event.preventDefault();
        if (shop && shopPreview.current) {
          shopPreview.current();
          return;
        }
        if (!preview) navigate(url);
        const next = categories ? '' : path.replace(/^\/|\/$/g, '');
        if (preview) (pageAction.current || setSample)(next);
        if (categories && preview && next !== current) {
          jump.current = true;
        }
        if (next === current) {
          if (categories) doc.getElementById('categories')?.scrollIntoView({ behavior: 'smooth' });
          else doc.defaultView?.scrollTo(0, 0);
        }
      });
    }
    if (jump.current) {
      doc.getElementById('categories')?.scrollIntoView();
      jump.current = false;
    }
  }

  if (failure) return <div role="alert" style={{ padding: 32 }}>
    Unable to load urbanKID. <button type="button" onClick={() => { loaded.current = null; setRetry(n => n + 1); }}>Try again</button>
  </div>;
  if (!html) return <div role="status" style={{ padding: 32 }}>Loading urbanKID…</div>;
  return <>
    {rail&&tiles.length>0&&createPortal(<Hangers tiles={tiles} host={rail} select={()=>{
      if(preview)(onPage||setSample)('business-enquiry');
      else navigate(prefix+'/business-enquiry/');
    }}/>,rail)}
    {!preview && !shopRoute && guideHost && <ReadingGuide key={current} path={current} host={guideHost}/>}
    <iframe ref={frame} title="urbanKID" srcDoc={storeId ? html.replace("img-src data: 'self'", "img-src data: blob: https: 'self'") : html} onLoad={ready}
    style={{ border: 0, display: 'block', background: '#fffaf8', width: '100%', height: '100%',
      ...(preview ? {} : { position: 'fixed', inset: 0, zIndex: 10 }) }} /></>;
}
