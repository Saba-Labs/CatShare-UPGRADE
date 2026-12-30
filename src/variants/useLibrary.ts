import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getSupabaseClient} from '../supabaseClient';
import {empty,uid,type Library} from './model';
type State={owner:string;library:Library;revision:string|null;local?:boolean};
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
      const {data,error}=await getSupabaseClient().from('variant_libraries').select('revision,library').eq('owner_id',owner).maybeSingle();
      if(!live)return;
      if(error){
        if(!['PGRST205','42P01'].includes(error.code))throw error;
        const saved=JSON.parse(localStorage.getItem(storage)||'null');
        set({owner:owner!,library:saved?.library||empty,revision:saved?.revision||null,local:true});
      }else set({owner:owner!,library:data?.library||empty,revision:data?.revision||null});
    }
    load().catch(()=>{if(live) fail('Could not load your groups. Check your connection and retry.');});
    return ()=>{live=false};
  },[owner,count]);
  async function save(library:Library){
    if(!current||!owner)throw Error('Reload your library before saving.');
    const revision=uid();
    const next={...current,revision,library};
    const conflict='Another device saved changes. Copy your edits, then reload before retrying.';
    if(current.local){
      const prev=JSON.parse(localStorage.getItem(storage)||'null');
      if((prev?.revision||null)!==current.revision)throw Error(conflict);
      localStorage.setItem(storage,JSON.stringify(next));
    }else{
      const table=getSupabaseClient().from('variant_libraries');
      const write=current.revision ? table.update({revision,library}).eq('owner_id',owner).eq('revision',current.revision)
        :table.insert({owner_id:owner,library,revision});
      const {data,error}=await write.select('revision').maybeSingle();
      if(error && error.code!=='23505')throw Error('Save unconfirmed. Keep your draft and check your connection.');
      if(data?.revision!==revision)throw Error(conflict);
    }
    set(next);
  }
  return {current,error,save,retry:()=>reload(c=>c+1)};
}
