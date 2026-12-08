import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MenuItem, Restaurant } from "../api/types";

// The cart lives in the browser only (localStorage); the server sees it at checkout.
// One restaurant per cart, like most delivery apps.
export interface CartLine {
  item: MenuItem;
  quantity: number;
}

interface Cart {
  restaurant: CartRestaurant | null;
  lines: CartLine[];
}

interface CartState extends Cart {
  add: (restaurant: CartRestaurant, item: MenuItem) => void;
  setQuantity: (itemId: string, quantity: number) => void;
  clear: () => void;
  count: number;
  subtotalMinor: number;
}

const KEY = "damdi.cart";
/** What the cart keeps about the restaurant: enough for checkout (name, distance check). */
type CartRestaurant = Pick<Restaurant, "id" | "name" | "lat" | "lng">;

const empty: Cart = { restaurant: null, lines: [] };
const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "") as Cart;
      // carts saved by an older version have no restaurant coordinates: start fresh
      return saved.restaurant && typeof saved.restaurant.lat !== "number" ? empty : saved;
    } catch {
      return empty;
    }
  });

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(cart)), [cart]);

  const value = useMemo<CartState>(() => {
    const add: CartState["add"] = (restaurant, item) =>
      setCart((c) => {
        // a different restaurant starts a new cart
        const { id, name, lat, lng } = restaurant; // store only these fields, not the whole object
        const base = c.restaurant?.id === id ? c : { restaurant: { id, name, lat, lng }, lines: [] };
        const existing = base.lines.find((l) => l.item.id === item.id);
        const lines = existing
          ? base.lines.map((l) => (l.item.id === item.id ? { ...l, quantity: l.quantity + 1 } : l))
          : [...base.lines, { item, quantity: 1 }];
        return { restaurant: base.restaurant, lines };
      });
    const setQuantity: CartState["setQuantity"] = (itemId, quantity) =>
      setCart((c) => {
        const lines = c.lines
          .map((l) => (l.item.id === itemId ? { ...l, quantity } : l))
          .filter((l) => l.quantity > 0);
        return lines.length ? { ...c, lines } : empty;
      });
    return {
      ...cart,
      add,
      setQuantity,
      clear: () => setCart(empty),
      count: cart.lines.reduce((n, l) => n + l.quantity, 0),
      subtotalMinor: cart.lines.reduce((s, l) => s + l.quantity * l.item.priceMinor, 0),
    };
  }, [cart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart outside CartProvider");
  return ctx;
}
