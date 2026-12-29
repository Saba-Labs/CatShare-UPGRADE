// Storefront routing hints only. The database verifies the store-owner pair
// for editing and checks publication independently for public requests.
const stores = new Set(['55dfa764-bcf8-4a46-bcf3-a2a050ad7b65', '62def850-8b0b-482c-8f42-65a7134dbcda']);
export function isBrandStore(id?: string) {
  return !!id && stores.has(id);
}

export const brandPages = [
  '', 'muslin', 'our-story', 'resellers', 'business-enquiry', 'babywear-manufacturer-india',
  'parent-guides', 'parent-guides/baby-clothes-size-guide', 'parent-guides/cotton-muslin-vs-jersey',
  'parent-guides/newborn-clothes-checklist-india', 'parent-guides/washing-cotton-muslin',
];

export function brandRoute(path: string, base: string, showProducts: boolean) {
  const relative = path.slice(base.replace(/\/$/, '').length).replace(/^\/|\/$/g, '');
  if (brandPages.includes(relative)) return relative;
  if (showProducts && /^(products|collections|checkout)(\/|$)/.test(relative)) return null;
  return '';
}
