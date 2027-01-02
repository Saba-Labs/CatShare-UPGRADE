// Small, browser-only adapter for the seller screens. No API credentials or transport.
import {uid,user} from './identity.js';
const now=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
const read=(key,fallback=[])=>JSON.parse(localStorage.getItem(key)||'null')??fallback;
const save=(key,data)=>localStorage.setItem(key,JSON.stringify(data));
const warehouse='00000000-0000-4000-8000-000000000010',inventory='00000000-0000-4000-8000-000000000011';
export function rows(name){
  if(['products','deleted_products'].includes(name))return read((name==='products'?'products':'deletedProducts')+'::'+uid)
    .map((data,position)=>({user_id:uid,product_id:data.id,id:data.id,position,data}));
  if(name==='categories')return read('categories::'+uid).map(name=>({name,user_id:uid,data:{name,id:name}}));
  const cached=read('table:'+name,null);
  if(name==='variant_libraries'&&(!cached||!cached.length)){
    const groups=read('demo-groups').map(g=>({id:g.id,name:g.name,mode:'shared',
      options:g.options.map((label,i)=>({id:g.id+'-'+i,label}))}));
    const initial=[{owner_id:uid,revision:id(),library:{groups,templates:[]}}];
    save('table:'+name,initial);
    return initial;
  }
  if(cached)return cached;
  let data=[];
  if(name==='stores')data=[{id:id(),seller_user_id:uid,store_slug:'sunday-supply',catalogue_id:'cat1',is_live:true,homepage_enabled:true,website_mode_enabled:true,created_at:now()}];
  if(name==='orders')data=read('demo-orders').map(o=>({id:id(),seller_user_id:uid,customer_name:o.customer,total_amount:o.total,status:o.status.toLowerCase(),currency_code:'INR',created_at:now(),items:o.lines.map(l=>({...l,productId:l.id,quantity:l.qty,productName:l.name}))}));
  if(name==='warehouses')data=[{id:warehouse,user_id:uid,name:'Main warehouse',is_default:true}];
  if(name==='inventories')data=[{id:inventory,warehouse_id:warehouse,user_id:uid,name:'Main',sort_order:0}];
  if(name==='inventory_levels')data=read('demo-stock').map(p=>({...p,id:id(),inventory_id:inventory,user_id:uid,variant_combination_id:p.variant_combination_id||''}));
  save('table:'+name,data);
  return data;
}
function from(table){
  let mode='read',one=false,values,keys,limit=Infinity,start=0,sort;
  const tests=[];
  const query={
    select(){return query},abortSignal(){return query},throwOnError(){return query},
    ilike(k,v){tests.push(r=>String(r[k]).toLowerCase()===String(v).toLowerCase());return query},
    eq(k,v){tests.push(r=>r[k]===v);return query},
    neq(k,v){tests.push(r=>r[k]!==v);return query},
    is(k,v){tests.push(r=>(r[k]??null)===v);return query},
    in(k,a){tests.push(r=>a.includes(r[k]));return query},
    gte(k,v){tests.push(r=>r[k]>=v);return query},lte(k,v){tests.push(r=>r[k]<=v);return query},
    gt(k,v){tests.push(r=>r[k]>v);return query},lt(k,v){tests.push(r=>r[k]<v);return query},
    order(key,opts){sort=(a,b)=>(opts?.ascending===false?-1:1)*String(a[key]).localeCompare(String(b[key]),'en',{numeric:true});return query},
    limit(n){limit=n;return query},range(a,b){start=a;limit=b-a+1;return query},
    single(){one=true;return query},maybeSingle(){one=true;return query},
    insert(data){mode='insert';values=data;return query},upsert(data,opts){mode='upsert';keys=(opts?.onConflict||'id').split(',');values=data;return query},
    update(data){mode='update';values=data;return query},delete(){mode='remove';return query},
    then(resolve,reject){
      return Promise.resolve().then(()=>{
        let all=rows(table),selected=all.filter(r=>tests.every(f=>f(r)));
        if(mode==='insert'||mode==='upsert'){
          selected=[].concat(values).map(v=>{
            const prior=keys&&all.find(r=>keys.every(k=>v[k]!=null&&v[k]===r[k]));
            if(prior)return Object.assign(prior,v);
            const row={id:id(),created_at:now(),...v};all.push(row);return row;
          });
        }
        if(mode==='update')selected.forEach(r=>Object.assign(r,values));
        if(mode==='remove')all=all.filter(r=>!selected.includes(r));
        if(mode!=='read'&&!['products','deleted_products','categories'].includes(table))save('table:'+table,all);
        if(sort)selected.sort(sort);
        const result=selected.slice(start,start+limit);
        return {data:one?result[0]??null:result,error:null,count:selected.length};
      }).then(resolve,reject);
    }
  };
  return query;
}
async function rpc(method,p={}){
  if(method==='get_store_products')return {data:rows('products'),error:null};
  if(method==='get_store_by_slug'){
    const store=rows('stores')[0];
    return {data:{...store,sellerUserId:uid,storeId:store.id,storeSlug:store.store_slug,
      catalogueId:store.catalogue_id,cataloguesDefinitionManaged:read('cataloguesDefinition::'+uid,null),sellerBusinessName:user.displayName,sellerCurrencyCode:'INR',
      createdAt:store.created_at,isLive:true,websiteModeEnabled:true,homepageEnabled:true},error:null};
  }
  if(method==='ensure_default_warehouse')return {data:{warehouseId:warehouse,warehouseName:'Main warehouse',mainInventoryId:inventory,mainInventoryName:'Main'},error:null};
  if(method==='get_storefront_inventory')return {data:{inventoryId:inventory,lines:rows('inventory_levels').map(l=>({productId:l.product_id,onHand:l.on_hand,variantCombinationId:l.variant_combination_id}))},error:null};
  if(['adjust_inventory_level','adjust_inventory_levels_batch','transfer_inventory'].includes(method)){
    const levels=rows('inventory_levels');
    function line(inv,product,variant){
      let row=levels.find(r=>r.inventory_id===inv&&r.product_id===product&&r.variant_combination_id===(variant||''));
      if(!row){row={user_id:uid,inventory_id:inv,id:id(),product_id:product,variant_combination_id:variant||'',on_hand:0};levels.push(row)}
      return row;
    }
    const updated=[];
    if(method==='transfer_inventory'){
      const a=line(p.p_from_inventory_id,p.p_product_id,p.p_variant_combination_id),b=line(p.p_to_inventory_id,p.p_product_id,p.p_variant_combination_id);
      if(p.p_qty>a.on_hand||p.p_qty<=0)return {error:{message:'Check available quantity.'}};
      a.on_hand-=p.p_qty;b.on_hand+=p.p_qty;updated.push(a,b);
    }else for(const l of p.p_lines||[{productId:p.p_product_id,variantCombinationId:p.p_variant_combination_id,onHand:p.p_new_on_hand,lowStockThreshold:p.p_low_stock_threshold}]){
      const row=line(p.p_inventory_id,l.productId,l.variantCombinationId);
      row.on_hand=l.onHand;row.low_stock_threshold=l.lowStockThreshold;updated.push(row);
    }
    save('table:inventory_levels',levels);
    return {data:method==='adjust_inventory_level'?updated[0]:updated,error:null};
  }
  if(method==='create_storefront_order'){
    const order={seller_user_id:uid,items:p.p_items,total_amount:p.p_total_amount,customer_name:p.p_customer_name,tracking_token:p.p_tracking_token,status:'pending'};
    return from('orders').insert(order).single();
  }
  return {data:null,error:{message:'This online action is unavailable in a browser demo.'}};
}
const session={user,access_token:'visitor-only'};
const channel={on(){return this},subscribe(){return this},unsubscribe(){}};
export const supabase={from,rpc,channel:()=>channel,removeChannel(){},removeAllChannels(){},auth:{
  getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user},error:null}),
  onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})}};
export const getSupabaseClient=()=>supabase, getSupabaseAccessToken=async()=>null;
export const getAuthUserFromLocalStorage=()=>user,hydrateAuthSessionFromLocalStorage=async()=>session,
  refreshSupabaseSessionFromStorage=async()=>true,recoverSupabaseSession=async()=>({session}),
  snapshotSupabaseAuthFromLocalStorage=()=>({});
export const CATSHARE_AUTH_RESTORED_EVENT='visitor-restored',CATSHARE_CLOUD_FETCH_OK_EVENT='visitor-read';
export function setSupabaseRlsUserId(){}
export const setSupabaseUser=setSupabaseRlsUserId,restoreSupabaseAuthToLocalStorage=setSupabaseRlsUserId,
  persistAuthUserIdsForStorage=setSupabaseRlsUserId,clearAuthUserIdsFromStorage=setSupabaseRlsUserId;

// Visitor accounts have no server-side business or login.
export async function loadBusinessIdentity(){return null}
