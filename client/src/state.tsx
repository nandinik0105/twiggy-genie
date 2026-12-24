import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Profile } from "@prisma/client";
import type { CartView, OrderView } from "../../server/src/commerce.js";
import { api, ApiError } from "./api.js";

export type User = { id: string; name: string; email: string; evaluation: boolean; profile: Profile | null };
export type Store = {
  user: User | null | undefined; cart: CartView | null; active: OrderView | undefined; setUser: (user: User | null) => void;
  refreshCart: () => Promise<void>; setCart: (cart: CartView | null) => void; setActive: (order: OrderView | undefined) => void;
  cartError: boolean;
};
const Context = createContext<Store | null>(null);
export function useStore() { return useContext(Context)!; }
export function useTracking(orderId?: string, enabled = true, owner?: string) {
  const key = JSON.stringify([owner, orderId]);
  const [snapshot, setSnapshot] = useState<{ key: string; orders: OrderView[] }>();
  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource("/api/tracking" + (orderId ? `?order_id=${encodeURIComponent(orderId)}` : ""));
    source.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === "orders") setSnapshot({ key, orders: data.orders });
      if (data.type === "error" && data.code === "UNAUTHORIZED") source.close();
    };
    return () => source.close();
  }, [orderId, enabled, key]);
  return enabled && snapshot?.key === key ? snapshot.orders : undefined;
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, storeUser] = useState<User | null>();
  const [cart, storeCart] = useState<CartView | null>(null);
  const [active, storeActive] = useState<OrderView>();
  const [cartError, setCartError] = useState(false);
  const [problem, setProblem] = useState(false);
  const owner = useRef<string | undefined>(undefined);
  const seenProfile = useRef<number | undefined>(undefined);
  const channel = useRef<BroadcastChannel | null>(null);
  const revisionRequest = useRef(0);
  const acceptUser = useCallback((next: User | null, broadcast = false) => {
    const changed = owner.current !== next?.id || seenProfile.current !== next?.profile?.revision;
    if (owner.current !== next?.id) {
      owner.current = next?.id;
      revisionRequest.current++;
      storeCart(null);
      storeActive(undefined);
      setCartError(false);
    }
    seenProfile.current = next?.profile?.revision;
    if (broadcast && changed) channel.current?.postMessage("session-changed");
    storeUser(next);
  }, []);
  const setUser = useCallback((next: User | null) => acceptUser(next, true), [acceptUser]);
  const tracked = useTracking(undefined, Boolean(user?.profile), user?.id);
  useEffect(() => {
    let alive = true;
    async function resolveUser(initial = false) {
      const previousOwner = owner.current;
      try {
        const next = await api<User>("/api/profile");
        if (alive && previousOwner === owner.current) acceptUser(next);
      } catch (error) {
        if (!alive || previousOwner !== owner.current) return;
        if (error instanceof ApiError && error.status === 401) acceptUser(null);
        else if (initial) setProblem(true);
      }
    }
    void resolveUser(true);
    const sync = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("twiggy-session");
    channel.current = sync;
    if (sync) sync.onmessage = () => void resolveUser();
    const focus = () => void resolveUser();
    window.addEventListener("focus", focus);
    return () => { alive = false; sync?.close(); channel.current = null; window.removeEventListener("focus", focus); };
  }, [acceptUser]);
  const profileId = user?.profile?.userId;
  const profileRevision = user?.profile?.revision;
  const userId = user?.id;
  const setCart = useCallback((next: CartView | null) => {
    if (owner.current !== userId) return;
    storeCart(previous => next && previous && previous.cart_id === next.cart_id && previous.revision > next.revision ? previous : next);
  }, [userId]);
  const setActive = useCallback((next: OrderView | undefined) => {
    if (owner.current === userId) storeActive(next);
  }, [userId]);
  const refreshCart = useCallback(async () => {
    if (!profileId) { setCart(null); return; }
    const request = ++revisionRequest.current;
    try {
      const next = await api<CartView & { account_id: string }>("/api/cart");
      if (owner.current === userId && next.account_id && next.account_id !== userId) {
        const current = await api<User>("/api/profile");
        if (owner.current === userId) acceptUser(current);
        return;
      }
      if (owner.current === userId && request === revisionRequest.current) { setCart(next); setCartError(false); }
    } catch (error) {
      if (owner.current === userId && request === revisionRequest.current) {
        if (error instanceof ApiError && error.status === 401) acceptUser(null);
        else setCartError(true);
      }
      throw error;
    }
  }, [profileId, userId, setCart, acceptUser]);
  useEffect(() => {
    const refresh = () => void refreshCart().catch(() => undefined);
    refresh();
    if (!profileId) return;
    const interval = window.setInterval(refresh, 4000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [refreshCart, profileRevision, profileId]);
  useEffect(() => {
    if (!user) setActive(undefined);
    else if (tracked) setActive(tracked.find(order => !["DELIVERED", "CANCELLED"].includes(order.status)));
  }, [user, tracked, setActive]);
  const value = useMemo(() => ({ user, cart, active, setUser, refreshCart, setCart, setActive, cartError }),
    [user, cart, active, setUser, refreshCart, setCart, setActive, cartError]);
  if (problem) return <main className="center-card"><h1>Service unavailable</h1><p>Twiggy Genie could not connect.</p><button className="button" onClick={() => location.reload()}>Try again</button></main>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
