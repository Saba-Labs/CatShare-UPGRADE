import {previewPhoto,uploadOptions,type PhotoCache} from './optionPhotos';
import {uploadProductImageToR2} from '../services/r2Upload';
import {styles,type Style} from './showcase';
import {useState,useEffect,useRef,type ReactNode} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {FiArrowLeft,FiPlus,FiLayers,FiEdit2,FiTrash2,FiArchive,FiRotateCcw,FiX,FiInfo,FiSearch,FiImage} from 'react-icons/fi';
import {MdOutlineHome} from 'react-icons/md';
import PopupLayer from '../components/PopupLayer';
import {useSubscription} from '../context/SubscriptionContext';
import {useAuth} from '../context/AuthContext';
import {useLibrary} from './useLibrary';
import {type Library,type Definition,type Template,type Mode,checkValues,key,modes,splitValues,uid} from './model';

const input='w-full min-w-0 px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-normal text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const primary='bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2';
const icon='p-2 rounded-lg shrink-0 transition-colors disabled:opacity-40';
const field='block space-y-1.5 text-sm font-semibold text-gray-900';
function tile(name:string){
  let hue=0;
  for(const ch of name)hue=(hue*31+ch.charCodeAt(0))%360;
  return {background:'linear-gradient(135deg, hsl('+hue+' 65% 58%), hsl('+hue+' 60% 36%))'};
}

function Page({children,counts,action}:{children:ReactNode;counts?:string;action?:ReactNode}){
  const navigate=useNavigate();
  return <main className="h-[100dvh] min-h-0 bg-[#f5f7fb] flex flex-col text-left text-gray-900">
    <div className="h-[40px] bg-black shrink-0 lg:hidden"/>
    <header className="flex shrink-0 h-14 lg:h-20 items-center gap-3 justify-between px-4 lg:px-8 bg-white border-b border-[#e5eaf2]">
      <button className="lg:hidden p-2" aria-label="Go back" onClick={()=>window.history.length>1?navigate(-1):navigate('/')}><FiArrowLeft size={20}/></button>
      <div><h1 className="text-xl lg:text-[22px] font-bold text-[#18243a] tracking-[-0.03em]">Manage Variants</h1>
        <p className="hidden lg:block text-xs text-[#78869a]">{counts}</p>
      </div>
      <Link className="lg:hidden p-1 text-gray-600" aria-label="Go to Home" to="/"><MdOutlineHome size={24}/></Link>
      {action}
    </header>
    <div className="flex-1 overflow-auto"><div className="w-full max-w-[1200px] mx-auto px-4 py-5 lg:px-8 lg:py-8 pb-24">{children}</div></div>
  </main>
}

function Sheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=ref.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>('[data-name]')?.focus();
    return ()=>node.close();
  },[]);
  return <PopupLayer>
    <dialog aria-label={title} ref={ref} onCancel={event=>{event.preventDefault();close()}}
      className="fixed inset-0 m-auto mb-0 lg:mb-auto p-0 w-full max-w-full lg:max-w-md max-h-[92dvh] rounded-t-2xl lg:rounded-2xl shadow-2xl bg-white text-left text-gray-900 backdrop:bg-black/40 backdrop:backdrop-blur-sm">
      <div className="flex flex-col max-h-[92dvh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200"><h2 className="text-lg font-bold">{title}</h2>
          <button className={icon+' text-gray-500 hover:bg-gray-100'} aria-label="Close" onClick={close}><FiX size={19}/></button>
        </div>
        {children}
      </div>
    </dialog>
  </PopupLayer>;
}

function Help({children}:{children:ReactNode}){
  const [shown,set]=useState(false);
  return <div className="text-sm">
    <button type="button" className="flex gap-2 items-center text-blue-600 font-medium py-1" aria-expanded={shown} onClick={()=>set(!shown)}>
      <FiInfo/>{shown?'Hide tips':'How it works'}
    </button>
    {shown&&<div className="mt-2 bg-blue-50 rounded-lg p-3 text-xs leading-relaxed text-gray-700">{children}</div>}
  </div>;
}

export default function ManageVariants(){
  const {loading,isPro}=useSubscription();
  const owner=useAuth().user?.uid;
  if(loading||!isPro)return <Page>{loading?'Checking plan…':<Link className="text-blue-600" to="/settings/pro">Manage variants with CatShare Pro</Link>}</Page>;
  return <LibraryEditor key={owner}/>;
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
  const uploads=useRef<PhotoCache>(new Map());
  const [preparing,prepare]=useState(false);
  const [remove,setRemove]=useState<Template|null>(null);
  if(!current)return <Page>{error?<button onClick={retry}>{error} Retry</button>:<p>Loading groups…</p>}</Page>;
  const {groups,templates}=current.library;
  const active=groups.filter(g=>!g.archived);
  const list=tab==='groups'?groups.filter(g=>!!g.archived===archived):templates;
  const label=tab==='groups'?'group':'template';
  const rows=list.filter(g=>{
    const terms='options' in g?g.options.filter(o=>!o.archived).map(o=>o.label):g.ids.map(id=>groups.find(x=>x.id===id)?.name||'');
    return [g.name,...terms].some(value=>key(value).includes(key(query)));
  });
  function open(d:typeof draft){uploads.current.clear();edit(d);setRemove(null);enter('');fail('');notify('')}
  async function commit(next:Library){
    if(busy)return;
    fail('');notify('');wait(true);
    try{
      if(draft&&'options' in draft){
        const group=next.groups.find(g=>g.id===draft.id)!;
        const ready=await uploadOptions(group,uploads.current,uploadProductImageToR2);
        next={...next,groups:next.groups.map(g=>g.id===ready.id?ready:g)};
      }
      await save(next); if(draft){search('');if(!existing)showArchive(false)} open(null);notify('Saved successfully.');}
    catch(e){fail((e as Error).message)}
    finally{wait(false)}
  }
  function submit(){
    if(!draft||preparing||busy)return;
    try{
      const name=draft.name.trim();
      if(!name)throw Error('Enter a name.');
      if((tab==='groups'?groups:templates).some(g=>g.id!==draft.id&&key(g.name)===key(name)))throw Error('This name is already used. Check archived groups too.');
      if('options' in draft){
        const options=draft.mode==='local'?[]:[...draft.options.map(o=>({...o,label:o.label.trim()})),...splitValues(values).map(label=>({label,id:uid(),archived:false}))];
        if(options.some(o=>!o.label))throw Error('Enter a name for every option.');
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
  const existing=!!draft&&list.some(g=>g.id===draft.id);
  const add=()=>open(tab==='groups'?{id:uid(),name:'',mode:'shared',options:[]}:{id:uid(),name:'',ids:[]});
  const close=()=>{if(!busy&&!preparing)open(null)};
  const reload=()=>{if(!draft||confirm('Discard unsaved changes and reload?')){open(null);retry()}};
  const alert=failed&&<div role="alert" className="p-3 text-sm bg-red-50 text-red-700 rounded-lg">{failed}
    {/reload/i.test(failed)&&<button className="ml-2 underline" onClick={reload}>Reload</button>}
  </div>;
  function archive(group:Definition){
    if(!archived&&templates.some(t=>t.ids.includes(group.id))){
      notify('');fail('Remove this group from its templates before archiving.');return;
    }
    void commit({groups:groups.map(g=>g.id===group.id?{...g,archived:!archived}:g),templates});
  }
  const create=<><FiPlus size={18}/>New {label}</>;
  return <Page counts={active.length+(active.length===1?' active group · ':' active groups · ')+templates.length+(templates.length===1?' template':' templates')}
    action={<button disabled={busy} onClick={add} className="hidden lg:flex bg-[#18243a] hover:bg-[#223357] text-white px-5 py-2.5 rounded-lg text-sm font-semibold items-center gap-2">{create}</button>}>
    {current.backup&&<div className="mb-4 rounded-lg bg-amber-50 text-sm p-3" role="status">
      A cloud library already exists. Your earlier device copy is separate.
      <button className="ml-2 underline" type="button" onClick={()=>{
        const url=URL.createObjectURL(new Blob([JSON.stringify(current.backup,null,2)],{type:'application/json'}));
        const link=document.createElement('a');
        link.href=url;link.download='CatShare-device-variants.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1500);
      }}>Download device copy</button>
    </div>}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex gap-1 bg-white rounded-lg border border-gray-200 p-1">
          {(['groups','templates'] as const).map(t=><button key={t} aria-pressed={tab===t}
            onClick={()=>{switchTab(t);showArchive(false);search('');open(null)}}
            className={'rounded-md text-sm font-semibold py-2 px-2 sm:px-4 '+(t===tab?'bg-blue-50 text-blue-700':'text-gray-500 hover:bg-gray-50')}>
            {t==='groups'?'Groups':'Templates'}
          </button>)}
        </div>
        <div className="lg:hidden"><button className={primary+' !px-2'} onClick={add}>{create}</button></div>
        <div className="w-full lg:w-auto flex items-center gap-2">
          <label className="flex-1 relative lg:w-72">
            <FiSearch className="absolute left-3 top-3 text-gray-400"/>
            <input type="search" aria-label={'Search '+tab} className={input+' !pl-9'} placeholder={tab==='groups'?'Find group or option':'Find template or group'} value={query} onChange={e=>search(e.target.value)}/>
          </label>
          {tab==='groups'&&<button aria-pressed={archived} className={'flex gap-2 items-center border px-3 py-2.5 rounded-lg text-sm '+(archived?'bg-blue-50 border-blue-300 text-blue-700':'bg-white border-gray-200 text-gray-600')}
            onClick={()=>{showArchive(!archived);search('');open(null)}}><FiArchive/>Archived</button>}
        </div>
      </div>
      <div className="flex justify-between items-center gap-2">
        <span className="text-sm font-medium text-gray-600 lg:text-[#78869a] lg:text-xs lg:uppercase lg:tracking-[.1em] lg:font-bold">
          {rows.length} {archived?'archived ':''}{rows.length===1?label:tab}
        </span>
        <span role="status" className="text-xs text-green-700">{busy?'Saving…':message}</span>
      </div>
      {!draft&&!remove&&alert}
      {!rows.length&&<div className="text-center py-16 px-4 bg-white border border-dashed border-gray-300 rounded-2xl">
        <FiLayers size={32} className="mx-auto mb-3 text-gray-400"/>
        <p className="font-semibold">{query?'No matches':archived?'No archived groups':'No '+tab+' yet'}</p>
        {query?<button className="text-blue-600 mt-3" onClick={()=>search('')}>Clear search</button>:!archived&&<>
          <p className="text-gray-500 text-sm mt-1 mb-4">{tab==='groups'?'Start with Age, Colour or Print.':'Combine groups to reuse them on similar products.'}</p>
          <button className={primary} onClick={add}>{create}</button>
        </>}
      </div>}
      <div className="space-y-3">
        {rows.map(g=>{
          const values='options' in g?g.options.filter(o=>!o.archived).map(o=>o.label):g.ids.map(id=>groups.find(x=>x.id===id)?.name||'Unavailable');
          const action='options' in g?archived?'Restore':'Archive':'Delete';
          return <div key={g.id} className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 rounded-xl border bg-white transition-all lg:px-5 lg:py-3.5 border-gray-200 shadow-sm hover:shadow-md hover:border-gray-300">
            <button onClick={()=>open(g)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
              <span aria-hidden className="w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 shrink-0 rounded-xl border border-black/5 shadow-sm flex items-center justify-center text-xl font-bold text-white" style={tile(g.name)}>{Array.from(g.name)[0]?.toUpperCase()}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm lg:text-[15px] font-semibold">{g.name}</span>
                <span className="block truncate text-xs text-gray-500 mt-0.5">
                  {'options' in g?modes[g.mode]+(g.mode==='local'?'':' · '+values.length+(values.length===1?' option':' options')):values.length+(values.length===1?' group':' groups')}
                </span>
                {!!values.length&&<span className="block text-xs text-gray-500 truncate mt-1">{values.join(' · ')}</span>}
              </span>
            </button>
            <button className={icon+' bg-blue-50 text-blue-600 hover:bg-blue-100'} title="Edit" aria-label={'Edit '+g.name} onClick={()=>open(g)}><FiEdit2 size={17}/></button>
            <button className={icon+(archived?' bg-green-50 text-green-700':' bg-red-50 text-red-600 hover:bg-red-100')} title={action} aria-label={action+' '+g.name}
              onClick={()=>{open(null);if('options' in g)archive(g);else setRemove(g)}}>
              {'options' in g?archived?<FiRotateCcw size={17}/>:<FiArchive size={17}/>:<FiTrash2 size={17}/>}
            </button>
          </div>
        })}
      </div>
    </fieldset>
    {remove&&<Sheet title="Delete template?" close={close}>
      <div className="p-5 space-y-3"><p>Remove “{remove.name}”? Your products and groups will stay unchanged.</p>{alert}
        <div className="flex justify-end gap-3"><button disabled={busy} onClick={close}>Cancel</button>
        <button disabled={busy} className={primary+' !bg-red-600'} onClick={()=>void commit({groups,templates:templates.filter(t=>t.id!==remove.id)})}>Delete</button></div>
      </div>
    </Sheet>}
    {draft&&<Sheet title={(existing?'Edit ':'New ')+label} close={close}>
      <div className="overflow-y-auto min-h-0">
        <fieldset disabled={busy||preparing} className="p-5 space-y-4 min-w-0">
          <label className={field}><span>{tab==='groups'?'Group':'Template'} name</span>
            <input data-name className={input} maxLength={48} placeholder={tab==='groups'?'e.g. Age':'e.g. Baby Jabla'} value={draft.name} onChange={e=>edit({...draft,name:e.target.value})}/>
          </label>
          {'options' in draft?<GroupFields draft={draft} existing={existing} edit={edit} values={values} enter={enter} prepare={prepare}/>:<>
            <div className="text-sm font-semibold">Groups · {draft.ids.length}/6</div>
            {!active.length&&<p className="text-sm text-gray-500">Create a group first.</p>}
            {active.map(g=>{
              const index=draft.ids.indexOf(g.id);
              return <label key={g.id} className="flex items-center gap-3 rounded-lg p-3 border border-gray-200 text-sm cursor-pointer">
                <input className="w-4 h-4 accent-blue-600" type="checkbox" checked={index>=0} disabled={index<0&&draft.ids.length>=6}
                  onChange={e=>edit({...draft,ids:e.target.checked?[...draft.ids,g.id]:draft.ids.filter(id=>id!==g.id)})}/>
                <span className="flex-1 truncate">{g.name}</span>{index>=0&&<span className="text-blue-600">{index+1}</span>}
              </label>
            })}
            <Help>Select up to six groups in the order shoppers should see them. Uncheck and select again to move a group to the end.</Help>
          </>}
        </fieldset>
      </div>
      <div className="bg-gray-50 border-t border-gray-200 px-5 py-4 space-y-3 shrink-0">
        {alert}
        <div className="flex justify-end gap-3">
          <button disabled={busy||preparing} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium" onClick={close}>Cancel</button>
          <button disabled={busy||preparing} className={primary} onClick={submit}>{preparing?'Preparing photo…':busy?'Saving…':'Save '+label}</button>
        </div>
      </div>
    </Sheet>}
  </Page>
}

function GroupFields({draft,existing,edit,values,enter,prepare}:{
  draft:Definition;existing:boolean;edit:(g:Definition)=>void;
  values:string;enter:(s:string)=>void;prepare:(busy:boolean)=>void;
}){
  const update=(id:string,patch:Partial<Definition['options'][number]>)=>
    edit({...draft,options:draft.options.map(o=>o.id===id?{...o,...patch}:o)});
  const [error,setError]=useState('');
  function add(){
    const labels=splitValues(values);
    if(!labels.length)return;
    try{
      checkValues([...draft.options.map(o=>o.label),...labels]);
      edit({...draft,options:[...draft.options,...labels.map(label=>({id:uid(),label}))]});
      enter('');setError('');
    }catch(e){setError((e as Error).message)}
  }
  return <>
    <div className="flex flex-wrap gap-3">
      <label className={field+' flex-1 min-w-[145px]'}><span>Option type</span>
        <select className={input+' disabled:bg-gray-100'} value={draft.mode} disabled={existing} onChange={e=>edit({...draft,mode:e.target.value as Mode})}>
          {Object.entries(modes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {draft.mode!=='local'&&<label className={field+' flex-1 min-w-[120px]'}><span>Shop by style</span>
        <select className={input} value={draft.style||'Arch'} onChange={e=>edit({...draft,style:e.target.value as Style})}>{styles.map(s=><option key={s}>{s}</option>)}</select>
      </label>}
    </div>
    <Help>Shared options work across products. Product-specific options, such as prints, are entered on each product. Shared + custom allows both. The type is fixed after saving. Changes apply to future selections and keep existing stock links intact. Retire an option to hide it from new selections.</Help>
    {draft.mode!=='local'&&<>
      <label className={field}><span>Add options</span>
        <textarea className={input} rows={2} placeholder="0–3 months, 3–6 months, 6–12 months"
          value={values} onChange={e=>{enter(e.target.value);setError('')}}/>
      </label>
      <div className="flex gap-2 items-center justify-between">
        <span className="text-xs text-gray-500">Separate with commas or new lines</span>
        <button className="inline-flex shrink-0 gap-1 items-center px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 rounded-lg disabled:opacity-50"
          disabled={!splitValues(values).length} onClick={add}><FiPlus/>Add</button>
      </div>
      {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
      {draft.options.map(o=><div className="space-y-2" key={o.id}>
        <div className="flex gap-2 items-center">
          <input className={input+(o.archived?' bg-gray-100 line-through':'')} aria-label="Option name" value={o.label} maxLength={64} onChange={e=>update(o.id,{label:e.target.value})}/>
          {draft.style==='Swatches'&&<input type="color" className="rounded-lg w-10 h-10 shrink-0" aria-label={'Colour for '+o.label} value={o.color||'#efb5bc'} onChange={e=>update(o.id,{color:e.target.value})}/>}
          <button className={'text-xs font-medium p-2 rounded-lg '+(o.archived?'bg-green-50 text-green-700':'bg-red-50 text-red-600')}
            onClick={()=>update(o.id,{archived:!o.archived})}>{o.archived?'Restore':'Retire'}</button>
        </div>
        {draft.style!=='Swatches'&&<OptionPhoto label={o.label} image={o.image} prepare={prepare} change={image=>update(o.id,{image})}/>}
      </div>)}
    </>}
  </>
}

function OptionPhoto({image,label,change,prepare}:{
  image?:string;label:string;change:(image?:string)=>void;prepare:(busy:boolean)=>void;
}){
  const file=useRef<HTMLInputElement>(null);
  const [error,setError]=useState('');
  const [link,showLink]=useState(false);
  const action=image?'Replace photo':'Upload photo';
  const choose=()=>file.current?.click();
  async function pick(selected:File){
    prepare(true);
    setError('');
    try{
      change(await previewPhoto(selected));
      showLink(false);
    }catch(e){setError((e as Error).message)}
    finally{prepare(false)}
  }
  const staged=image?.startsWith('data:');
  return <div className="pb-3 border-b border-gray-100">
    <input type="file" hidden ref={file} aria-label={'Choose file for '+label}
      accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const selected=e.target.files?.[0];e.target.value='';
        if(selected)void pick(selected);
      }}/>
    <div className="flex items-center gap-3">
      <button type="button" aria-label={'Choose image for '+label} onClick={choose}
        className="flex items-center justify-center w-12 h-12 shrink-0 rounded-lg border border-gray-200 overflow-hidden bg-gray-50 text-gray-500">
        {image&&(staged||/^https:\/\//i.test(image))?<img alt="" src={image} className="w-full h-full object-cover"/>:<FiImage size={19}/>}
      </button>
      <div className="flex flex-wrap items-center gap-x-4 text-xs font-medium">
        <button type="button" className="py-2 text-blue-600 hover:underline" aria-label={action+' for '+label} onClick={choose}>{action}</button>
        {image&&<button type="button" className="py-2 text-red-600" aria-label={'Remove photo for '+label}
          onClick={()=>{change(undefined);setError('');showLink(false)}}>Remove</button>}
        {!staged&&<button type="button" aria-expanded={link} className="text-gray-500 py-2" onClick={()=>showLink(!link)}>
          {link?'Hide link':image?'Edit link':'Use link'}
        </button>}
      </div>
    </div>
    {link&&!staged&&<input type="url" aria-label={'Photo URL for '+label} className={input} placeholder="https://…" maxLength={2048} value={image||''}
      onChange={e=>{setError('');change(e.target.value.trim().replace(/^data:/i,''))}}/>}
    {error&&<p role="alert" className="text-xs text-red-600">{error}</p>}
  </div>
}
