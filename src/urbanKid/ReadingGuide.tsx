import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { readingGuide } from './guides';
import { blushSeo } from './seo';

// The public page list comes from the same response as the server-rendered guide.
// Keep the answers in the top document after React replaces the initial HTML.
export function ReadingGuide({host, path}: {host: HTMLElement; path: string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const marker = document.querySelector<HTMLMetaElement>('meta[name="store-base"][data-blush-pages]');
  if (!marker || marker.content !== 'https://www.urbankid.in/') return null;
  const published = JSON.parse(marker.dataset.blushPages || '[]');
  if (!Array.isArray(published)) return null;
  const guide = readingGuide(path, published);
  if (!guide) return null;
  const heading = blushSeo.get(path)?.[0].split(' | ')[0];
  return <>
    {createPortal(<button type="button" aria-haspopup="dialog"
      style={{display:'block',margin:'12px auto',padding:'10px 18px',borderRadius:24,
        background:'#fff0f2',color:'#842042',fontSize:15,cursor:'pointer'}}
      onClick={()=>dialog.current?.showModal()}>Questions &amp; related pages</button>, host)}
    <dialog ref={dialog} aria-labelledby="blush-guide-title"
      style={{margin:'auto',width:'min(92vw, 620px)',maxHeight:'82dvh',overflow:'auto',
        background:'#fffaf8',color:'#242341',border:0,borderRadius:18,padding:'1.5rem',lineHeight:1.6}}>
      <button type="button" style={{float:'right',color:'#98234c',padding:6}}
        onClick={()=>dialog.current?.close()}>Close</button>
      <h2 id="blush-guide-title" style={{fontSize:22,fontWeight:700}}>{heading}</h2>
      {guide.answers.map(([question,answer])=><section key={question}>
        <h3 style={{marginTop:18,fontWeight:700}}>{question}</h3><p>{answer}</p>
      </section>)}
      <nav aria-label="Related pages" style={{marginTop:20}}>
        {[...guide.related,...(path ? [''] : [])].map(key=>
          <a key={key} href={marker.content+key} style={{display:'block',paddingBlock:6,color:'#98234c',textDecoration:'underline'}}>
            {!key?'urbanKID home':key==='collections/all'?'Shop all kidswear':blushSeo.get(key)?.[0].split(' | ')[0]}
          </a>)}
      </nav>
    </dialog>
  </>;
}
