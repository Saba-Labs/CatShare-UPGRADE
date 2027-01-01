import React,{useRef,useState} from 'react';
import {FiLock,FiDatabase,FiUsers,FiGlobe,FiSliders,FiArchive,FiKey,FiSend,FiTruck,FiPackage,FiRefreshCcw,FiShield,FiFileText,FiMessageCircle,FiCreditCard,FiEdit3,FiHelpCircle,FiMapPin,FiMail,FiPhone,FiSearch,FiPlus,FiMinus,FiArrowUp,FiShoppingBag,FiCheck,FiHeadphones} from 'react-icons/fi';
import type {FaqSection} from '../../types/homepage';
import BuilderInlineEditable from './BuilderInlineEditable';
import BuilderHtmlContent from './BuilderHtmlContent';
import type {StorePage} from './storePages';
import './essentialPage.css';

const icons={delivery:FiTruck,tracking:FiMapPin,returns:FiPackage,refund:FiRefreshCcw,contact:FiMessageCircle,
  privacy:FiShield,terms:FiFileText,help:FiHelpCircle,payments:FiCreditCard,cancellations:FiEdit3};
const privacyIcons:Record<string,typeof FiShield>={
  'Information we use':FiDatabase,'Why we use it':FiShoppingBag,'Service providers':FiUsers,
  'Browser storage':FiGlobe,'Keeping records':FiArchive,'Your choices':FiSliders,
  'Delivery to someone else':FiTruck,'Messages and preferences':FiMail,'Making a request':FiSend
};
const contactIcons=[FiHeadphones,FiShoppingBag,FiCreditCard,FiRefreshCcw,FiMapPin,FiPackage,FiMessageCircle];
type Props={kind:StorePage; section:FaqSection; accent?:string; editing?:boolean; preview?:boolean;
  update?:(change:Partial<FaqSection>)=>void};
const plain=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').trim();

function Contacts({body,preview}:{body:string;preview?:boolean}){
  const text=plain(body);
  const email=text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const phone=text.replace(email||'','').match(/(?:\+?\d[ ()-]*){8,14}\d/)?.[0];
  if(!email&&!phone)return null;
  return <div className="ep-actions">
    {email&&<a href={preview?undefined:'mailto:'+email}><FiMail/>Email us</a>}
    {phone&&<a href={preview?undefined:'tel:'+phone.replace(/[^\d+]/g,'')}><FiPhone/>Call us</a>}
  </div>;
}

export default function EssentialPage({kind,section,accent,editing,preview,update}:Props){
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const root=useRef<HTMLElement>(null);
  const topics=useRef<Record<string,HTMLElement|null>>({});
  const settings=section.settings as FaqSection['settings'] & {introduction?:string};
  const items=section.content.items;
  const Icon=icons[kind];
  const faq=kind==='help',contact=kind==='contact',legal=kind==='terms'||kind==='privacy';
  const [current,setCurrent]=useState('');
  const privacy=kind==='privacy';
  const visible=faq&&!editing?items.filter(i=>plain(i.question+' '+i.answer).toLowerCase().includes(query.trim().toLowerCase())):items;
  const edit=(value:string,save:(s:string)=>void)=>editing&&update
    ? <BuilderInlineEditable tag="div" value={value} onChange={save}/>
    : <BuilderHtmlContent html={value} tag="div"/>;
  const change=(id:string,key:'answer'|'question',value:string)=>update?.({content:{items:items.map(i=>i.id===id?{...i,[key]:value}:i)}});
  function go(el?:HTMLElement|null){
    el?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    el?.focus({preventScroll:true});
  }
  return <section className="cs-essential" ref={root} tabIndex={-1} data-page={kind} data-mode={faq?'faq':contact?'contact':legal?'legal':'guide'}
    style={{'--ep-brand':accent||'#22594d',background:settings.backgroundColor||'#fff'} as React.CSSProperties}>
    <div className="ep-wrap">
      <div className="ep-hero">
        <div>
          <div className="ep-kicker">{legal?'Store policies':faq?'Help centre':contact?'Customer care':'Shopping guide'}</div>
          <div role="heading" aria-level={1} className="ep-title">{edit(settings.title||'',title=>update?.({settings:{...settings,title}}))}</div>
          <div className="ep-deck">{edit(settings.introduction||'',introduction=>update?.({settings:{...settings,introduction} as FaqSection['settings']}))}</div>
        </div>
        <div className="ep-art" aria-hidden="true">
          <svg viewBox="0 0 260 190" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path strokeDasharray="4 5" d="M0 123C60 157 85 89 34 99S6 182 147 135 269 61 228 69 245 126 260 93"/>
            <path d="M50 28v24m-12-12h24M210 141v28m-14-14h28M25 61v12m-6-6h12M222 24v16m-8-8h16"/>
          </svg>
          {privacy?<div className="ep-seal">
            <FiShield/><FiLock/><span><FiCheck/></span>
          </div>:<><div className="ep-paper"><Icon/><i/><i/></div><span><FiCheck/></span></>}
        </div>
      </div>
      {faq&&!editing&&<label className="ep-search"><FiSearch/><input type="search" aria-label="Search frequently asked questions" placeholder="Search questions and answers" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
      {!faq&&!contact&&<select className="ep-jump" aria-label="Jump to a topic" value="" onChange={e=>go(topics.current[e.target.value])}>
        <option value="" disabled>Jump to a topic</option>
        {items.map(item=><option value={item.id} key={item.id}>{plain(item.question)}</option>)}
      </select>}
      <div className="ep-layout">
        {!contact&&!faq&&<nav aria-label="On this page" className="ep-topics">
          <b>On this page</b>
          {items.map((item,i)=><button type="button" key={item.id} aria-current={current===item.id?'location':undefined} onClick={()=>{setCurrent(item.id);go(topics.current[item.id])}}>
            <span>{String(i+1).padStart(2,'0')}</span>{plain(item.question)}</button>)}
        </nav>}
        <div className="ep-entries">
          {visible.map((item,i)=>{
            const TopicIcon=privacyIcons[plain(item.question)] || FiKey;
            const open=expanded===item.id;
            const Symbol=contactIcons[contact&&items.length===6&&i>=4?i+1:i%contactIcons.length];
            const showSupport=/@|contact us at/i.test(plain(item.answer));
            return <article className="ep-entry" data-support={showSupport||undefined} key={item.id} ref={el=>{topics.current[item.id]=el;}} tabIndex={-1}>
              {privacy?<TopicIcon className="ep-symbol" aria-hidden/>:contact?<Symbol className="ep-symbol"/>:!faq&&<span className="ep-number" aria-hidden>{String(i+1).padStart(2,'0')}</span>}
              <div>
                {faq&&!editing?<button type="button" aria-expanded={open} className="ep-toggle" onClick={()=>setExpanded(open?null:item.id)}>
                  <BuilderHtmlContent html={item.question} tag="div"/>{open?<FiMinus/>:<FiPlus/>}</button>:
                  <div role="heading" aria-level={2} className="ep-heading">{edit(item.question,v=>change(item.id,'question',v))}</div>}
                {(!faq||open||editing)&&<>
                  <div className="ep-copy">{edit(item.answer,v=>change(item.id,'answer',v))}</div>
                  {showSupport&&<Contacts body={item.answer} preview={preview}/>}
                </>}
              </div>
            </article>;
          })}
          {!visible.length&&faq&&!editing&&<div role="status">No matching questions. <button type="button" onClick={()=>setQuery('')}>Show all questions</button></div>}
        </div>
      </div>
      <button type="button" className="ep-top" onClick={()=>go(root.current)}><FiArrowUp/>Back to top</button>
    </div>
  </section>;
}
