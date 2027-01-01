import {useId,useState,type ReactNode} from 'react';
import {FiInfo} from 'react-icons/fi';
import SidebarSection from '../components/HomepageBuilder/SidebarSection';

export function InfoButton({label,expanded,id,toggle}:{
  label:string;expanded:boolean;id:string;toggle:()=>void
}){
  return <button type="button" className="btn-icon blush-info" aria-label={'About '+label}
    aria-expanded={expanded} aria-controls={id} onClick={toggle}
    onKeyDown={e=>{if(e.key==='Escape'&&expanded){e.stopPropagation();toggle()}}}>
    <FiInfo aria-hidden/>
  </button>
}

export default function EditorCard({title,icon,help,children}:{
  title:string;icon:ReactNode;help:string;children:ReactNode
}){
  const [open,setOpen]=useState(false);
  const id=useId();
  return <SidebarSection title={title} icon={icon} className="blush-card"
    action={<InfoButton label={title} expanded={open} id={id} toggle={()=>setOpen(v=>!v)}/>}>
    <p id={id} hidden={!open} className="blush-help">{help}</p>
    {children}
  </SidebarSection>
}
