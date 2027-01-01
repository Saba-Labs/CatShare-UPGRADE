import {isStorePage, matchesPage, publicContact, storeKinds, storePages, type StorePage} from './storePages';
import {useState} from 'react';
import {organizePageMenus,pageTypes,placePage,uniquePath,type PageRequest} from './pageStudio';
import {footerShowsLinkColumns} from '../../config/footerVariants';
import './pageStudio.css';
import { WebsiteModeConfig } from '../../types/homepage';
import SidebarSection from './SidebarSection';
import { FiChevronDown, FiChevronUp, FiFile, FiGrid, FiHome, FiPlus, FiTrash2 } from './builderSidebarIcons';

interface PagesPanelProps {
  websiteConfig: WebsiteModeConfig;
  editingPageId: string;
  previewCategoryId?: string | null;
  onUpdateWebsiteConfig: (updates: Partial<WebsiteModeConfig>) => void;
  onSelectEditingPage: (pageId: string) => void;
  onAddPage: (request:import('./pageStudio').PageRequest) => void;
  onRemovePage: (pageId: string) => void;
  onOpenShopCatalog?: () => void;
}

export default function PagesPanel({
  websiteConfig,
  editingPageId,
  previewCategoryId = null,
  onUpdateWebsiteConfig,
  onSelectEditingPage,
  onAddPage,
  onRemovePage,
  onOpenShopCatalog,
}: PagesPanelProps) {
  const customPages = websiteConfig.pages.custom || [];
  const shopCatalogActive = previewCategoryId != null;

  const [creating,setCreating]=useState(false);
  const [kind,setKind]=useState<keyof typeof pageTypes | 'copy'>('story');
  const [title,setTitle]=useState<string>(pageTypes.story);
  const [slug,setSlug]=useState('');
  const [header,setHeader]=useState(true);
  const [footer,setFooter]=useState(false);
  const [destination,setDestination]=useState('');
  const active=customPages.find(p=>p.id===editingPageId);
  const site=websiteConfig.siteSettings;
  const [selected,setSelected]=useState<StorePage[]>(storeKinds);
  const [upgrade,setUpgrade]=useState(false);
  const [linkPages,setLinkPages]=useState(true);
  const [contact,setContact]=useState<string>();
  const support=(contact ?? publicContact(site)).trim();
  const review=<>
    <label>Public email or phone<input value={contact ?? publicContact(site)} placeholder="Customer support" onChange={e=>setContact(e.target.value)} /></label>
    <small>Copied into new pages only. Before publishing, check contact details, delivery times, charges, return windows, refund terms and actual data practices. Review legal wording for your business.</small>
  </>;
  const path=uniquePath(slug || title,websiteConfig);
  const here=active?'/'+active.slug:'/';
  const inMenu=site.navItems.some(n=>n.href===here || n.children?.some(c=>c.href===here));
  const inFooter=!!site.footerColumns?.some(c=>c.links.some(l=>l.href===here));
  const targets=[{title:'Home',href:'/'},...customPages.map(p=>({title:p.title,href:'/'+p.slug}))].filter(p=>p.href!==here);
  const target=targets.find(t=>t.href===destination);
  const canFooter=footerShowsLinkColumns(site.footerVariant || 'classic');
  const changePlacement=(top:boolean,bottom:boolean)=>{
    if(active)onUpdateWebsiteConfig({siteSettings:{...placePage(bottom && !canFooter?{...site,footerVariant:'clean'}:site,active.title,active.slug,top,bottom),pageMenusOrganized:true}});
  };
  return (
    <div className="sidebar-panel">
      <SidebarSection
        title="Pages"
        icon={<FiFile />}
        description="Switch the page you edit"
        action={
          <button type="button" className="btn-icon-action" onClick={()=>setCreating(!creating)} title="Add page" aria-label="Add page">
            <FiPlus aria-hidden />
          </button>
        }
      >
        <div className="cs-pages">
          <button type="button" className="cs-page-action" onClick={()=>setCreating(!creating)}>{creating?'Cancel':'+ Create page'}</button>
          {!creating && <details className="cs-page-card">
            <summary style={{cursor:"pointer",fontWeight:600}}>Menu placement</summary>
            <small>Keep shopping links in the header. Move help, guides and policies to the footer.</small>
            <button type="button" className="cs-page-action" onClick={()=>onUpdateWebsiteConfig({siteSettings:organizePageMenus(websiteConfig,true).siteSettings})}>Organise menus</button>
          </details>}
          {!creating && <details className="cs-page-card">
            <summary style={{cursor:'pointer',fontWeight:600}}>Store essentials</summary>
            <div className="cs-pages">
              <small>Choose pages for your store. Edited pages keep their content.</small>
              {storeKinds.map(key=>{
                const exists=customPages.some(p=>matchesPage(key,p.title)||matchesPage(key,p.slug));
                return <label key={key}><input type="checkbox" checked={selected.includes(key)}
                  onChange={e=>setSelected(e.target.checked?[...selected,key]:selected.filter(k=>k!==key))}/>
                  {storePages[key]} {exists && <small>· Existing</small>}</label>;
              })}
              {customPages.length>0 && <label><input type="checkbox" checked={upgrade} onChange={e=>setUpgrade(e.target.checked)}/> Refresh original templates</label>}
              {upgrade && <small>Only unchanged starter text with matching public contact details will be replaced. Custom styling may reset.</small>}
              {review}
              <label><input type="checkbox" checked={linkPages} onChange={e=>setLinkPages(e.target.checked)}/> Link pages in footer</label>
              {linkPages && !canFooter && <small>This switches Classic to the Clean footer to show links.</small>}
              <button type="button" className="cs-page-action" disabled={!selected.length || !support}
                onClick={e=>{
                  e.currentTarget.closest('details')?.removeAttribute('open');
                  onAddPage({kind:'essentials',upgrade,selected,support,footer:linkPages,header:false,title:''});
                }}>Apply to draft ({selected.length})</button>
            </div>
          </details>}
          {!creating && editingPageId==='home' && <details className="cs-page-card">
            <summary style={{cursor:'pointer',fontWeight:600}}>Brand store kit</summary>
            <p style={{fontSize:13,margin:'10px 0'}}>Use a Boutique header and Journal footer. Add linked story, buying guide and reseller pages, plus a banner and categories if missing. Existing blocks stay in place.</p>
            <button type="button" className="cs-page-action" onClick={()=>onAddPage({kind:'kit',title:'',header:true,footer:true})}>Apply to draft</button>
          </details>}
          {creating && <div className="cs-page-card">
            <label>Start with<select value={kind} onChange={e=>{
              const next=e.target.value as typeof kind;
              const below=isStorePage(next)||['guide','care','partners','shipping','lookbook'].includes(next);
              setHeader(!below);setFooter(below);
              setKind(next);setSlug('');setTitle(next==='copy'?(active?.title || 'Home')+' copy':next==='blank'?'':pageTypes[next]);
            }}>
              {Object.entries(pageTypes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
              <option value="copy">Duplicate current page</option>
            </select></label>
            {isStorePage(kind) && review}
            <label>Page name<input value={title} maxLength={70} onChange={e=>setTitle(e.target.value)} /></label>
            <label>Web address<input placeholder={path} value={slug} maxLength={80} onChange={e=>setSlug(e.target.value)} /></label>
            <small>/{path}</small>
            <label><input type="checkbox" checked={header} onChange={e=>setHeader(e.target.checked)}/> Header menu</label>
            <label><input type="checkbox" checked={footer} onChange={e=>setFooter(e.target.checked)}/> Footer links</label>
            {!canFooter && <small>Selecting footer links switches Classic to the Clean footer.</small>}
            <button type="button" className="cs-page-action" disabled={!title.trim() || (isStorePage(kind) && !support)} onClick={()=>{
              onAddPage({kind,support,title:title.trim(),slug:path,header,footer});
              setCreating(false);setHeader(true);setFooter(false);setSlug('');setKind('story');setTitle(pageTypes.story);setDestination('');
            }}>Create & edit</button>
          </div>}
        </div>
        <div className="pages-list">
          <button
            type="button"
            className={`page-list-item ${editingPageId === 'home' && !shopCatalogActive ? 'active' : ''}`}
            onClick={() => onSelectEditingPage('home')}
            title="Home — your marketing cover page"
          >
            <span className="page-list-icon" aria-hidden>
              <FiHome />
            </span>
            <span className="page-list-label">Home</span>
            <span className="page-list-badge">★</span>
          </button>

          {onOpenShopCatalog ? (
            <button
              type="button"
              className={`page-list-item ${shopCatalogActive ? 'active' : ''}`}
              onClick={onOpenShopCatalog}
              title="Shop catalog — built-in category pages with your full product list"
            >
              <span className="page-list-icon" aria-hidden>
                <FiGrid />
              </span>
              <span className="page-list-label">Shop catalog</span>
              <span className="page-list-badge page-list-badge--builtin">Built-in</span>
            </button>
          ) : null}

          {customPages.map((page, index) => (
            <div key={page.id} className={`page-list-item-wrap ${editingPageId === page.id && !shopCatalogActive ? 'active' : ''}`}>
              <button
                type="button"
                className="page-list-item"
                onClick={() => onSelectEditingPage(page.id)}
                title={page.title}
              >
                <span className="page-list-icon" aria-hidden>
                  <FiFile />
                </span>
                <span className="page-list-label">{page.title}</span>
              </button>
              <div className="page-list-actions">
                <button
                  type="button"
                  className="btn-icon-sm"
                  title="Move up"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => reorderPage(websiteConfig, page.id, -1, onUpdateWebsiteConfig)}
                >
                  <FiChevronUp aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn-icon-sm"
                  title="Move down"
                  aria-label="Move down"
                  disabled={index === customPages.length - 1}
                  onClick={() => reorderPage(websiteConfig, page.id, 1, onUpdateWebsiteConfig)}
                >
                  <FiChevronDown aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn-icon-sm danger"
                  title="Remove"
                  aria-label="Remove page"
                  onClick={() => onRemovePage(page.id)}
                >
                  <FiTrash2 aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>

        {!creating && <div className="cs-pages">
          <div className="cs-page-card">
            <strong>{active?.title || 'Home'}</strong><small>{here}</small>
            {active && <>
              <label><input type="checkbox" checked={inMenu} onChange={e=>changePlacement(e.target.checked,inFooter)}/> Header menu</label>
              <label><input type="checkbox" checked={inFooter} onChange={e=>changePlacement(inMenu,e.target.checked)}/> Footer links</label>
              {!canFooter && <small>Selecting footer links switches Classic to the Clean footer.</small>}
            </>}
            {targets.length>0 && <>
              <label>Link this page to<select value={target?.href || ''} onChange={e=>setDestination(e.target.value)}>
                <option value="">Choose a page</option>
                {targets.map(t=><option key={t.href} value={t.href}>{t.title}</option>)}
              </select></label>
              <button type="button" className="cs-page-action" disabled={!target} onClick={()=>{
                if(target)onAddPage({kind:'link',target:target.href,title:target.title,header:false,footer:false});
                setDestination('');
              }}>Add linked button</button>
            </>}
          </div>
        </div>}
      </SidebarSection>
    </div>
  );
}

function reorderPage(
  websiteConfig: WebsiteModeConfig,
  pageId: string,
  direction: -1 | 1,
  onUpdateWebsiteConfig: (updates: Partial<WebsiteModeConfig>) => void
) {
  const pages = [...(websiteConfig.pages.custom || [])];
  const idx = pages.findIndex((p) => p.id === pageId);
  if (idx < 0) return;
  const next = idx + direction;
  if (next < 0 || next >= pages.length) return;
  const [moved] = pages.splice(idx, 1);
  pages.splice(next, 0, moved);
  onUpdateWebsiteConfig({ pages: { ...websiteConfig.pages, custom: pages } });
}
