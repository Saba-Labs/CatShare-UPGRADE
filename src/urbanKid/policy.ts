// Store IDs come from CatShare, never a hostname, editable slug or seller-supplied layout.
export function isBrandStore(id?: string, assigned = import.meta.env.VITE_URBANKID_STORE_ID) {
  return !!id && id === assigned?.trim();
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
