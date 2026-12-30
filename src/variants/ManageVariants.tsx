import {styles,type Style} from './showcase';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {FiArrowLeft, FiPlus, FiLayers, FiEdit2} from 'react-icons/fi';
import {useSubscription} from '../context/SubscriptionContext';
import {useAuth} from '../context/AuthContext';
import {useLibrary} from './useLibrary';
import {type Library,type Definition,type Template,type Mode,checkValues,key,modes,splitValues,uid} from './model';
import './variants.css';

export default function ManageVariants(){
  const {loading,isPro}=useSubscription();
  const owner=useAuth().user?.uid;
  return <main className="vl vl-page"><div className="vl-wrap">
    <Link to="/"><FiArrowLeft/> Products</Link>
    <h1>Manage Variants</h1>
    {loading?'Checking plan…':isPro?<LibraryEditor key={owner}/>:<Link to="/settings/pro">Manage variants with CatShare Pro</Link>}
  </div></main>;
}

function LibraryEditor(){
  const {current,error,save,retry}=useLibrary();
  const [tab,switchTab]=useState<'groups'|'templates'>('groups');
  const [draft,edit]=useState<Definition|Template|null>(null);
  const [values,enter]=useState('');
  const [busy,wait]=useState(false);
  const [message,notify]=useState('');
  const [query,search]=useState('');
  const [archived,showArchive]=useState(false);
  const [failed,fail]=useState('');
  if(!current)return error?<button onClick={retry}>{error} Retry</button>:<p>Loading groups…</p>;
  const {groups,templates}=current.library;
  const active=groups.filter(g=>!g.archived);
  const list=tab==='groups'?groups.filter(g=>!!g.archived===archived):templates;
  const label=tab==='groups'?'group':'template';
  const rows=list.filter(g=>key(g.name).includes(key(query)));
  function open(d:typeof draft){edit(d);enter('');fail('');notify('')}
  async function commit(next:Library){
    wait(true);
    try{await save(next); open(null);notify('Saved successfully.');}
    catch(e){fail((e as Error).message)}
    finally{wait(false)}
  }
  function submit(){
    if(!draft)return;
    try{
      const name=draft.name.trim();
      if(!name)throw Error('Enter a name.');
      if((tab==='groups'?groups:templates).some(g=>g.id!==draft.id&&key(g.name)===key(name)))throw Error('This name is already used. Check archived groups too.');
      if('options' in draft){
        if(draft.options.some(o=>o.image&&!/^https:\/\//i.test(o.image)))throw Error('Use HTTPS photo links.');
        const options=draft.mode==='local'?[]:[...draft.options.map(o=>({...o,label:o.label.trim()})),...splitValues(values).map(label=>({label,id:uid(),archived:false}))];
        if(options.some(o=>!o.label))throw Error('Enter a label or retire the option.');
        checkValues(options.map(o=>o.label));
        if(draft.mode!=='local'&&!options.some(o=>!o.archived))throw Error('Add at least one option.');
        const item={...draft,name,options};
        void commit({groups:groups.some(g=>g.id===item.id)?groups.map(g=>g.id===item.id?item:g):[...groups,item],templates});
      }else{
        if(!draft.ids.length||draft.ids.length>6||draft.ids.some(id=>!active.some(g=>g.id===id)))throw Error('Choose one to six active groups.');
        const item={...draft,name};
        void commit({groups,templates:templates.some(t=>t.id===item.id)?templates.map(t=>t.id===item.id?item:t):[...templates,item]});
      }
    }catch(e){fail((e as Error).message)}
  }
  return <>
    <p>Reuse sizes and colours across products. Keep each design’s prints inside that product.</p>
    {current.backup&&<div className="vl-alert" role="status">
      A cloud library already exists. Your earlier device copy is separate.
      <button type="button" onClick={()=>{
        const url=URL.createObjectURL(new Blob([JSON.stringify(current.backup,null,2)],{type:'application/json'}));
        const link=document.createElement('a');
        link.href=url;link.download='CatShare-device-variants.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1500);
      }}>Download device copy</button>
    </div>}
    <fieldset disabled={busy}>
      {!draft?<><div className="vl-row">
        {(['groups','templates'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{switchTab(t);search('');open(null)}}>{t==='groups'?'Groups':'Templates'} · {t==='groups'?active.length:templates.length}</button>)}
        <button className="vl-primary" onClick={()=>open(tab==='groups'?{id:uid(),name:'',mode:'shared',options:[]}:{id:uid(),name:'',ids:[]})}><FiPlus/>New {label}</button>
      </div>
      <div className="vl-row"><input className="vl-grow" placeholder={'Search '+tab} aria-label={'Search '+tab} value={query} onChange={e=>search(e.target.value)}/>
      {tab==='groups'&&<button onClick={()=>showArchive(!archived)}>{archived?'Active groups':'Archived'}</button>}</div>
      <p role="status">{message}</p>
      {!rows.length&&<div className="vl-box">{query||archived?'No matches.':tab==='groups'?'Start with Age, Colour or Print.':'Create a template such as Baby Jabla with Age, Colour and Print.'}</div>}
      {rows.map(g=><div className="vl-box" key={g.id}>
        <div className="vl-row"><FiLayers/><strong className="vl-grow">{g.name}</strong>
          <button onClick={()=>open(g)}><FiEdit2/>Edit</button>
          {'options' in g?<button onClick={()=>{
            if(!archived&&templates.some(t=>t.ids.includes(g.id)))return fail('Remove this group from its templates before archiving.');
            void commit({groups:groups.map(x=>x.id===g.id?{...x,archived:!archived}:x),templates});
          }}>{archived?'Restore':'Archive'}</button>:<button onClick={()=>{if(confirm('Remove this template? Existing products will stay unchanged.'))void commit({groups,templates:templates.filter(t=>t.id!==g.id)})}}>Delete</button>}
        </div>
        {'options' in g?<p>{modes[g.mode]} · {g.mode==='local'?'Values entered per product':g.options.filter(o=>!o.archived).map(o=>o.label).join('  ·  ')}</p>:<p>{g.ids.map(id=>groups.find(x=>x.id===id)?.name).join(' + ')}</p>}
      </div>)}</>:<div className="vl-box">
        <label>{label==='group'?'Group':'Template'} name<input autoFocus value={draft.name} maxLength={48} placeholder={label==='group'?'e.g. Age':'e.g. Baby Jabla'} onChange={e=>edit({...draft,name:e.target.value})}/></label>
        {'options' in draft?<>
          <label>Options<select value={draft.mode} disabled={groups.some(g=>g.id===draft.id)} onChange={e=>edit({...draft,mode:e.target.value as Mode})}>
            {Object.entries(modes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select></label>
          <p>{draft.mode==='local'?'Only the group name is shared. Enter prints or designs in each product.':draft.mode==='shared'?'Pick from a fixed list when editing a product.':'Pick shared values and add extras just for one product.'}</p>
          {draft.mode!=='local'&&<>
            <label>Shop by display<select value={draft.style||'Arch'} onChange={e=>edit({...draft,style:e.target.value as Style})}>{styles.map(s=><option key={s}>{s}</option>)}</select></label>
            {draft.options.map(o=><div className="vl-row" key={o.id}><input className="vl-grow" aria-label="Option name" maxLength={64} value={o.label} onChange={e=>edit({...draft,options:draft.options.map(x=>x.id===o.id?{...x,label:e.target.value}:x)})}/>
            {draft.style==='Swatches'?<input type="color" aria-label={'Colour for '+o.label} value={o.color||'#efb5bc'} onChange={e=>edit({...draft,options:draft.options.map(x=>x.id===o.id?{...x,color:e.target.value}:x)})}/>:<input className="vl-grow" aria-label={'Photo for '+o.label} placeholder="https://… (optional)" maxLength={2048} value={o.image||''} onChange={e=>edit({...draft,options:draft.options.map(x=>x.id===o.id?{...x,image:e.target.value}:x)})}/>}
            <button onClick={()=>edit({...draft,options:draft.options.map(x=>x.id===o.id?{...x,archived:!o.archived}:x)})}>{o.archived?'Restore':'Retire'}</button></div>)}
            <label>Add values, separated by commas or lines<textarea rows={3} value={values} onChange={e=>enter(e.target.value)} placeholder="0–3 Months, 3–6 Months, 6–12 Months"/></label>
          </>}
          <p>Changes apply to future selections. Existing product labels and stock links stay intact.</p>
        </>:<>
          <p>Select groups in the order customers should see them.</p>
          {!active.length&&<p>Create your groups first.</p>}
          {active.map(g=><label className="vl-check" key={g.id}><input type="checkbox" checked={draft.ids.includes(g.id)} onChange={e=>edit({...draft,ids:e.target.checked?[...draft.ids,g.id]:draft.ids.filter(id=>id!==g.id)})}/>{g.name} · {modes[g.mode]}</label>)}
          <p>{draft.ids.map(id=>groups.find(g=>g.id===id)?.name).join(' → ')}</p>
        </>}
        <div className="vl-row"><button onClick={()=>open(null)}>Cancel</button><button className="vl-primary" onClick={submit}>{busy?'Saving…':'Save '+label}</button></div>
      </div>}
      {failed&&<p role="alert" className="vl-alert">{failed} <button onClick={()=>{if(!draft||confirm('Discard unsaved changes and reload?')){open(null);retry()}}}>Reload</button></p>}
    </fieldset>
  </>;
}
