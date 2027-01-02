import {blushGallery} from '../src/urbanKid/gallery';
import {buildStock,listProducts} from '../src/utils/storefrontListing';
import {buildInventoryAvailabilityMap} from '../src/utils/inventoryAvailability';
import {normalizeBehaviorSettings} from '../src/types/storeBehaviorSettings';
import {getCatalogueData,syncTopLevelFieldsIntoCatalogueData} from '../src/config/catalogueProductUtils';
import {tryExtractCataloguesArray,ensureCataloguesForStorefront,mergeStorefrontCatalogueDefinitions} from '../src/config/catalogueConfig';
import {getStorefrontPriceAndUnit} from '../src/components/Storefront/storefrontOrderHelpers';
import {getWebsiteProductImageUrl,productHandle} from '../src/utils/websiteStorefront';
import {getProductVariantGroups} from '../src/utils/productVariants';
import type {Product,Profile} from './search';

export function listing(s:Profile, profile:any, behavior:any, records:any, inventory:any):Product[]{
  const id=s.catalogue!;
  const cats=ensureCataloguesForStorefront(mergeStorefrontCatalogueDefinitions(
    tryExtractCataloguesArray(profile.cataloguesDefinitionUserSettings),
    tryExtractCataloguesArray(profile.cataloguesDefinitionManaged)),id);
  const cat=cats.find(c=>c.id===id)??null;
  const prefs=normalizeBehaviorSettings(behavior);
  const rows=records.products.map((r:any)=>{
    const raw=r.catalogueData??r.catalogue_data;
    return syncTopLevelFieldsIntoCatalogueData({...r,id:String(r.product_id??r.productId??r.id),
      imageUrl:r.imageUrl||r.image_url,catalogueData:typeof raw==='string'?JSON.parse(raw):raw},cats);
  });
  const lines=Array.isArray(inventory)?inventory:inventory?.lines??inventory?.items??[];
  const map=buildInventoryAvailabilityMap(lines.map((r:any)=>({
    productId:String(r.productId??r.product_id),variantCombinationId:r.variantCombinationId??r.variant_combination_id??null,
    onHand:Number(r.onHand??r.on_hand??0),lowStockThreshold:null
  })));
  const stock=buildStock(rows,id,cat,map,inventory?.inventoryId??inventory?.inventory_id??null);
  return listProducts(rows,id,prefs,stock).map(p=>{
    const groups=getProductVariantGroups(p);
    const variant=groups.length>0;
    const price=prefs.showPrice&&!variant&&cat?getStorefrontPriceAndUnit(getCatalogueData(p,id),cat,p):null;
    return {handle:productHandle(p),name:p.name,description:String(p.description||p.subtitle||''),
      image:variant?(s.blush?blushGallery(p,groups,{},false,undefined,id)[0]:undefined):getWebsiteProductImageUrl(p),price:price&&!price.hasSlabs&&price.price>0?price.price:undefined,
      available:prefs.showAvailability?stock.get(p.id)?.available():undefined};
  });
}
