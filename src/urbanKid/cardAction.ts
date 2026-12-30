// Confirm variants and minimum packs on the product page before adding them.
export function cardAction(item:{groups:unknown[];complete:boolean;inStock:boolean;minQty:number;step:number;qty:number}) {
  if (item.groups.length || !item.complete) return 'options';
  if (!item.inStock) return 'sold';
  if (item.qty > 0) return 'bag';
  return item.minQty === 1 && item.step === 1 ? 'add' : 'options';
}
