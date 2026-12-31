import {database,swap,sample,checkout,changeStatus,exportProducts} from './model.js';
import {art} from './art.js';

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const money=n=>'₹'+n.toLocaleString('en-IN');
const btn=(label,action,id='',cls='')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${esc(label)}</button>`;
const input=(label,name,value='',type='text',attrs='required maxlength="80"')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const num=(label,name,value,min=0)=>input(label,name,value,'number',`required min="${min}" max="9999999" step="1"`);
const select=(label,name,items,value)=>`<label>${label}<select name="${name}">${items.map(o=>`<option value="${esc(o.id)}" ${o.id===value?'selected':''}>${esc(o.name)}</option>`).join('')}</select></label>`;
const options=names=>names.map(name=>({id:name,name}));
const check=(label,name,id,on)=>`<label class="check"><input type="checkbox" name="${name}" value="${esc(id)}" ${on?'checked':''}>${esc(label)}</label>`;
const photo=()=>input('Photo','photo','','file','accept="image/jpeg,image/png,image/webp"');
const image=p=>p?.image?`<img src="${esc(p.image)}" alt="">`:art(p?.art);
const uid=()=>crypto.randomUUID();
const row=(title,subtitle,actions='',pic='')=>`<article class="row">${pic}<div><b>${esc(title)}</b><small>${esc(subtitle)}</small></div><section>${actions}</section></article>`;
const grid=items=>items.length?`<div class="grid">${items.join('')}</div>`:'<p class="empty">No matching products.</p>';
const pages=['Products','Catalogues','Orders','Online Store','Warehouse','Categories','Manage Variants','Shelf','Bulk Editor','Analytics','Settings'];
const main=$('main'),dialog=$('dialog'),form=$('form');
let db,d,page='Products',filter='',query='',task,timer,saving=false,templates,newZip;
function note(s){
  clearTimeout(timer); $('#toast').textContent=s;$('#toast').hidden=false;
  timer=setTimeout(()=>$('#toast').hidden=true,4000);
}
function modal(title,html,action,label='Save'){
  $('#panel').innerHTML=`<h2>${esc(title)}</h2>${html}`;
  $('#warning').textContent='';task=action;
  $('#save').hidden=!action;$('#save').textContent=label;
  $('#cancel').textContent=action?'Cancel':'Close';
  dialog.showModal();
}
async function commit(change){
  const draft=structuredClone(d);
  await change(draft);
  d=await swap(db,d,draft);
  render();
}
async function attach(item,file){
  if(!file?.size)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)throw Error('Choose a JPG, PNG or WebP under 10 MB.');
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,bitmap.width*scale);canvas.height=Math.max(1,bitmap.height*scale);
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  item.image=canvas.toDataURL('image/jpeg',.84);
}
function download(filename,blob){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function backup(){
  const products=exportProducts(d);
  if(!products.length)throw Error('Create a product first. Sample items and shelved products are excluded.');
  const zip=await newZip();
  for(const item of products)if(item.imageFilename){
    zip.file('images/'+item.imageFilename,d.products.find(p=>p.id===item.id).image.split(',')[1],{base64:true});
  }
  zip.file('catalogue-data.json',JSON.stringify({version:2,products,deleted:[],categories:[...new Set(products.flatMap(p=>p.category))]}));
  download('CatShare-demo-products.zip',await zip.generateAsync({type:'blob'}));
}
function go(name){page=name;filter='';query='';render();window.scrollTo(0,0)}
function heading(title,subtitle,buttons=''){
  return `<div class="head"><div><h1>${esc(title)}</h1><small>${esc(subtitle)}</small></div><section>${buttons}</section></div>`;
}
const active=()=>d.products.filter(p=>!p.hidden);
const find=(arr,id)=>arr.find(p=>p.id===id);
const list=()=>find(d.lists,d.store.list);
const sum=items=>items.reduce((n,i)=>n+i.total,0);
function cards(shop=false){
  const rate=shop?list().rate:'price';
  const items=active().filter(p=>(!shop||list().ids.includes(p.id)&&(!d.store.hide||p.stock))&&
    (!filter||p.category===filter)&&(p.name+' '+p.subtitle).toLowerCase().includes(query.toLowerCase()));
  return grid(items.map(p=>`<button class="card" data-action="${shop?'buy':'edit'}" data-id="${p.id}">
    ${image(p)}<span><b>${esc(p.name)}</b><small>${esc(p.subtitle)}</small>
    <strong>${money(p[rate])}</strong><em class="${p.stock?'':'out'}">${p.stock?p.stock+' left':'Sold out'}</em></span></button>`));
}
function cartButton(){return btn('Bag ('+d.cart.reduce((n,c)=>n+c.qty,0)+')','bag','','primary')}
function storefront(){
  const s=d.store,t=find(templates,s.theme)||templates[0];
  const blocks={
    Banner:`<div class="hero"><small>${esc(s.name)}</small><h1>${esc(s.hero)}</h1></div>`,
    Categories:`<div class="cats">${[{id:'',name:'All'},...d.categories].map(c=>btn(c.name,'filter',c.id,c.id===filter?'primary':'')).join('')}</div>`,
    Products:cards(true)
  };
  return `<div class="shop ${t.id}" style="--blue:${t.palette[0]};--tint:${t.palette[1]}">
    ${heading(s.name,'Local preview • No real payments or deliveries',btn('Edit store','go','Online Store')+cartButton())}
    ${s.sections.filter(k=>!s.disabled.includes(k)).map(k=>blocks[k]).join('')}</div>`;
}
function editor(){
  const s=d.store;
  return heading('Online Store','Changes stay in this browser.',btn('Store settings','settings')+btn('Preview shop','go','Shop','primary'))+
  `<h3>Theme hub</h3><div class="themes">${templates.map(t=>`<button data-action="theme" data-id="${t.id}" aria-pressed="${t.id===s.theme}"><img src="${esc(t.previewImage)}" alt="">${esc(t.name)}</button>`).join('')}</div>
  <h3>Homepage sections</h3>${s.sections.map((k,i)=>row(k,s.disabled.includes(k)?'Hidden':'Visible',
    (i?btn('Move up','up',k):'')+btn(s.disabled.includes(k)?'Show':'Hide','toggle',k)+btn('Edit','settings'))).join('')}
  <h3>Integrations</h3>${row('Payments & shipping','Test a checkout in Preview shop. No charges or shipments.',btn('Simulate publish','publish'))}`;
}
function render(){
  $('nav').innerHTML=pages.map((name,i)=>btn(name,'go',name,page===name||page==='Shop'&&i===3?'active':'')).join('');
  $('nav .active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  const items=active(),sales=d.orders.filter(o=>o.status!=='Cancelled');
  const title=heading(page,'Demo workspace • '+d.store.name);
  let html=title;
  switch(page){
    case 'Products':
      html=heading(page,items.length+' products · '+d.categories.length+' categories',btn('Preview shop','go','Shop')+btn('＋ Add product','edit','','primary'))+
        `<div class="tools"><input type="search" aria-label="Search products" placeholder="Search products" value="${esc(query)}">${select('Filter','filter',[{id:'',name:'All categories'},...d.categories],filter)}</div><div id="cards">${cards()}</div>`;break;
    case 'Online Store':html=editor();break;
    case 'Shop':html=storefront();break;
    case 'Categories':case 'Manage Variants':case 'Catalogues':{
      const key=page==='Categories'?'categories':page==='Catalogues'?'lists':'groups';
      html=heading(page,d[key].length+' saved',btn('＋ New '+({groups:'group',lists:'catalogue',categories:'category'})[key],key,'','primary'))+
      d[key].map(c=>row(c.name,c.options?.join(' · ')??(c.ids?items.filter(p=>c.ids.includes(p.id)).length:items.filter(p=>p.category===c.id).length)+' products',
        (key==='lists'?btn('View','list',c.id):'')+btn('Edit',key,c.id)+btn('Delete','delete',c.id),c.image?image(c):'')).join('');break;
    }
    case 'Warehouse':html+=items.map(p=>row(p.name,p.stock+' units',btn('Adjust stock','stock',p.id),image(p))).join('');break;
    case 'Shelf':html+=d.products.filter(p=>p.hidden).map(p=>row(p.name,'Off catalogue',btn('Restore','shelf',p.id),image(p))).join('')||'<p>Move a product here from its edit screen.</p>';break;
    case 'Bulk Editor':html+=row('Update prices','Apply a percentage to selected items.',btn('Select products','bulk','','primary'));break;
    case 'Orders':html=heading(page,'Simulated orders only',btn('New order','go','Shop','primary'))+
      d.orders.map(o=>row('#'+o.id+' · '+o.customer,o.status+' · '+money(o.total),btn('Details','order',o.id))).join('');break;
    case 'Analytics':html+=`<div class="grid stats">${[['Order value',money(sum(sales))],['Open orders',sales.filter(o=>o.status!=='Completed').length],['Units in stock',items.reduce((n,p)=>n+p.stock,0)],['Low stock',items.filter(p=>p.stock<5).length]].map(([k,v])=>`<article>${k}<h2>${v}</h2></article>`).join('')}</div><h3>Order value by customer</h3>`+
      sales.map(o=>row(o.customer,money(o.total),`<meter value="${o.total}" max="${Math.max(1,sum(sales))}"></meter>`)).join('');break;
    case 'Settings':html+=row('Store preferences',d.store.name,btn('Edit','settings'))+
      row('Export my products','Only products you created. Excludes samples and shelved items.',btn('Download ZIP','backup'))+
      row('Demo data','Anyone using this browser profile can reopen this demo. Reset it on shared devices.',btn('Reset demo','reset'));break;
  }
  main.innerHTML=html;
}

function product(id){
  const p=find(d.products,id)||{name:'',stock:1,price:1,wholesale:1};
  modal(id?'Edit product':'Add product',input('Product name','name',p.name)+input('Subtitle','subtitle',p.subtitle,'text','maxlength="100"')+
    photo()+select('Category','category',[{id:'',name:'Uncategorised'},...d.categories],p.category)+
    select('Variant group','group',[{id:'',name:'None'},...d.groups],p.group)+
    num('Retail price (₹)','price',p.price,1)+num('Wholesale price (₹)','wholesale',p.wholesale,1)+num('Stock','stock',p.stock)+
    '<h3>Catalogues</h3>'+d.lists.map(l=>check(l.name,'lists',l.id,!id||l.ids.includes(id))).join('')+
    (id?btn('Move to shelf','shelf',id):''),async f=>{
      await commit(async x=>{
        const item=find(x.products,id)||{id:uid()};
        Object.assign(item,{name:f.get('name').trim(),subtitle:f.get('subtitle'),category:f.get('category'),group:f.get('group'),
          price:+f.get('price'),wholesale:+f.get('wholesale'),stock:+f.get('stock')});
        if(!item.name)throw Error('Enter a product name.');
        await attach(item,f.get('photo'));
        if(!id)x.products.unshift(item);
        for(const l of x.lists){
          l.ids=l.ids.filter(k=>k!==item.id);
          if(f.getAll('lists').includes(l.id))l.ids.push(item.id);
        }
      });
    });
}
function collection(key,id){
  const item=find(d[key],id)||{};
  const kind={lists:'catalogue',categories:'category',groups:'variant group'}[key];
  modal((id?'Edit ':'New ')+kind,input('Name','name',item.name)+(key==='lists'?
    select('Pricing','rate',[{id:'price',name:'Retail'},{id:'wholesale',name:'Wholesale'}],item.rate)+
    active().map(p=>check(p.name,'ids',p.id,item.ids?.includes(p.id))).join(''):
    key==='groups'?input('Options, separated by commas','options',item.options?.join(', '),'text','required maxlength="800"'):photo()+(item.image?check('Remove photo','remove','yes',false):'')),
    f=>commit(async x=>{
      const name=f.get('name').trim();
      if(!name||x[key].some(c=>c.id!==id&&c.name.toLowerCase()===name.toLowerCase()))throw Error('Enter a unique name.');
      const next={...item,id:id||uid(),name};
      if(key==='lists'){next.ids=f.getAll('ids');next.rate=f.get('rate')}
      if(key==='groups'){
        next.options=[...new Set(f.get('options').split(',').map(s=>s.trim()).filter(Boolean))];
        if(!next.options.length)throw Error('Enter at least one option.');
      }
      if(f.has('remove'))delete next.image;
      await attach(next,f.get('photo'));
      if(id)x[key][x[key].findIndex(c=>c.id===id)]=next;
      else x[key].push(next);
    }));
}
function bag(){
  modal('Shopping bag',d.cart.length?d.cart.map((line,i)=>{
    const p=find(d.products,line.id);
    return row(p.name+' '+line.option,line.qty+' × '+money(p[list().rate]),btn('−','minus',i)+btn('+','plus',i)+btn('Remove','remove',i));
  }).join('')+`<h3>Total ${money(d.cart.reduce((n,l)=>n+l.qty*find(d.products,l.id)[list().rate],0))}</h3>`+
    input('Test customer','customer','Demo visitor')+select('Simulated payment','payment',options(['Pay on delivery','Online • simulated']))+
    '<p>No money or messages will be sent.</p>':'<p>Your bag is empty.</p>',d.cart.length?async f=>{
      await commit(x=>checkout(x,f.get('customer'),f.get('payment')));
      go('Orders');note('Demo order created.');
    }:null,'Place demo order');
}
function csv(l){
  const cell=v=>'"'+String(v).replace(/^[=+@\-\s]/,"'$&").replaceAll('"','""')+'"';
  const rows=[['Product','Price','Stock'],...active().filter(p=>l.ids.includes(p.id)).map(p=>[p.name,p[l.rate],p.stock])];
  download('Catalogue.csv',new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv'}));
}
async function act(a,id){
  const p=find(d.products,id);
  switch(a){
    case 'go':return go(id);
    case 'edit':return product(id);
    case 'categories':case 'groups':case 'lists':return collection(a,id);
    case 'list':{
      const l=find(d.lists,id);
      return modal(l.name,btn('Download CSV','csv',id)+btn('Print / PDF','print')+
        (active().filter(p=>l.ids.includes(p.id)).map(p=>row(p.name,money(p[l.rate]),'',image(p))).join('')||'<p>Edit this catalogue to select products.</p>'));
    }
    case 'print':return window.print();
    case 'csv':return csv(find(d.lists,id));
    case 'delete':{
      const key=page==='Categories'?'categories':page==='Catalogues'?'lists':'groups';
      if(d.store.list===id||d.products.some(p=>[p.category,p.group].includes(id)))throw Error('In use. Reassign products or the store catalogue first.');
      return modal('Delete '+find(d[key],id).name+'?','Your products will stay in the demo.',()=>commit(x=>{x[key]=x[key].filter(c=>c.id!==id)}),'Delete');
    }
    case 'shelf':await commit(x=>{find(x.products,id).hidden=!p.hidden;x.cart=x.cart.filter(l=>l.id!==id)});dialog.close();return;
    case 'stock':return modal(p.name,num('Available units','qty',p.stock),f=>commit(x=>{find(x.products,id).stock=+f.get('qty')}));
    case 'bulk':return modal('Bulk price change',num('Percentage change (−90 to 500)','percent',10,-90)+active().map(p=>check(p.name,'ids',p.id,false)).join(''),f=>commit(x=>{
      const ids=f.getAll('ids'),percent=+f.get('percent');
      if(!ids.length||percent>500)throw Error('Select products and a percentage up to 500.');
      for(const p of x.products)if(ids.includes(p.id))for(const k of ['price','wholesale'])p[k]=Math.max(1,Math.round(p[k]*(1+percent/100)));
    }));
    case 'theme':return commit(x=>{x.store.theme=id});
    case 'settings':{
      const s=d.store;
      return modal('Store settings',input('Store name','name',s.name)+input('Homepage headline','hero',s.hero)+select('Catalogue','list',d.lists,s.list)+
        num('Minimum order (₹)','minimum',s.minimum)+check('Hide out-of-stock products','hide','yes',s.hide),
        f=>commit(x=>{Object.assign(x.store,{name:f.get('name'),hero:f.get('hero'),list:f.get('list'),minimum:+f.get('minimum'),hide:f.has('hide')})}));
    }
    case 'up':return commit(x=>{const sections=x.store.sections,i=sections.indexOf(id);if(i>0)[sections[i-1],sections[i]]=[id,sections[i-1]]});
    case 'toggle':return commit(x=>{const s=x.store;s.disabled=s.disabled.includes(id)?s.disabled.filter(k=>k!==id):[...s.disabled,id]});
    case 'publish':return modal('Publish demo store?','Only this browser will see the storefront. No public link will be created.',async()=>{await commit(x=>{x.published=structuredClone(x.store)});go('Shop')},'Preview locally');
    case 'filter':filter=id;return render();
    case 'buy':{
      const g=find(d.groups,p.group);
      return modal(p.name,`<div class="detail">${image(p)}</div><p>${esc(p.subtitle)} · ${money(p[list().rate])}</p>`+
        (g?select(esc(g.name),'option',options(g.options)):'')+(p.stock?num('Quantity','qty',1,1):'<b>Sold out</b>'),p.stock?async f=>{
          await commit(x=>{
            const option=f.get('option')||'',qty=+f.get('qty');
            if(x.cart.filter(l=>l.id===id).reduce((n,l)=>n+l.qty,qty)>p.stock)throw Error('Only '+p.stock+' available.');
            const l=x.cart.find(l=>l.id===id&&l.option===option);
            if(l)l.qty+=qty;else x.cart.push({id,option,qty});
          });note('Added to bag');
        }:null,'Add to bag');
    }
    case 'bag':return bag();
    case 'minus':case 'plus':case 'remove':
      await commit(x=>{
        const l=x.cart[+id];
        if(a==='remove'||a==='minus'&&l.qty===1)x.cart.splice(+id,1);
        else if(a==='minus')l.qty--;
        else if(x.cart.filter(c=>c.id===l.id).reduce((n,c)=>n+c.qty,0)<find(x.products,l.id).stock)l.qty++;
        else throw Error('Stock limit reached.');
      });return bag();
    case 'order':{
      const o=find(d.orders,id);
      return modal('Order #'+id,o.lines.map(l=>row(l.name+' '+(l.option||''),l.qty+' × '+money(l.price))).join('')+
        `<h3>${money(o.total)}</h3><p>${esc(o.payment)} · ${o.status}</p>`+btn('Print invoice','print')+
        (['Completed','Cancelled'].includes(o.status)?'':select('Order status','status',options(['Pending','Shipped','Completed','Cancelled']),o.status)),
        ['Completed','Cancelled'].includes(o.status)?null:f=>commit(x=>changeStatus(x,id,f.get('status'))));
    }
    case 'reset':return modal('Reset this demo?','This removes your demo edits and restores the samples. Your CatShare account stays unchanged.',async()=>{d=await swap(db,d,sample());go('Products')},'Reset demo');
    case 'backup':return backup();
    case 'signup':return modal('Keep your products?',`<p>Download your own active products and photos before signing up. Sample data, orders, variant settings and store design stay here.</p>
      <p>Use Restore in a new empty account only. A restore can replace existing data.</p>${btn('Download ZIP','backup')}<a class="primary" href="/register">Continue to sign up</a>`);
  }
}
async function run(work){
  if(saving)return;
  saving=true;$('#save').disabled=true;$('#cancel').disabled=true;
  try{await work()}
  catch(e){if(dialog.open)$('#warning').textContent=e.message;else note(e.message)}
  finally{saving=false;$('#save').disabled=false;$('#cancel').disabled=false}
}
export async function start(themes,zip){
  templates=themes;newZip=zip;
  try{
    db=await database();
    d=await swap(db)||await swap(db,null,sample());
    render();
    $('#status').textContent='Saved in this browser';
    $('#reset').disabled=false;
  }catch{
    $('#status').textContent='Storage unavailable';
    main.innerHTML='<h1>Demo could not open</h1><p>Allow browser storage, then reload. You can still use regular login.</p><a href="/login">Log in</a>';
    return;
  }
  $('#signup').onclick=e=>{if(exportProducts(d).length){e.preventDefault();run(()=>act('signup'))}};
  $('#reset').onclick=()=>run(()=>act('reset'));
  document.onclick=e=>{const b=e.target.closest('[data-action]');if(b)run(()=>act(b.dataset.action,b.dataset.id))};
  dialog.oncancel=e=>{if(saving)e.preventDefault()};
  $('#cancel').onclick=()=>dialog.close();
  form.onsubmit=e=>{e.preventDefault();if(task)run(async()=>{await task(new FormData(form));dialog.close()})};
  main.oninput=e=>{if(e.target.type==='search'){query=e.target.value;$('#cards').innerHTML=cards()}};
  main.onchange=e=>{if(e.target.name==='filter'){filter=e.target.value;$('#cards').innerHTML=cards()}};
}

