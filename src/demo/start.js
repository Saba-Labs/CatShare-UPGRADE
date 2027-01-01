const frame=document.querySelector('iframe');
const showcase=new URLSearchParams(location.search).get('showcase')==='1';
const status=document.getElementById('status');
window.addEventListener('message',event=>{
  if(event.source!==frame.contentWindow||event.origin!==location.origin)return;
  if(event.data?.visitorStatus)status.textContent=event.data.visitorStatus;
  if(event.data?.exitVisitor)location.assign('/login');
});
document.getElementById('reset').onclick=()=>{
  if(confirm('Reset your demo edits and restore the sample catalogue? Your seller account stays unchanged.'))
    frame.contentWindow.postMessage('reset-demo',location.origin);
};
const shop=document.getElementById('shop');
window.addEventListener('message',event=>{
  if(event.source!==frame.contentWindow||event.origin!==location.origin||typeof event.data?.shopPage!=='boolean')return;
  shop.textContent=event.data.shopPage?'Back to seller':'View shop';
});
shop.onclick=()=>frame.contentWindow.postMessage(shop.textContent==='View shop'?'view-shop':'view-products',location.origin);
document.querySelector('a.primary').onclick=async event=>{
  event.preventDefault();
  try{
    const {database,swap}=await import('./model.js');
    const db=await database(location.search);
    const snapshot=await swap(db);
    db.close();
    const values=snapshot?.seller||{};
    const key=Object.keys(values).find(name=>name.startsWith('products::'));
    const items=JSON.parse(values[key]||'[]').filter(p=>!p.sample&&!/^p[0-7]$/.test(p.id));
    if(items.length&&confirm('Download your products before signing up? Use Restore only in a new empty account. Cancel to continue without downloading.')){
      const {exportDraft}=await import('./workspace.js');
      await exportDraft(items);
    }
  }catch{
    if(!confirm('The demo export is unavailable. Continue to registration without a download?'))return;
  }
  location.assign('/register');
};
// Change the landing screen only. The login-page demo and shop share edits.
const previous=new URLSearchParams(location.search).get('previous');
const earlier=document.getElementById('previous');
if(previous==='seller'||previous==='shop'){
  earlier.href='/demo';
  earlier.textContent='New demo';
  earlier.hidden=false;
}else{
  const showEarlier=names=>{
    for(const [key,name] of [['seller','catshare.visitor.v1'],['shop','catshare.visitor.aurora.v2']]){
      if(!names.includes(name))continue;
      const link=document.createElement('a');
      link.href='/demo?previous='+key+(key==='shop'?'&showcase=1':'');
      link.textContent='Earlier '+key;
      earlier.before(link);
    }
  };
  if(indexedDB.databases)indexedDB.databases().then(list=>showEarlier(list.map(d=>d.name))).catch(()=>{});
}
const legacy=['seller','shop'].includes(previous)?'?previous='+previous:'';
frame.src='/visitor.html'+legacy+(showcase?'#/store/sunday-supply':'');
