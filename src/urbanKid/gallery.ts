import { getProductImageUrls } from '../utils/productImages';
import {
  extractVariantCombinationDetails, getVariantGalleryUrls,
  type ProductVariantGroup, type VariantCombination, type VariantCombinationDetails,
} from '../utils/productVariants';

export function blushGallery(
  product: {imageUrls?:unknown; imageUrl?:unknown; variants?:unknown},
  groups: ProductVariantGroup[], selection: Record<string,string>,
  complete: boolean, variant: VariantCombinationDetails | undefined,
  catalogueId: string | null | undefined, primary?: string
): string[] {
  if (groups.length && complete) {
    const selected = getVariantGalleryUrls(product, variant);
    if (selected) return selected;
  } else if (groups.length) {
    // Preview a matching gallery without selecting a size or colour for the buyer.
    const rows = (product.variants as {combinations?: VariantCombination[]} | undefined)?.combinations;
    const disabled = (product.variants as {disabledIds?:string[]}|undefined)?.disabledIds;
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (Array.isArray(disabled) && disabled.includes(row?.id)) continue;
        if (!row?.selections || !groups.every(({id,options}) =>
          options.includes(row.selections[id]) && (!selection[id] || selection[id] === row.selections[id])
        )) continue;
        const urls = getVariantGalleryUrls(product, extractVariantCombinationDetails(row, catalogueId));
        if (urls) return urls;
      }
    }
  }
  const base = getProductImageUrls(product);
  return primary ? [...new Set([primary, ...base])] : base;
}

export function visiblePhoto(gallery:string[], photo:string) {
  return gallery.includes(photo) ? photo : gallery[0];
}
