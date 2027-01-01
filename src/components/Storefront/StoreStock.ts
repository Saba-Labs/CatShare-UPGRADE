import { createContext, useContext } from 'react';
import { stockOrder, type variantStock } from '../../utils/storefrontStock';

export const StoreStock = createContext<Map<string,ReturnType<typeof variantStock>> | null>(null);
export function useStockOrder<T extends {id:string}>(rows:T[]) {
  const stock = useContext(StoreStock);
  return stock ? stockOrder(rows,id=>stock.get(id)?.available() ?? false) : rows;
}
export function useItemStock(id:string) {
  return useContext(StoreStock)?.get(id);
}
