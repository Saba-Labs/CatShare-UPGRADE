import {specials} from './aurora.js';
import {uid} from './identity.js';
export const room='00000000-0000-4000-8000-000000000011';
const styles=[
 ['Neel Block Kurta','Sky blue',1290,'A neat band collar frames the airy blue and white print. Pair this straight kurta with ankle-length ivory trousers.'],
 ['Gulab Garden Kurta','Ruby red',1450,'A ruby floral print with a split neckline and three-quarter sleeves. Wear it with flats for an easy day out.'],
 ['Marigold Kurta','Mustard',1590,'Fine ivory embroidery traces the neckline, cuffs and hem of this golden kurta.'],
 ['Indigo Leaf Kurta','Midnight blue',1190,'Ivory motifs stand out against a deep indigo ground. The straight cut works well with slim trousers.'],
 ['Rose Garden Midi','Blush',1890,'A gathered waist and puff sleeves give this floral midi a soft shape. The tiered skirt moves as you walk.'],
 ['Cedar Maxi','Forest',2150,'Long sleeves, a wrap-style neckline and a deep flounce give this green dress an elegant sweep.'],
 ['Pearl Lace Midi','Ivory',2390,'Sheer lace sleeves and a scalloped hem frame a lined, gently flared dress.'],
 ['Dot & Dusk Midi','Black',1750,'Tiny white dots, a square neckline and a full skirt make this a playful evening dress.'],
 ['Olive Grove Set','Sage',2290,'An embroidered button-down shirt with matching cropped trousers. Wear the shirt open over a white vest for a second look.'],
 ['Nilam Set','Cobalt',2490,'Ivory botanical embroidery climbs the shirt and wide trouser hems of this two-piece set.'],
 ['Terra Leaf Set','Rust',2190,'A relaxed camp shirt meets flowing trousers in burnt orange, with pale leaf details on both pieces.'],
 ['Iris Set','Lilac',2350,'A pastel shirt and matching wide trousers with delicate floral details on the sleeves and hem.'],
 ['Rani Border Saree','Rose pink',3490,'A luminous pink drape with woven gold motifs and a broad festive border. Includes a matching blouse piece.'],
 ['Peacock Saree','Royal blue',3890,'Rich blue folds open into a detailed golden pallu. A matching blouse piece completes the set.'],
 ['Vanam Saree','Emerald',3690,'A deep green saree with gold accents running along the pleats and pallu. Includes a blouse piece.'],
 ['Chandni Saree','Champagne',3290,'An ivory drape edged in gold for morning celebrations. Comes with a coordinating blouse piece.'],
 ['Cloud Eyelet Blouse','White',990,'A scalloped edge and delicate eyelet sleeves add texture to a simple denim look.'],
 ['Harbour Shirt','Blue stripe',1090,'A relaxed striped shirt with a classic collar. Roll up the sleeves and tuck into high-rise denim.'],
 ['Coral Tie Blouse','Coral',890,'Soft gathers at the neck and tassel ties give this breezy blouse its swing.'],
 ['Noir Peplum','Black',950,'A gathered peplum and softly puffed sleeves balance the clean split neckline.'],
 ['Neel Kurta • Petite','Sky blue',1150,'The petite edition of our sky blue kurta, cut shorter through the body.'],
 ['Cedar Maxi • Tall','Forest',2290,'An extended skirt length on our tiered forest green maxi.'],
 ['Terra Set • Petite','Rust',1990,'A shorter trouser inseam and cropped shirt for a petite fit.']
];
export function fashion(images,now=new Date(),random=Math.random){
 const rand=n=>Math.floor(random()*n), pick=a=>a[rand(a.length)];
 const data=Object.create(null);
 const put=(k,v)=>data[k]=JSON.stringify(v);
 const owned=(k,v)=>put(k+'::'+uid,v);
 const categories=['Kurtas','Dresses','Co-ords','Sarees','Tops'];
 const size={id:'size',name:'Size',options:['S','M','L','XL']};
 const finish={id:'finish',name:'Finish',options:['Standard','Fall & pico']};
 const stock=[];
 const products=styles.map(([name,subtitle,price,description],i)=>{
   const index=i<20?i:[0,5,10][i-20],imageUrl=images[index],kind=Math.floor(index/4);
   const id='style-'+(i+1),group=kind===3?finish:size;
   const price1=String(price),price2=String(Math.round(price*.72/10)*10);
   const category=[categories[kind]];
   const catalogueData={cat1:{enabled:true,price1,price1Unit:'/ piece',wholesaleStock:true},
     cat2:{enabled:true,price2,price2Unit:'/ piece',resellStock:true}};
   const offer=specials.includes(i+1)?Math.round(price*.8):null;
   if(offer)catalogueData.cat1.price1Offer=String(offer);
   const combinations=group.options.map((value,j)=>{
     const key=group.id+'='+value,extra=kind===3?j*150:0;
     if(i<20)stock.push({product_id:id,variant_combination_id:key,on_hand:2+rand(24)});
     const details=p=>({price:Number(p)+extra,inStock:true,baseImageIndices:[0]});
     return {id:key,selections:{[group.id]:value},catalogueDetails:{cat1:{...details(price1),...(offer?{customFields:{offer}}:{})},cat2:details(price2)}};
   });
   const variants={groups:[{...group,libraryId:group.id,libraryMode:'shared',
     libraryValues:group.options.map((value,n)=>({value,id:group.id+'-'+n}))}],combinations};
   const changes=[
     [1+rand(6),'product','description',description.split(' ').slice(0,5).join(' ')+'…',description],
     [9+rand(12),'product','subtitle','',subtitle],
     [135+rand(10),'bulk','catalogueData.cat1.price1',String(price-50*(1+rand(4))),price1],
     [150+rand(10),'variants','variants.groups.0.options',group.options.slice(0,-1),group.options],
     [165+rand(14),'created','name',null,name]
   ];
   put('productHistory::'+uid+'::'+id,changes.map(([days,source,path,before,after])=>({
     id:crypto.randomUUID(),productId:id,productName:name,source,exactProductChanges:true,
     timestamp:new Date(+now-days*86400000-rand(86400000)).toISOString(),changes:[{path,before,after}]})));
   return {id,...(offer?{price1Offer:String(offer)}:{}),sample:true,name,subtitle,description,category,price1,price2,price,wholesale:price1,price1Unit:'/ piece',price2Unit:'/ piece',
     wholesaleStock:true,resellStock:true,stock:true,imageUrl,imageUrls:[imageUrl],primaryImageIndex:0,catalogueData,variants,
     ...(i>=20?{deletedAt:new Date(+now-(i-19)*86400000).toISOString()}: {})};
 });
 const active=products.slice(0,20);
 owned('products',active);
 owned('deletedProducts',products.slice(20));
 owned('categories',categories);
 owned('categoryImages',Object.fromEntries(categories.map((name,i)=>[name,images[i*4]])));
 owned('cataloguesDefinition',{version:1,lastUpdated:+now,catalogues:['Boutique','Wholesale'].map((label,i)=>({
   id:'cat'+(i+1),label,folder:label,order:i+1,createdAt:+now,isDefault:!i,inventoryId:room,
   priceField:'price'+(i+1),priceUnitField:'price'+(i+1)+'Unit',stockField:i?'resellStock':'wholesaleStock',
   description:i?'Trade prices for retail partners':'The full collection at retail prices',heroImage:images[i*5]
 }))});
 put('demo-groups',[size,finish]);put('demo-stock',stock);
 const orders=[];
 const customers='Meera Kavya Zoya Aditi Nisha Ananya Divya Priya Sara Tara Shreya Leela Riya Asha Isha Sneha Nila Pooja'.split(' ');
 const india=new Date(+now+19800000);
 const peak=rand(4);
 for(let m=0;m<4;m++){
   const month=india.getUTCMonth()-m-(india.getUTCDate()<15?1:0),year=india.getUTCFullYear();
   const days=Math.min(new Date(Date.UTC(year,month+1,0)).getUTCDate(),Math.floor((+india-Date.UTC(year,month))/86400000));
   const target=(m===peak?210000:114000)+rand(37000);
   let sales=0;
   while(sales<target){
     const items=[],count=1+rand(3);
     for(let j=0;j<count;j++){
       const p=pick(active.filter(x=>!items.some(l=>l.productId===x.id)));
       const combo=pick(p.variants.combinations),g=p.variants.groups[0];
       const quantity=rand(5)?1:2,unitPrice=combo.catalogueDetails.cat1.price;
       items.push({productId:p.id,name:p.name,subtitle:p.subtitle,category:p.category[0],categories:p.category,
         quantity,unitPrice,rowTotal:quantity*unitPrice,priceUnit:'/ piece',
         variantCombinationId:combo.id,variantSummary:g.name+': '+combo.selections[g.id]});
     }
     const total_amount=items.reduce((v,l)=>v+l.rowTotal,0);
     const status=sales===0?'completed':sales<target&&orders.length%13===0&&total_amount<6000?(m?'cancelled':'pending'):'completed';
     if(status==='completed')sales+=total_amount;
     const created_at=new Date(Date.UTC(year,month,1+rand(days),4+rand(12),rand(60),rand(60))).toISOString();
     orders.push({id:crypto.randomUUID(),seller_user_id:uid,customer_name:pick(customers)+' '+pick(['Rao','Shah','Das','Kapoor','Iyer','Ali','Menon','Patel','Roy','Singh']),
       items,total_amount,status,created_at,updated_at:created_at,currency_code:'INR',store_slug:'sunday-supply',
       order_source:'store',catalogue_id:'cat1',payment_method:pick(['cod','upi','prepaid'])});
   }
 }
 put('table:orders',pipeline(orders.sort((a,b)=>b.created_at.localeCompare(a.created_at)),now));
 data.supabase_user_id=uid;
 data['offlineSyncChoice::'+uid]='local';
 data.fashionVersion='1';data.pipelineReady='1';
 return data;
}

// Additional sample orders never change completed revenue or existing orders.
export function pipeline(orders,now=new Date()){
 const samples=orders.filter(o=>o.status==='completed'&&o.items?.length).sort((a,b)=>b.created_at.localeCompare(a.created_at));
 if(!samples.length)return orders;
 const names=['Anu','Kiran','Priya','Dia','Shalini','Tanu','Anjali','Sana','Meena','Deepa','Maya','Rani'];
 const extra=names.map((name,i)=>{
   const source=samples[i%samples.length];
   const created_at=new Date(+now-(i+1)*3600000).toISOString();
   return {id:crypto.randomUUID(),seller_user_id:uid,customer_name:name+' S.',items:source.items,
    total_amount:source.total_amount,currency_code:'INR',status:['pending','processing','shipped','cancelled'][i%4],
    order_source:'store',store_slug:'sunday-supply',payment_method:'cod',catalogue_id:'cat1',created_at,updated_at:created_at};
 });
 return [...extra,...orders];
}
