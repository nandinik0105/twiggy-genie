import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Profile } from "@prisma/client";
import type { CartView, OrderView } from "../../server/src/commerce.js";
import { api, ApiError } from "./api.js";

export type User = { id: string; name: string; email: string; evaluation: boolean; profile: Profile | null };
export type Store = {
  user: User | null | undefined; cart: CartView | null; active: OrderView | undefined; setUser: (user: User | null) => void;
  refreshCart: () => Promise<void>; setCart: (cart: CartView | null) => void; setActive: (order: OrderView | undefined) => void;
};
const Context = createContext<Store | null>(null);
export function useStore() { return useContext(Context)!; }
export function useTracking(orderId?: string, enabled = true) {
  const [orders, setOrders] = useState<OrderView[] | undefined>();
  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource("/api/tracking" + (orderId ? `?order_id=${encodeURIComponent(orderId)}` : ""));
    source.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === "orders") setOrders(data.orders);
      if (data.type === "error" && data.code === "UNAUTHORIZED") source.close();
    };
    return () => source.close();
  }, [orderId, enabled]);
  return orders;
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [cart, setCart] = useState<CartView | null>(null);
  const [active, setActive] = useState<OrderView>();
  const [problem, setProblem] = useState(false);
  const tracked = useTracking(undefined, Boolean(user?.profile));
  useEffect(() => {
    api<User>("/api/profile").then(setUser).catch(error => {
      if (error instanceof ApiError && error.status === 401) setUser(null);
      else setProblem(true);
    });
  }, []);
  const profileId = user?.profile?.userId;
  const profileRevision = user?.profile?.revision;
  const refreshCart = useCallback(async () => {
    setCart(profileId ? await api<CartView>("/api/cart") : null);
  }, [profileId, profileRevision]);
  useEffect(() => { void refreshCart().catch(() => setCart(null)); }, [refreshCart]);
  useEffect(() => {
    if (!user) setActive(undefined);
    else if (tracked) setActive(tracked.find(order => !["DELIVERED", "CANCELLED"].includes(order.status)));
  }, [user, tracked]);
  const value = useMemo(() => ({ user, cart, active, setUser, refreshCart, setCart, setActive }), [user, cart, active, refreshCart]);
  if (problem) return <main className="center-card"><h1>Service unavailable</h1><p>Twiggy Genie could not connect.</p><button className="button" onClick={() => location.reload()}>Try again</button></main>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
