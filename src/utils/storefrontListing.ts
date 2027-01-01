import { getCatalogueData, isProductEnabledForCatalogue, isProductInStockForCatalogue, type ProductWithCatalogueData } from '../config/catalogueProductUtils';
import type { Catalogue } from '../config/catalogueConfig';
import { getAvailableQty, type InventoryAvailabilityMap } from './inventoryAvailability';
import { generateVariantCombinationId, getProductVariantGroups, getVariantLegacyInStock, getVariantCombinationData } from './productVariants';
import { getProductOrderQuantityRules } from './quantityPricingUtils';
import { stockOrder, variantStock } from './storefrontStock';
import { filterProductsByBehaviorScope } from './storefrontBehavior';
import type { StoreBehaviorSettings } from '../types/storeBehaviorSettings';

export function buildStock(productsInTableOrder:ProductWithCatalogueData[], listingCatalogueId:string,
  effectiveCatalogue:Catalogue|null, inventoryMap:InventoryAvailabilityMap|null, resolvedInventoryId:string|null) {
    const map = new Map<string, ReturnType<typeof variantStock>>();
    if (!listingCatalogueId) return map;
    for (const product of productsInTableOrder) {
      const groups = getProductVariantGroups(product);
      const excluded = (product.variants as {disabledIds?:string[]}|undefined)?.disabledIds;
      const disabled = new Set(Array.isArray(excluded)?excluded:[]);
      const legacy = isProductInStockForCatalogue(product, listingCatalogueId, effectiveCatalogue);
      map.set(product.id, variantStock(groups, selection => {
        const variantId = groups.length ? generateVariantCombinationId(selection) : null;
        if (variantId && disabled.has(variantId)) return false;
        const qty = getAvailableQty(effectiveCatalogue, inventoryMap, product.id, variantId, resolvedInventoryId);
        if (qty == null) return variantId ? getVariantLegacyInStock(product, listingCatalogueId, variantId, legacy) : legacy;
        if (qty <= 0) return false;
        const details = variantId ? getVariantCombinationData(product, selection, listingCatalogueId) : undefined;
        return qty >= getProductOrderQuantityRules(getCatalogueData(product, listingCatalogueId), details?.customFields).minQty;
      }));
    }
    return map;
}

export function listProducts(productsInTableOrder:ProductWithCatalogueData[], listingCatalogueId:string,
  behavior:StoreBehaviorSettings, stock:ReturnType<typeof buildStock>) {
    if (!listingCatalogueId) return [];
    const enabledProducts = productsInTableOrder.filter((p) =>
      isProductEnabledForCatalogue(p, listingCatalogueId)
    );

    const scoped = filterProductsByBehaviorScope(
      enabledProducts,
      behavior.productsToShow,
      listingCatalogueId
    );

    return stockOrder(scoped, id=>stock.get(id)?.available() === true, behavior.showOutOfStock === true);
}
