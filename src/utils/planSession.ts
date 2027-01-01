/** A stalled auth lock must not leave the plan check permanently in flight. */
export async function planSession<T>(lookup:Promise<T>,ms=6000):Promise<T>{
  let timer:ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([lookup,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('Session verification timed out')),ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
export function builderAccess(pro:boolean,loading:boolean,failed:boolean){
  if(pro)return 'editor';
  if(loading)return 'checking';
  return failed?'retry':'locked';
}
