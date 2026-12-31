import React, { useMemo } from 'react';
import { HomepageLayout } from '../../types/homepage';
import SectionRenderer from './sections/SectionRenderer';
import { getBlockInnerStyle, getBlockRowStyle } from '../../utils/blockLayout';
import { preventBuilderLinkNavigation } from '../../utils/builderNavigation';
import WebsiteFooter from '../WebsiteBuilder/WebsiteFooter';
import StorefrontSiteHeader from '../Storefront/StorefrontSiteHeader';
import { homepageUsesHeroHeaderOverlay } from '../../utils/immersiveHeaderOverlay';

interface PreviewPaneProps {
  layout: HomepageLayout;
  initialPage?: string;
  onProductPreview?:(p:import('../../config/catalogueProductUtils').ProductWithCatalogueData)=>void;
  onShop?: (category?:{id:string;label:string}) => void;
}

/** Matches HomePageRuntime / live storefront — no extra padding or grid gaps. */
export default function PreviewPane({ layout: draft,initialPage='home',onShop,onProductPreview }: PreviewPaneProps) {
  const [pageId,setPageId]=React.useState(initialPage);
  const pages=draft.websiteConfig?.pages;
  const active=pages?.custom?.find(p=>p.id===pageId);
  const layout={...draft,sections:active?.layout.sections ?? pages?.home.sections ?? draft.sections};
  const frame=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    frame.current?.closest('.sites-canvas-area')?.scrollTo(0,0);
    frame.current?.scrollTo(0,0);
    frame.current?.querySelector('.preview-content')?.scrollTo(0,0);
  },[pageId]);
  const follow=(event:React.MouseEvent)=>{
    const node=(event.target as HTMLElement).closest('[data-preview-href],a[href]');
    const href=(node?.getAttribute('data-preview-href') || node?.getAttribute('href') || '').split(/[?#]/)[0].replace(/\/$/,'');
    if(node?.tagName==='A')preventBuilderLinkNavigation(event);
    if(!node)return;
    if(href==='/collections/all'){
      const url=node.getAttribute('data-preview-href')||node.getAttribute('href')||'';
      const id=new URLSearchParams(url.split('?')[1]).get('category');
      onShop?.(id?{id,label:id}:undefined);return
    }
    const page=pages?.custom?.find(p=>'/'+p.slug===href);
    if(page)setPageId(page.id);
    else if(node.getAttribute('data-preview-href')==='/' || node.getAttribute('href')==='/')setPageId('home');
  };
  const sections = useMemo(
    () => [...(layout.sections || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [layout.sections]
  );
  const siteSettings = layout.websiteConfig?.siteSettings;
  const heroHeaderOverlay = !active && homepageUsesHeroHeaderOverlay(siteSettings?.headerVariant, sections);
  return (
    <div className="preview-pane" ref={frame}>
      <div className="preview-header">Live Preview {pages?.custom?.length ? <select aria-label="Preview page" style={{color:'#172539',background:'white',padding:'4px 8px',borderRadius:6}} value={pageId} onChange={e=>setPageId(e.target.value)}>
        <option value="home">Home</option>
        {pages.custom.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
      </select>:null}</div>
      <div
        className={`preview-content preview-content--document${
          heroHeaderOverlay ? ' preview-content--hero-overlay' : ''
        }`}
        onClickCapture={follow}
        style={{
          color: layout.theme.textColor || '#1f2937',
          background: layout.theme.backgroundColor || '#ffffff',
          fontFamily: layout.theme.fontFamily || 'DM Sans, system-ui, sans-serif',
        }}
      >
        {siteSettings ? (
          <StorefrontSiteHeader
            siteSettings={siteSettings}
            preview
            key={pageId}
            pageSurface={active ? "inner" : "homepage"}
            heroOverlay={heroHeaderOverlay}
          />
        ) : null}
        {sections.length === 0 ? (
          <div className="preview-empty">
            <p style={{ fontSize: '2rem', marginBottom: '12px' }}>👀</p>
            <p>Add blocks to see a live preview here</p>
          </div>
        ) : (
          <main className="preview-document-stack">
            {sections.map((section) => (
              <div key={section.id} style={getBlockRowStyle(section.blockLayout)}>
                <div style={getBlockInnerStyle(section.blockLayout)}>
                  <SectionRenderer section={section} theme={layout.theme} editMode={false} builderCanvas onCategoryPreview={onShop} onProductPreview={onProductPreview} />
                </div>
              </div>
            ))}
          </main>
        )}
        {siteSettings && sections.length > 0 && (
          <div className="sites-editor-footer-preview">
            <WebsiteFooter siteSettings={siteSettings} previewMode />
          </div>
        )}
      </div>
    </div>
  );
}
