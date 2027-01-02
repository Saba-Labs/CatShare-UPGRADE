import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(id,ctx,next){
  if(id.startsWith('.')&&!/\.\w+$/.test(id))return next(id+'.ts',ctx);
  return next(id,ctx);
}});
const {directory,inject,sitemap}=await import('../edge/search.ts');
const {serve,target}=await import('../edge/store.ts');
const {listing}=await import('../edge/listing.ts');
const shell=readFileSync('index.html','utf8');
const s={id:'shop',slug:'sample',website:true,name:'A & B',catalogue:'cat1',currency:'INR',pages:[{slug:'our-story',title:'Story'}]};
const base='https://sample.catshare.app/';
test('public store content replaces platform metadata safely',()=>{
 const x={...s,name:'</script><script>alert(1)</script>',marketing:{metaTitle:'$&<test>'}};
 const html=inject(shell,base,'',x,directory(x,[]));
 assert.doesNotMatch(html,/alert\(1\)<\/script>|https:\/\/catshare.app\/|Catalog Maker/);
 assert.equal(html.match(/rel="canonical"/g).length,1);
 assert.match(html,/&lt;test&gt;/);
 assert.match(html,/href="https:\/\/sample.catshare.app\/our-story"/);
 assert.match(html,/src="\/src\/main.tsx"/);
});
test('Blush requires activation and publication, honours product and indexing controls',()=>{
 const shop={...s,blush:true,copy:{'':['Home','Home'],'parent-guides':['Guides','Guides'],'parent-guides/size':['Sizes','Sizing']}};
 assert.equal(directory(shop,[]).size,0);
 shop.host='www.urbankid.in';
 const pages=directory(shop,[{name:'Private',handle:'test'}]);
 assert.equal(pages.size,3);
 assert.doesNotMatch(sitemap(base,pages),/products|collections|our-story/);
 assert.match(inject(shell,base,'parent-guides/size',shop,pages),/"@type":"Article"/);
 assert.equal(directory({...shop,seo:{allowIndexing:false}},[]).size,0);
 assert.match(inject(shell,base,'checkout',shop,pages),/noindex/);
});
test('only public catalogue products in stock, no private prices',()=>{
 const records={products:[{name:'Rose',product_id:'r1',price1:100},{name:'Hidden',product_id:'r2',catalogueData:{cat1:{enabled:false}}},{name:'Sold',product_id:'r3',wholesaleStock:false}]};
 const items=listing(s,{},{},records,null);
 assert.deepEqual(items.map(x=>x.handle),['rose--r1']);
 assert.match(inject(shell,base,'products/rose--r1',s,directory(s,items)),/"price":100/);
 assert.equal(listing(s,{},{showPrice:false},records,null)[0].price,undefined);
 assert.equal(listing(s,{},{},records,{inventoryId:'warehouse',lines:[]}).length,0);
});
test('host and editor routing',()=>{
 const route=(url,slug=null)=>target(new URL(url),'catshare.app',slug);
 assert.equal(route('https://my.catshare.app/store/homepage'),undefined);
 assert.equal(route('https://my.catshare.app/login'),undefined);
 assert.equal(route('https://my.catshare.app/store/shop/terms').path,'terms');
 assert.equal(route(base+'muslin/','sample').path,'muslin');
});
test('verified domains and gated stores',async t=>{
 process.env.VITE_SUPABASE_ANON_KEY='public';
 const url=new URL('https://shop.example/our-story');
 const run=()=>serve(target(url,'catshare.app',null),'catshare.app',new Request(url),async()=>new Response(shell,{headers:{'content-type':'text/html'}}));
 let data=null;
 t.mock.method(globalThis,'fetch',async u=>Response.json(u.endsWith('get_store_slug_by_hostname')?'sample':data));
 assert.equal(await run(),undefined);
 data={...s,host:'other.example'};
 assert.equal(await run(),undefined);
 data.host=url.hostname;
 assert.match(await (await run()).text(),/rel="canonical" href="https:\/\/shop.example\/our-story"/);
});
test('brand-only sitemap never requests inventory and checkout is excluded',async t=>{
 const domain='www.urbankid.in';
 const shop={...s,id:'55dfa764-bcf8-4a46-bcf3-a2a050ad7b65',blush:true,host:domain,products:false};
 const copy={'':['Home','Welcome'],muslin:['Muslin','Our cotton']};
 const api={get_store_slug_by_hostname:s.slug,storefront_search_index:shop,blush_search_copy:copy};
 const calls=[];
 t.mock.method(globalThis,'fetch',async u=>{
   const name=u.split('/').pop();
   calls.push(name);
   return Response.json(api[name]);
 });
 async function request(path) {
   const url=new URL('https://'+domain+'/'+path);
   return serve(target(url,'catshare.app',null),'catshare.app',new Request(url),async()=>new Response(shell,{headers:{'content-type':'text/html'}}));
 }
 assert.match(await (await request('robots.txt')).text(),/Sitemap: https:\/\/www.urbankid.in\/sitemap.xml/);
 const xml=await (await request('sitemap.xml')).text();
 assert.match(xml,/<loc>https:\/\/www.urbankid.in\/muslin<\/loc>/);
 assert.doesNotMatch(xml,/products|collections|our-story/);
 assert.equal((await request('checkout/details')).headers.get('x-robots-tag'),'noindex, nofollow');
 assert.ok(calls.every(n=>Object.hasOwn(api,n)));
});

test('only the assigned published Blush store gets urbanKID search and sharing copy',async t=>{
 const host='www.urbankid.in';
 const shop={...s,id:'55dfa764-bcf8-4a46-bcf3-a2a050ad7b65',host,blush:true};
 const api={get_store_slug_by_hostname:s.slug,storefront_search_index:shop,
   blush_search_copy:{'':['Home','Welcome'],muslin:['Muslin','Our cotton']}};
 t.mock.method(globalThis,'fetch',async u=>Response.json(api[u.split('/').pop()]));
 async function render(path=''){
   const url=new URL('https://'+host+'/'+path);
   const res=await serve(target(url,'catshare.app',null),'catshare.app',new Request(url),
     async()=>new Response(shell,{headers:{'content-type':'text/html'}}));
   return res.text();
 }
 const html=await render();
 assert.match(html,/<title>Muslin Baby Clothes &amp; Kidswear Manufacturer in India \| urbanKID<\/title>/);
 assert.equal(html.match(/content="Explore urbanKID’s muslin baby clothes/g)?.length,3);
 assert.match(html,/rel="canonical" href="https:\/\/www.urbankid.in\/"/);
 assert.match(await render('muslin'),/<title>Cotton Muslin Baby Clothes &amp; Swaddles \| urbanKID<\/title>/);
 shop.marketing={allowIndexing:false};
 assert.match(await render(),/noindex,nofollow/);
 delete shop.marketing;
 delete api.blush_search_copy[''];
 assert.match(await render(),/noindex,nofollow/);
 shop.id='other';
 assert.doesNotMatch(await render(),/urbanKID/);
});

test('Blush collection and product metadata respect catalogue copy and visibility',()=>{
 const shop={...s,blush:true,host:'www.urbankid.in',copy:{'':['Home','Welcome']},products:true};
 const items=[{name:'Rose Frock',handle:'rose',description:''},{name:'Blue Frock',handle:'blue',description:'Blue with pockets.'}];
 const pages=directory(shop,items);
 assert.match(pages.get('collections/all')[1],/urbanKID’s collection/);
 assert.match(pages.get('products/rose')[1],/Rose Frock from urbanKID/);
 assert.equal(pages.get('products/blue')[1],'Blue with pockets.');
 const html=inject(shell,'https://www.urbankid.in/','products/rose',shop,pages);
 assert.ok(html.includes('"brand":{"@id":"https://www.urbankid.in/#brand"}'));
 assert.doesNotMatch(html,/"offers"/);
 assert.doesNotMatch(inject(shell,base,'products/rose',s,directory(s,items)),/urbanKID|"brand":/);
 assert.equal(directory({...shop,products:false},items).size,1);
});

test('Blush search copy covers each brand page and preserves the published route list',async t=>{
 const {brandPages}=await import('../src/urbanKid/policy.ts');
 const {blushSeo}=await import('../src/urbanKid/seo.ts');
 assert.deepEqual([...blushSeo.keys()].sort(),[...brandPages].sort());
 const host='www.urbankid.in';
 const shop={...s,id:'55dfa764-bcf8-4a46-bcf3-a2a050ad7b65',host,blush:true};
 const copy=Object.fromEntries(brandPages.map(path=>[path,['Original','Original']]));
 const api={get_store_slug_by_hostname:s.slug,storefront_search_index:shop,blush_search_copy:copy};
 t.mock.method(globalThis,'fetch',async u=>Response.json(api[u.split('/').pop()]));
 async function render(path){
   const url=new URL('https://'+host+'/'+path);
   const res=await serve(target(url,'catshare.app',null),'catshare.app',new Request(url),
     async()=>new Response(shell,{headers:{'content-type':'text/html'}}));
   return res.text();
 }
 const titles=new Set(), descriptions=new Set();
 for(const [path,[title,description]] of blushSeo){
   const html=await render(path);
   assert.ok(title.includes('urbanKID') && title.length<=65,path);
   assert.ok(description.length<=160,path);
   titles.add(title);
   descriptions.add(description);
   const escaped=title.replaceAll('&','&amp;');
   assert.ok(html.includes('<title>'+escaped+'</title>'),path);
   assert.ok(html.includes('property="og:title" content="'+escaped+'"'),path);
   assert.ok(html.includes('name="twitter:description" content="'+description+'"'),path);
   const graph=JSON.parse(html.match(/id="storefront-jsonld">(.+?)<\/script>/)[1])['@graph'];
   assert.ok(graph.some(node=>node.name===title && node.description===description),path);
 }
 assert.equal(titles.size,brandPages.length);
 assert.equal(descriptions.size,brandPages.length);
 assert.match(await render('babywear-manufacturer-india'),/Kidswear Manufacturer in Erode/);
 delete copy.muslin;
 assert.match(await render('muslin'),/noindex,nofollow/);
 assert.doesNotMatch(await render('sitemap.xml'),/www\.urbankid\.in\/muslin</);
});

test('each published Blush guide has real answers, reachable links and no unpublished destinations',async()=>{
 const {blushSeo}=await import('../src/urbanKid/seo.ts');
 const {readingGuide}=await import('../src/urbanKid/guides.ts');
 const shop={...s,blush:true,host:'www.urbankid.in',copy:Object.fromEntries(blushSeo)};
 const pages=directory(shop,[]);
 const published=[...pages.keys()];
 const reached=new Set(['']);
 for(const path of reached){
   const guide=readingGuide(path,published);
   assert.ok(guide?.answers.length,path);
   const html=inject(shell,'https://www.urbankid.in/',path,shop,pages);
   assert.ok(html.includes('<h2>'+guide.answers[0][0]+'</h2>'),path);
   assert.doesNotMatch(html,/collections\/all|products\//);
   for(const related of guide.related){
     reached.add(related);
     assert.ok(html.includes('href="https://www.urbankid.in/'+related+'"'));
   }
 }
 assert.deepEqual(reached,new Set(published));
 pages.delete('business-enquiry');
 const factory=inject(shell,'https://www.urbankid.in/','babywear-manufacturer-india',shop,pages);
 assert.doesNotMatch(factory,/business-enquiry/);
 assert.match(factory,/minimum order quantity/);
 assert.doesNotMatch(inject(shell,base,'',s,directory(s,[])),/data-blush-pages|urbanKID|minimum order quantity/);
});

test('Blush uses catalogue variant photos without leaking disabled images or prices',()=>{
 const shop={...s,blush:true,host:'www.urbankid.in',products:true,copy:{'':['Home','About']}};
 const image='https://example.org/pink.jpg?v=1&size=500';
 const variants={groups:[{id:'colour',name:'Colour',options:['Red','Pink']}],disabledIds:['red'],
   combinations:['Red','Pink'].map(colour=>({id:colour.toLowerCase(),selections:{colour},catalogueDetails:{
     cat1:{images:[colour==='Pink'?image:'https://example.org/disabled.jpg']},
     other:{images:['https://example.org/other.jpg']}
   }}))};
 const records={products:[{product_id:'p1',name:'Cotton & Rose',variants,price1:100}]};
 const items=listing(shop,{},{},records,null);
 assert.equal(items[0]?.image,image);
 assert.equal(listing(s,{},{},records,null)[0]?.image,undefined);
 const pages=directory(shop,items);
 const xml=sitemap('https://www.urbankid.in/',pages,true);
 assert.ok(xml.includes('<image:loc>https://example.org/pink.jpg?v=1&amp;size=500</image:loc>'));
 const html=inject(shell,'https://www.urbankid.in/','products/'+items[0].handle,shop,pages);
 assert.match(html,/alt="Cotton &amp; Rose"/);
 assert.match(html,/og:image:alt/);
 assert.match(html,/"manufacturer":/);
 assert.doesNotMatch(html+xml,/disabled.jpg|other.jpg|"offers"/);
});

test('products beyond the first group have adjacent crawlable product links',()=>{
 const shop={...s,blush:true,host:'www.urbankid.in',products:true,copy:{'':['Home','About']}};
 const items=Array.from({length:100},(_,i)=>({name:'Dress '+i,handle:'dress-'+i}));
 const pages=directory(shop,items);
 const html=inject(shell,'https://www.urbankid.in/','products/dress-77',shop,pages);
 assert.match(html,/href="https:\/\/www.urbankid.in\/products\/dress-78"/);
 assert.doesNotMatch(html,/href="https:\/\/www.urbankid.in\/products\/dress-0"/);
});
