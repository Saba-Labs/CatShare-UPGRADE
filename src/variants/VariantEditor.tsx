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
  const media=useBuilderMediaOptional();
  const site=useWebsiteStoreOptional();
  const {current,error,retry}=useLibrary();
  const groups=current?.library.groups.filter(g=>!g.archived&&g.mode!=='local')||[];
  const path=collectionPagePath(slug||site?.store.storeSlug||'',!(slug||site?.store.storeSlug));
  return <div className="cs-v-editor">
    <style>{`.cs-v-editor{display:grid;gap:10px;font-size:13px;min-width:0}.cs-v-editor details{background:#fff;border:1px solid #ddd;border-radius:12px;padding:10px;min-width:0}.cs-v-editor summary{cursor:pointer;font-weight:600}.cs-v-editor label{display:block;margin:8px 0}.cs-v-editor :is(input:not([type=checkbox]),select){display:block;width:100%;box-sizing:border-box;padding:6px;border:1px solid #ddd;border-radius:6px;min-height:32px}.cs-v-editor button{border:1px solid #ddd;border-radius:6px;padding:5px 8px;background:white;color:#45334a;margin:3px 3px 3px 0}.cs-v-editor button:disabled{opacity:.4}.cs-v-editor hr{margin:10px 0}`}</style>
    {error?<p role="alert">{error} <button type="button" onClick={retry}>Retry</button></p>:!current?'Loading variants…':!groups.length?'Create a shared group in Manage Variants first.':null}
    {items.map((f,i)=>{
      const update=(patch:Partial<Facet>)=>save(items.map((item,j)=>j===i?{...item,...patch}:item));
      const group=groups.find(g=>g.id===f.groupId);
      const active=group?.options.filter(o=>!o.archived)||[];
      const tile=({id,label,color,image}:Tile)=>({id,label,color,image});
      const patch=(id:string,data:Partial<Tile>)=>update({options:f.options.map(o=>o.id===id?{...o,...data}:o)});
      return <details key={i} open={!multiple||!f.groupId}>
        <summary>{f.title||'Shop by Variant'}</summary>
        <label>Variant group<select value={f.groupId} onChange={e=>{
          const g=groups.find(g=>g.id===e.target.value);
          if(g)update({title:'Shop by '+g.name,groupId:g.id,style:g.style||'Arch',options:g.options.filter(o=>!o.archived).map(tile)});
        }}><option value="" disabled>Choose a group</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        {f.groupId&&<>
          <label>Heading<input value={f.title} onChange={e=>update({title:e.target.value})}/></label>
          <label>Display<select value={f.style} onChange={e=>update({style:e.target.value as Style})}>{styles.map(s=><option key={s}>{s}</option>)}</select></label>
          <label><input type="checkbox" checked={f.hide} onChange={e=>update({hide:e.target.checked})}/> Hide unavailable options</label>
          {group&&<button type="button" onClick={()=>update({options:active.map(tile),style:group.style||'Arch'})}>Reset to library defaults</button>}
          {f.options.map((o,j)=><div key={o.id}><hr/>
            <label><input type="checkbox" checked onChange={()=>update({options:f.options.filter(x=>x.id!==o.id)})}/> {o.label}</label>
            {current&&!active.some(x=>x.id===o.id)&&<small>Removed from library. Uncheck to remove here.</small>}
            <button type="button" disabled={!j} onClick={()=>update({options:move(f.options,j,-1)})}>Up</button>
            <button type="button" disabled={j===f.options.length-1} onClick={()=>update({options:move(f.options,j,1)})}>Down</button>
            {f.style==='Swatches'?<input type="color" aria-label={o.label} value={o.color||'#efb5bc'} onChange={e=>patch(o.id,{color:e.target.value})}/>:<>
              {media&&storeId&&<button type="button" onClick={()=>media.openMediaPicker({storeId,title:'Choose photo',assetKey:'variant-'+o.id,onSelect:image=>patch(o.id,{image})})}>Photo</button>}
              <input aria-label={'Image for '+o.label} placeholder="https://… (optional)" defaultValue={o.image} key={o.image} onBlur={e=>{const image=e.target.value.trim();if(!image||/^https:\/\//i.test(image))patch(o.id,{image});else e.target.value=o.image||''}}/>
            </>}
            <label>Collection link<input readOnly onFocus={e=>e.target.select()} value={path+query(new Map([[f.groupId,o.id]]))}/></label>
          </div>)}
          {active.filter(o=>!f.options.some(x=>x.id===o.id)).map(o=><label key={o.id}><input type="checkbox" checked={false} onChange={()=>update({options:[...f.options,tile(o)]})}/> {o.label}</label>)}
        </>}
        {multiple&&<div><hr/><button type="button" disabled={!i} onClick={()=>save(move(items,i,-1))}>Move up</button><button type="button" disabled={i===items.length-1} onClick={()=>save(move(items,i,1))}>Move down</button><button type="button" onClick={()=>save(items.filter((_,j)=>i!==j))}>Remove section</button></div>}
      </details>
    })}
    {multiple&&<button type="button" onClick={()=>save([...items,emptyFacet()])}>+ Shop by Variant</button>}
  </div>
}
