import {useState} from 'react';
import {FiChevronDown,FiChevronUp,FiEdit3,FiPlus,FiTrash2} from 'react-icons/fi';
import {useBuilderMediaOptional} from '../components/HomepageBuilder/media/BuilderMediaContext';
import {useWebsiteStoreOptional} from '../components/WebsiteBuilder/WebsiteStoreContext';
import {collectionPagePath} from '../utils/websiteStorefront';
import {useLibrary} from './useLibrary';
import {query,styles,emptyFacet,type Facet,type Style,type Tile} from './showcase';

function move<T>(items:T[],index:number,delta:number){
  const copy=items.slice();
  copy.splice(index+delta,0,...copy.splice(index,1));
  return copy;
}
export default function VariantEditor({items,save,storeId,slug,multiple=false}:{
  items:Facet[];save:(items:Facet[])=>void;storeId?:string;slug?:string;multiple?:boolean
}){
  const [expanded,expand]=useState(-1);
  const [option,editOption]=useState('');
  const media=useBuilderMediaOptional();
  const site=useWebsiteStoreOptional();
  const {current,error,retry}=useLibrary();
  const groups=current?.library.groups.filter(g=>!g.archived&&g.mode!=='local')||[];
  const path=collectionPagePath(slug||site?.store.storeSlug||'',!(slug||site?.store.storeSlug));
  return <div className={multiple?"blush-variants":"cs-v-editor"}>
    <style>{`.cs-v-editor{display:grid;gap:10px;font-size:13px;min-width:0}.cs-v-editor details{background:#fff;border:1px solid #ddd;border-radius:12px;padding:10px;min-width:0}.cs-v-editor summary{cursor:pointer;font-weight:600}.cs-v-editor label{display:block;margin:8px 0}.cs-v-editor :is(input:not([type=checkbox]),select){display:block;width:100%;box-sizing:border-box;padding:6px;border:1px solid #ddd;border-radius:6px;min-height:32px}.cs-v-editor button{border:1px solid #ddd;border-radius:6px;padding:5px 8px;background:white;color:#45334a;margin:3px 3px 3px 0}.cs-v-editor button:disabled{opacity:.4}.cs-v-editor hr{margin:10px 0}`}</style>
    {error?<p role="alert">{error} <button type="button" onClick={retry}>Retry</button></p>:!current?'Loading variants…':!groups.length?'Create a shared group in Manage Variants first.':null}
    {items.map((f,i)=>{
      const update=(patch:Partial<Facet>)=>save(items.map((item,j)=>j===i?{...item,...patch}:item));
      const group=groups.find(g=>g.id===f.groupId);
      const active=group?.options.filter(o=>!o.archived)||[];
      const tile=({id,label,color,image}:Tile)=>({id,label,color,image});
      const patch=(id:string,data:Partial<Tile>)=>update({options:f.options.map(o=>o.id===id?{...o,...data}:o)});
      const open=expanded===i;
      const shift=(n:number)=>{save(move(items,i,n));expand(i+n)};
      const controls=<>
        <label>Variant group<select value={f.groupId} onChange={e=>{
          const g=groups.find(g=>g.id===e.target.value);
          if(g)editOption('');
          if(g)update({title:'Shop by '+g.name,groupId:g.id,style:g.style||'Arch',options:g.options.filter(o=>!o.archived).map(tile)});
        }}><option value="" disabled>Choose a group</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        {f.groupId&&<>
          <label>Heading<input value={f.title} onChange={e=>update({title:e.target.value})}/></label>
          <label>Display<select value={f.style} onChange={e=>update({style:e.target.value as Style})}>{styles.map(s=><option key={s}>{s}</option>)}</select></label>
          <label><input type="checkbox" checked={f.hide} onChange={e=>update({hide:e.target.checked})}/> Hide unavailable options</label>
          {group&&<button type="button" onClick={()=>update({options:active.map(tile),style:group.style||'Arch'})}>Reset to library defaults</button>}
          {f.options.map((o,j)=>{
            const groupPhoto=active.find(x=>x.id===o.id)?.image;
            const tools=<>
              {f.style==='Swatches'?<input type="color" aria-label={o.label} value={o.color||'#efb5bc'} onChange={e=>patch(o.id,{color:e.target.value})}/>:<>
                {o.image&&<img src={o.image} alt={o.label} style={{width:56,height:56,borderRadius:8,objectFit:'cover'}}/>}
                {media&&storeId&&<button type="button" onClick={()=>media.openMediaPicker({storeId,title:'Choose photo',assetKey:'variant-'+o.id,onSelect:image=>patch(o.id,{image})})}>{o.image?'Replace photo':'Upload or choose photo'}</button>}
                {groupPhoto&&groupPhoto!==o.image&&<button type="button" onClick={()=>patch(o.id,{image:groupPhoto})}>Use group photo</button>}
                {o.image&&<button type="button" onClick={()=>patch(o.id,{image:undefined})}>Remove photo</button>}
                <details key={o.image||'no-photo'}><summary>{o.image?'Edit link':'Use link'}</summary>
                  <input aria-label={'Image for '+o.label} placeholder="https://…" defaultValue={o.image||''} onBlur={e=>{const image=e.target.value.trim();if(image!==o.image&&(!image||/^https:\/\//i.test(image)))patch(o.id,{image});else e.target.value=o.image||''}}/>
                </details>
              </>}
              <label>Collection link<input readOnly onFocus={e=>e.target.select()} value={path+query(new Map([[f.groupId,o.id]]))}/></label>
            </>;
            if(multiple)return <div key={o.id}>
              <div className="blush-row">
                <label className="blush-name"><input type="checkbox" checked onChange={()=>update({options:f.options.filter(x=>x.id!==o.id)})}/>{o.label}</label>
                <button type="button" className="btn-icon" aria-label={'Move '+o.label+' up'} disabled={!j} onClick={()=>update({options:move(f.options,j,-1)})}><FiChevronUp/></button>
                <button type="button" className="btn-icon" aria-label={'Move '+o.label+' down'} disabled={j===f.options.length-1} onClick={()=>update({options:move(f.options,j,1)})}><FiChevronDown/></button>
                <button type="button" className="btn-icon" aria-expanded={option===o.id} aria-label={'Edit '+o.label} onClick={()=>editOption(option===o.id?'':o.id)}><FiEdit3/></button>
              </div>
              {current&&!active.some(x=>x.id===o.id)&&<small>Removed from library</small>}
              {option===o.id&&<div className="blush-option">{tools}</div>}
            </div>;
            return <div key={o.id}><hr/>
            <label><input type="checkbox" checked onChange={()=>update({options:f.options.filter(x=>x.id!==o.id)})}/> {o.label}</label>
            {current&&!active.some(x=>x.id===o.id)&&<small>Removed from library. Uncheck to remove here.</small>}
            <button type="button" disabled={!j} onClick={()=>update({options:move(f.options,j,-1)})}>Up</button>
            <button type="button" disabled={j===f.options.length-1} onClick={()=>update({options:move(f.options,j,1)})}>Down</button>
            {tools}
          </div>})}
          {active.filter(o=>!f.options.some(x=>x.id===o.id)).map(o=><label key={o.id}><input type="checkbox" checked={false} onChange={()=>update({options:[...f.options,tile(o)]})}/> {o.label}</label>)}
        </>}
      </>;
      if(!multiple)return <details key={i} open><summary>{f.title||'Shop by Variant'}</summary>{controls}</details>;
      return <div key={i}>
        <button type="button" className="blush-page" aria-expanded={open} onClick={()=>{expand(open?-1:i);editOption('')}}>
          <span className="blush-name">{f.title||'Shop by Variant'}</span>
          <span className="blush-state">{f.options.length}</span>{open?<FiChevronUp/>:<FiChevronDown/>}
        </button>
        {open&&<div className="blush-config" key={f.groupId}>
          {controls}
          <div className="blush-row">
            <button type="button" className="blush-remove" onClick={()=>{
              if(f.groupId&&!window.confirm('Remove this section from the homepage?'))return;
              save(items.filter((_,j)=>i!==j));expand(-1);
            }}><FiTrash2/> Remove</button>
            <button type="button" className="btn-icon" aria-label="Move section up" disabled={!i} onClick={()=>shift(-1)}><FiChevronUp/></button>
            <button type="button" className="btn-icon" aria-label="Move section down" disabled={i===items.length-1} onClick={()=>shift(1)}><FiChevronDown/></button>
          </div>
        </div>}
      </div>
    })}
    {multiple&&<button type="button" className="btn-secondary" onClick={()=>{
      const blank=items.findIndex(item=>!item.groupId);
      expand(blank<0?items.length:blank);editOption('');
      if(blank<0)save([...items,emptyFacet()]);
    }}><FiPlus/> Shop by Variant</button>}
  </div>
}
