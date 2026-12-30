import {firstSync} from './firstSync';
import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getSupabaseClient} from '../supabaseClient';
import {empty,uid,type Library} from './model';
type State={owner:string;library:Library;revision:string|null;backup?:Library};
export function useLibrary(){
  const owner=useAuth().user?.uid;
  const [state,set]=useState<State|null>(null);
  const [error,fail]=useState('');
  const [count,reload]=useState(0);
  const storage='catshare:variant-library:'+owner;
  const current=state?.owner===owner?state:null;
  useEffect(()=>{
    if(!owner)return;
    let live=true;
    set(null);fail('');
    async function load(){
      const client=getSupabaseClient();
      async function read(){
        const {data,error}=await client.from('variant_libraries').select('revision,library').eq('owner_id',owner!).maybeSingle();
        if(error)throw error;
        return data;
      }
      const cloud=await read();
      if(!live)return;
      let saved:unknown=null, migrated:string|null=null;
      try {
        saved=JSON.parse(localStorage.getItem(storage)||'null');
        migrated=localStorage.getItem(storage+':confirmed');
      }catch{ /* Private browsing may restrict local storage. */ }
      const result=await firstSync(owner!,cloud,saved,migrated,async draft=>{
        const {data,error}=await client.from('variant_libraries').insert({owner_id:owner,...draft}).select('revision,library').maybeSingle();
        if(error && error.code!=='23505')throw error;
        return data;
      },read);
      if(!live)return;
      if(result.confirmed)try{localStorage.setItem(storage+':confirmed',result.confirmed)}catch{}
      set({owner:owner!,library:result.cloud?.library||empty,revision:result.cloud?.revision||null,backup:result.backup});
    }
    load().catch(()=>{if(live) fail('Could not load your groups. Check your connection and retry.');});
    return ()=>{live=false};
  },[owner,count]);
  async function save(library:Library){
    if(!current||!owner)throw Error('Reload your library before saving.');
    const revision=uid();
    const next={...current,revision,library};
    const conflict='Another device saved changes. Copy your edits, then reload before retrying.';
    const table=getSupabaseClient().from('variant_libraries');
    const write=current.revision ? table.update({revision,library}).eq('owner_id',owner).eq('revision',current.revision)
      :table.insert({owner_id:owner,library,revision});
    const {data,error}=await write.select('revision').maybeSingle();
    if(error && error.code!=='23505')throw Error('Save unconfirmed. Keep your draft and check your connection.');
    if(data?.revision!==revision)throw Error(conflict);
    set(next);
  }
  return {current,error,save,retry:()=>reload(c=>c+1)};
}
