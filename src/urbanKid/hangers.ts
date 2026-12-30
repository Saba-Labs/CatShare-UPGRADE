import type { HomepageLayout } from '../types/homepage';
import type { Edits } from './edits';

export type Tile = { label:string; imageUrl?:string };
export const categoryKey=(label:string)=>label.trim().toLowerCase();

export function categorySection(layout?:HomepageLayout|null) {
  const sections=layout?.websiteConfig?.pages?.home?.sections || [];
  return [...sections,...(layout?.sections||[])].filter(s=>s.type==='category-showcase').find(s=>!s.content.variantShowcase)?.content;
}

export function hangerTiles(source:ReturnType<typeof categorySection>, edits:Edits, available?:Tile[]) {
  const photos=new Map<string,string>();
  const names=new Map<string,string>();
  function add(label:string,url?:string){
    const key=categoryKey(label);
    if(!key)return;
    names.set(key,label);
    if(url)photos.set(key,url);
  }
  for(const [name,url] of Object.entries(source?.categoryImages||{}))add(name,url);
  for(const tile of source?.customCategories||[])add(tile.label,tile.imageUrl||source?.categoryImages?.[tile.id]);
  for(const [key,url] of Object.entries(edits))if(key.startsWith('hanger:'))add(key.slice(7),url);
  const catalogue=new Map((available||[]).map(tile=>[categoryKey(tile.label),tile]));
  const order=source?.categoryIds?.length ? source.categoryIds.map(categoryKey) :
    Array.from(available?catalogue.keys():names.keys());
  const keys=new Set([...order,...(source?.customCategories||[]).map(t=>categoryKey(t.label))]);
  return Array.from(keys).flatMap(key=>{
    const item=catalogue.get(key);
    if(available&&!item)return [];
    const label=item?.label||names.get(key);
    return label?[{label,imageUrl:photos.get(key)||item?.imageUrl}]:[];
  });
}
