import React,{useEffect,useState} from 'react'
import {loadBusinessIdentity} from '../supabaseClient'
export default function BusinessNumber({uid}:{uid:string}){
 const [id,set]=useState('')
 useEffect(()=>{
   let active=true
   function refresh(){
     void loadBusinessIdentity(uid).then(value=>{if(active)set(value?.id||'')})
   }
   refresh()
   window.addEventListener('online',refresh)
   return ()=>{active=false;window.removeEventListener('online',refresh)}
 },[uid])
 if(!id)return null
 return <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
   Business UID
   <code className="block break-all select-all text-gray-700 dark:text-gray-200">{id}</code>
 </div>
}
