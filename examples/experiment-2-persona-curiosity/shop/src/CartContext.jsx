import {
  createContext, useContext, useEffect, useMemo, useState
} from 'react';
import { getRunCatalog } from './runSeed';

const CartContext = createContext(null);
const STORAGE_KEY = 'experiment-shop:cart';

const load = () => {
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
  } catch (error) {
    return [];
  }
};

export const CartProvider = ({ children }) => {
  const [ids, setIds] = useState(load);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch (error) {
      // The cart then lives only in memory.
    }
  }, [ids]);

  const value = useMemo(() => {
    const { PRODUCTS } = getRunCatalog();
    const items = ids.map(id => PRODUCTS.find(product => product.id === id)).filter(Boolean);
    return {
      items,
      count: items.length,
      total: items.reduce((sum, product) => sum + product.price, 0),
      add: productId => setIds(current => (current.includes(productId) ? current : [...current, productId])),
      remove: productId => setIds(current => current.filter(id => id !== productId)),
      clear: () => setIds([])
    };
  }, [ids]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => useContext(CartContext);
