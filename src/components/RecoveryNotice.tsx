import {useEffect,useState} from 'react';
import {dismissRecovery,readRecovery,recoveryEvent} from '../services/recovery';

export default function RecoveryNotice({uid}:{uid:string}) {
  const [copies,setCopies]=useState<Awaited<ReturnType<typeof readRecovery>>>([]);
  useEffect(()=>{
    let seq=0;
    const check=()=>{
      const ticket=++seq;
      void readRecovery(uid).then(rows=>{if(ticket===seq)setCopies(rows)}).catch(()=>{});
    };
    check();
    window.addEventListener(recoveryEvent,check);
    return ()=>{seq++;window.removeEventListener(recoveryEvent,check)};
  },[uid]);
  const local=copies.filter(c=>c.uid===uid);
  if(!local.length)return null;
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(local,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='CatShare-unconfirmed-edits.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  return <aside role="status" className="fixed bottom-4 left-4 right-4 sm:max-w-md rounded-xl shadow-lg bg-white text-gray-900 border border-amber-300 p-4 text-sm" style={{zIndex:10000}}>
    <strong>Check unconfirmed changes ({local.length})</strong>
    <p>Compare these device copies with the cloud before editing again. They won’t be resent automatically.</p>
    <div className="mt-2 flex gap-4">
      <button type="button" className="font-semibold text-blue-700" onClick={download}>Download copies</button>
      <button type="button" onClick={()=>{
        if(window.confirm('Remove these recovery copies from this device? Cloud data will stay unchanged.'))
          void Promise.all(local.map(c=>dismissRecovery(c.id))).catch(()=>window.alert('Could not clear all copies.'));
      }}>Clear copies</button>
    </div>
  </aside>;
}
