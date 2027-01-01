import {createContext,useEffect,useMemo,useState} from 'react';
import {getStorageKey,safeGetFromStorage} from '../utils/safeStorage';
import {coverMap,type Covers} from '../utils/categoryCovers';
import {getSupabaseClient} from '../supabaseClient';

export const CoverContext=createContext<Covers>({});
type Snapshot={owner:string;revision:string|null;covers:Covers};
const none:Covers={};
export function useCategoryCovers(owner?:string,paused=false){
  const [state,set]=useState<Snapshot>();
  const [error,fail]=useState('');
  const [attempt,reload]=useState(0);
  const local=useMemo(()=>owner?coverMap(safeGetFromStorage<Covers>(getStorageKey('categoryImages',owner),{})||{},true):none,[owner]);
  const current=state?.owner===owner?state:undefined;
  useEffect(()=>{
    if(!owner||paused)return;
    let active=true;
    let pending=false;
    async function read(){
      if(!owner||pending)return;
      pending=true;
      try{
        const {data,error}=await getSupabaseClient().from('category_covers').select('revision,covers').eq('owner_id',owner).maybeSingle();
        if(error)throw error;
        if(active){
          set({owner,revision:data?.revision??null,covers:coverMap(data?.covers||{})});
          fail('');
        }
      }catch{if(active)fail('Could not sync category photos.');}
      finally{pending=false}
    }
    void read();
    window.addEventListener('focus',read);
    return ()=>{active=false;window.removeEventListener('focus',read)};
  },[owner,attempt,paused]);
  async function write(covers:Covers){
    if(!owner||!current||error)throw Error('Reload category photos before saving.');
    const revision=crypto.randomUUID();
    const table=getSupabaseClient().from('category_covers');
    const result=current.revision
      ?table.update({revision,covers}).eq('owner_id',owner).eq('revision',current.revision)
      :table.insert({owner_id:owner,revision,covers});
    const {data,error:problem}=await result.select('revision').maybeSingle();
    if(problem&&problem.code!=='23505')throw Error('Photo save unconfirmed. Check your connection and reopen Categories.');
    if(data?.revision!==revision)throw Error('Photos changed on another device. Close this window and reopen the category.');
    set({owner,revision,covers});
  }
  const cloud=current?.covers||none;
  const covers=useMemo(()=>({...local,...cloud}),[local,cloud]);
  return {covers,local,cloud,write,ready:!!current&&!error,error,retry:()=>reload(n=>n+1)};
}
