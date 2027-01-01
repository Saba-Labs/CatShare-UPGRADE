import {useState} from 'react';
import {Link} from 'react-router-dom';
import {useSubscription} from '../context/SubscriptionContext';
import type {ProductVariantGroup as Group} from '../utils/productVariants';
import {applyGroups,key,modes,type Definition} from './model';
import {useLibrary} from './useLibrary';
import './variants.css';

type Props={groups:Group[];apply:(groups:Group[])=>void};
export default function LibraryPicker(props:Props){
  const {isPro}=useSubscription();
  const [open,toggle]=useState(false);
  if(!isPro)return null;
  return <div className="vl">
    <div className="vl-row">
      <button type="button" className="vl-primary" aria-expanded={open} onClick={()=>toggle(!open)}>{open?'Close library':'+ Group or template'}</button>
      <Link to="/manage-variants" target="_blank" rel="noopener">Manage Variants</Link>
    </div>
    {open&&<Picker {...props} apply={next=>{props.apply(next);toggle(false)}}/>}
  </div>
}
function Picker({groups,apply}:Props){
  const {current,error,retry}=useLibrary();
  const [ids,set]=useState<string[]>([]);
  const [choices,select]=useState<Record<string,string[]>>({});
  const [custom,enter]=useState<Record<string,string>>({});
  const [message,notify]=useState('');
  const [query,search]=useState('');
  if(!current)return <p>{error||'Loading groups…'}{error&&<button type="button" onClick={retry}>Retry</button>}</p>;
  const active=current.library.groups.filter(g=>!g.archived);
  const selected=ids.map(id=>active.find(g=>g.id===id)).filter((g):g is Definition=>!!g);
  function add(){
    try{
      const next=applyGroups(groups,selected,choices,custom);
      if(groups.length && next.length>groups.length && groups.some(g=>g.options.some(Boolean)) &&
        !confirm('Adding a group creates new combinations. Existing stock and prices cannot be assigned to the new combinations automatically. Continue?'))return;
      apply(next);
    }catch(e){notify((e as Error).message)}
  }
  return <div className="vl-box">
    <div className="vl-row"><strong className="vl-grow">Variant library</strong><button type="button" onClick={retry}>Refresh</button></div>
    {!active.length&&<p>Create groups in Manage Variants, then refresh here.</p>}
    {current.library.templates.length>0&&<select aria-label="Use template" value="" onChange={e=>{const t=current.library.templates.find(t=>t.id===e.target.value);if(t)set(t.ids)}}>
      <option value="">Use a template…</option>
      {current.library.templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select>}
    {active.length>6&&<input placeholder="Find a group" value={query} onChange={e=>search(e.target.value)}/>}
    <div className="vl-row">{active.filter(g=>key(g.name).includes(key(query))).map(g=>
      <button type="button" aria-pressed={ids.includes(g.id)} key={g.id} onClick={()=>set(ids.includes(g.id)?ids.filter(id=>id!==g.id):[...ids,g.id])}>{g.name}</button>)}</div>
    {selected.map(g=>{
      const old=groups.find(x=>x.libraryId===g.id||key(x.name)===key(g.name));
      const values=choices[g.id]||[];
      return <section key={g.id}>
        <strong>{g.name}</strong> · {modes[g.mode]}
        {old&&<p>Existing values stay in place. Choose matching labels to link them.</p>}
        {g.mode!=='local'&&<div className="vl-options">{g.options.filter(o=>!o.archived).map(o=>
          <label className="vl-check" key={o.id}><input type="checkbox" checked={values.includes(o.id)} onChange={e=>select({...choices,[g.id]:e.target.checked?[...values,o.id]:values.filter(x=>x!==o.id)})}/>{o.label}</label>)}</div>}
        {g.mode!=='shared'&&<label>Only for this product<textarea rows={2} placeholder="Separate values with commas" value={custom[g.id]||''} onChange={e=>enter({...custom,[g.id]:e.target.value})}/></label>}
      </section>
    })}
    {message&&<p role="alert" className="vl-alert">{message}</p>}
    {!!selected.length&&<button type="button" className="vl-primary" onClick={add}>Apply to product</button>}
  </div>
}
