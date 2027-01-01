// One optimistic transaction per user action. No seller data, tokens or storage keys.
export function workspaceName(search=''){
  const previous=new URLSearchParams(search).get('previous');
  if(previous==='seller')return 'catshare.visitor.v1';
  if(previous==='shop')return 'catshare.visitor.aurora.v2';
  return 'catshare.visitor.aurora.v4';
}
export function database(search=''){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(workspaceName(search),1);
    req.onupgradeneeded=()=>req.result.createObjectStore('workspace');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Close other demo tabs and try again.'));
  });
}
export function swap(db,previous,next){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('workspace',next?'readwrite':'readonly');
    const store=tx.objectStore('workspace');
    const read=store.get('local');
    let result,conflict=false;
    read.onsuccess=()=>{
      result=read.result;
      if(!next)return;
      if(previous?.revision!==result?.revision){conflict=true;tx.abort();return}
      result={...next,revision:(result?.revision||0)+1};
      store.put(result,'local');
    };
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(Error(conflict?'Another tab changed this demo. Reload before editing.':'Could not save. Check browser storage and retry.'));
  });
}

export function sample(){
  const categories=['T-shirts','Totes','Mugs','Notebooks'].map((name,i)=>({id:'c'+i,name}));
  const groups=[{id:'size',name:'Size',options:['S','M','L','XL']},{id:'colour',name:'Colour',options:['Sage','Clay','Cream']}];
  const products=['Coastal tee','Everyday tote','Dawn mug','Field notes','Sage tee','Market tote','Petal mug','Studio journal'].map((name,i)=>({
    id:'p'+i,name,sample:true,category:'c'+i%4,group:i%4===0?'size':'',art:i,
    subtitle:['Relaxed cotton','Canvas • 12 oz','Stoneware • 300 ml','A5 • 160 pages'][i%4],
    stock:[16,14,8,20,3,10,0,16][i],price:[699,449,349,249,649,549,399,299][i],
    wholesale:[490,290,210,170,450,350,240,180][i],hidden:false
  }));
  return {products,categories,groups,lists:[{id:'retail',name:'Retail',ids:products.map(p=>p.id),rate:'price'},
    {id:'trade',name:'Wholesale',ids:products.slice(0,5).map(p=>p.id),rate:'wholesale'}],
    orders:[{id:'1001',customer:'Sample buyer',lines:[{id:'p1',name:'Everyday tote',qty:2,price:449}],total:898,status:'Pending',payment:'Pay on delivery',sample:true}],
    store:{name:'Sunday Supply',hero:'For everyday living',list:'retail',theme:'studio-commerce',minimum:1,hide:false,sections:['Banner','Categories','Products'],disabled:[]},cart:[]};
}

export function checkout(data,customer,payment){
  if(!data.cart.length)throw Error('Add a product first.');
  const list=data.lists.find(l=>l.id===data.store.list);
  const lines=data.cart.map(line=>{
    const p=data.products.find(p=>p.id===line.id);
    const group=data.groups.find(g=>g.id===p?.group);
    if(!p||p.hidden||!list.ids.includes(p.id)||!Number.isSafeInteger(line.qty)||line.qty<1||
      (group?!group.options.includes(line.option):line.option))throw Error('Your selection changed. Remove the item and select again.');
    if(p.stock<line.qty)throw Error('Insufficient stock for '+p.name);
    p.stock-=line.qty;
    return {...line,name:p.name,price:p[list.rate]};
  });
  const total=lines.reduce((n,l)=>n+l.price*l.qty,0);
  if(total<data.store.minimum)throw Error('Minimum order is ₹'+data.store.minimum);
  data.orders.unshift({id:String(1001+data.orders.length),lines,total,customer,payment,status:'Pending'});
  data.cart=[];
}
export function changeStatus(data,id,status){
  const order=data.orders.find(o=>o.id===id);
  if(['Cancelled','Completed'].includes(order.status))throw Error('Order already closed.');
  if(status==='Cancelled')for(const line of order.lines){
    const p=data.products.find(p=>p.id===line.id);
    if(p)p.stock+=line.qty;
  }
  order.status=status;
}
export function exportProducts(data){
  return data.products.filter(p=>!p.sample&&!p.hidden).map(p=>{
    const category=data.categories.find(c=>c.id===p.category)?.name;
    return {id:p.id,name:p.name,subtitle:p.subtitle,category:category?[category]:[],
      price1:String(p.wholesale),price2:String(p.price),wholesale:String(p.wholesale),resell:String(p.price),
      stock:p.stock>0,wholesaleStock:p.stock>0,resellStock:p.stock>0,
      ...(p.image?{imageFilename:p.id+'.jpg',imagePath:'images/'+p.id+'.jpg'}:{})};
  });
}
