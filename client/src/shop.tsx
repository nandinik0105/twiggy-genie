import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Clock3, Leaf, Minus, Plus, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Star, Trash2, Utensils, X } from "lucide-react";
import type { z } from "zod";
import type { CartView, OrderView, dishSchema, restaurantSchema, previewSchema, stageSchema } from "../../server/src/commerce.js";
import { api, messageFor, money, statusLabel } from "./api.js";
import { Notice, Spinner } from "./shell.js";
import { useStore, useTracking } from "./state.js";
import { CatalogueSearch, rememberSearch } from "./catalogue-search.js";

export type Dish = z.output<typeof dishSchema>;
export type Restaurant = z.output<typeof restaurantSchema>;
type View = z.output<typeof previewSchema> | z.output<typeof stageSchema>;
export type Edit = { operation: "add" | "set" | "remove" | "clear"; dish_id?: string; quantity?: number };

function useCatalogueQuery<T>(path: string, profileKey: string, constraintsKey: string) {
  const key = JSON.stringify([path, profileKey]);
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    let current = true;
    // Keep mounted results during a draft-constraint refresh for the same query and profile.
    setResult(previous => previous?.key === key && previous.error ? { key, data: previous.data } : previous);
    void api<T>(path).then(data => {
      if (current) setResult({ key, data });
    }).catch(reason => {
      if (current) setResult(previous => ({
        key, data: previous?.key === key ? previous.data : undefined, error: messageFor(reason)
      }));
    });
    return () => { current = false; };
  }, [key, path, constraintsKey]);
  return result?.key === key ? result : undefined;
}

export function useCartEdit() {
  const { cart, setCart, refreshCart } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function edit(change: Edit) {
    setBusy(true); setError("");
    try { setCart(await api<CartView>("/api/cart", "PATCH", { ...change, expected_revision: cart?.revision })); return true; }
    catch (reason) { setError(messageFor(reason)); void refreshCart().catch(() => undefined); return false; }
    finally { setBusy(false); }
  }
  return { busy, error, edit };
}
export function DishRow({ dish, available = true, compact = false }: { dish: Dish; available?: boolean; compact?: boolean }) {
  const { edit, busy, error } = useCartEdit();
  const [added, setAdded] = useState(false);
  const { cart } = useStore();
  const count = cart?.items.find(item => item.dish_id === dish.dish_id)?.quantity ?? 0;
  return <div className={`dish-row${compact ? " dish-compact" : ""}`}>
    <div className={`dish-icon ${dish.diet}`} aria-hidden="true">{dish.diet === "veg" ? <Leaf size={20} /> : <Utensils size={20} />}</div>
    <div className="dish-info"><h3>{dish.name}</h3><span className="dish-facts"><span>{statusLabel(dish.diet)}</span>
      {dish.jain_friendly && <span>Jain-friendly</span>}<span>Spice {dish.spice_level}/5</span></span>
      <p>{dish.allergens_known ? dish.allergens.length ? `Contains ${dish.allergens.map(item => item.replaceAll("_", " ")).join(", ")}` : "Catalogue lists no allergens" : "Allergen details unavailable"}</p>
      <Notice>{error}</Notice>
    </div>
    <div className="dish-price"><b>{money(dish.price)}</b><small><Clock3 size={13} /> {dish.estimated_delivery_minutes} min</small></div>
    <button type="button" className="button secondary small dish-add" disabled={!available || busy} aria-label={`Add ${dish.name}`} onClick={async () => {
      setAdded(await edit({ operation: "add", dish_id: dish.dish_id }));
    }}>{added && count ? <Check size={17} /> : <Plus size={17} />} {count || (compact ? "" : "Add")}</button>
  </div>;
}
export function RestaurantCard({ restaurant, compact = false }: { restaurant: Restaurant; compact?: boolean }) {
  return <article className={`restaurant-card ${compact ? "compact" : ""}`}>
    <div className="restaurant-top"><div className="restaurant-icon" aria-hidden="true"><Utensils size={22} /></div>
      <div><span className="overline">{restaurant.cuisine}</span><h3><Link to={`/explore/${restaurant.restaurant_id}`}>{restaurant.name}</Link></h3></div>
      <span className="rating"><Star size={14} fill="currentColor" /> {restaurant.rating.toFixed(1)}</span></div>
    <div className="restaurant-meta"><span className={restaurant.open_now ? "open-status" : "closed-status"}>{restaurant.open_now ? "Accepting orders" : "Closed"}</span>
      {restaurant.estimated_delivery_minutes !== null && <span><Clock3 size={14} /> From {restaurant.estimated_delivery_minutes} min</span>}</div>
    <div className="restaurant-dishes">
      {restaurant.matching_dishes.slice(0, compact ? 2 : 3).map(dish => <DishRow compact key={dish.dish_id} dish={dish} available={restaurant.open_now} />)}
    </div>
    <Link className="text-link card-link" to={`/explore/${restaurant.restaurant_id}`}>See menu <ArrowRight size={16} /></Link>
  </article>;
}
export function Explore() {
  const { user, cart } = useStore();
  const draftEdit = useCartEdit();
  const navigate = useNavigate();
  const form = useRef<HTMLFormElement>(null);
  const [filterDraft, setFilterDraft] = useState("open_now=false");
  const [showFilters, setShowFilters] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [page, setPage] = useState(0);
  const [params, setParams] = useState("open_now=false");
  const draft = cart?.constraints;
  const profileKey = JSON.stringify([user?.id, user?.profile?.revision]);
  const constraintsKey = JSON.stringify(draft ?? {});
  const query = new URLSearchParams(params);
  query.set("offset", String(page * 9));
  query.set("limit", "9");
  const results = useCatalogueQuery<{ restaurants: Restaurant[] }>(`/api/restaurants?${query}`, profileKey, constraintsKey);
  const rows = results?.data?.restaurants;
  const error = results?.error;
  const restrictions = draft ? [
    draft.max_budget !== undefined && money(draft.max_budget) + " maximum",
    draft.max_eta !== undefined && draft.max_eta + " min maximum",
    draft.diet && statusLabel(draft.diet),
    draft.jain_friendly && "Jain-friendly",
    draft.nonveg_only && "Non-vegetarian dishes",
    draft.exclude_allergens?.length && "Excludes " + draft.exclude_allergens.join(", "),
    draft.min_spice !== undefined && "Minimum spice " + draft.min_spice,
    draft.max_spice !== undefined && "Maximum spice " + draft.max_spice,
    draft.allergen_clarification_required && "Allergen clarification needed"
  ].filter(Boolean).join(" · ") : "";
  function searchParams(target: HTMLFormElement | null) {
    const values = new URLSearchParams();
    if (target) for (const [key, value] of new FormData(target)) {
      if (typeof value === "string" && value.trim()) values.set(key, value.trim());
    }
    return values;
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = searchParams(event.currentTarget);
    rememberSearch(user?.id ?? "", values.get("query") ?? "");
    setPage(0); setParams(values.toString());
  }
  return <section className="page-width"><div className="page-heading"><span className="eyebrow">{user?.profile?.city}</span><h1>Explore restaurants</h1>
    <p>Discover dishes that fit your saved dietary, allergy and budget settings.</p></div>
    {user?.profile && <p className="profile-strip"><ShieldCheck size={18} aria-hidden="true" /> <span>Delivery profile · {statusLabel(user.profile.diet)} · {money(user.profile.budgetPaise / 100)} budget
      {user.profile.allergens.length > 0 && ` · Excludes ${user.profile.allergens.join(", ")}`}</span></p>}
    {restrictions && <div className="panel group-panel">
      <p>Current order request · {restrictions}</p>
      {cart?.items.length === 0 && <button type="button" className="button secondary" disabled={draftEdit.busy}
        onClick={() => void draftEdit.edit({ operation: "clear" })}>Clear request filters</button>}
      <Notice>{draftEdit.error}</Notice>
    </div>}
    <form ref={form} className="filters panel" onSubmit={search} onChange={event => {
      const next = searchParams(event.currentTarget);
      next.delete("query");
      setFilterDraft(next.toString());
    }}>
      <CatalogueSearch key={(user?.id ?? "") + ":" + formVersion} owner={user?.id ?? ""} filters={filterDraft}
        identity={JSON.stringify([profileKey, constraintsKey])}
        choose={option => {
          const next = searchParams(form.current);
          rememberSearch(user?.id ?? "", typeof option === "string" ? option : option.name);
          if (typeof option === "string") {
            next.set("query", option);
            setPage(0); setParams(next.toString());
            return;
          }
          next.delete("query");
          if (option.type === "restaurant") {
            navigate("/explore/" + encodeURIComponent(option.restaurant_id) + "?" + next);
            return;
          }
          if (option.type === "dish") next.set("dish_name", option.name);
          else {
            const cuisine = form.current?.elements.namedItem("cuisine");
            if (cuisine instanceof HTMLInputElement) cuisine.value = option.name;
            next.set("cuisine", option.name);
          }
          setPage(0); setParams(next.toString());
        }} />
      <div className="filter-actions">
        <button className="button"><Search size={17} /> Search</button>
        <button type="button" className="button secondary filter-toggle" aria-expanded={showFilters} aria-controls="restaurant-filters"
          onClick={() => setShowFilters(value => !value)}><SlidersHorizontal size={16} /> Filters</button>
      </div>
      <div id="restaurant-filters" className={`filter-fields${showFilters ? " expanded" : ""}`}>
      <label>Min price (₹)<input type="number" name="min_price" min=".01" step=".01" placeholder="Any" /></label>
      <label>Max price (₹)<input type="number" name="max_price" min="1" placeholder="Any" /></label>
      <label>Max delivery (min)<input type="number" name="max_eta" min="1" max="180" placeholder="Any" /></label>
      <label>Availability<select name="open_now"><option value="false">Include closed</option><option value="true">Open now</option></select></label>
      <label>Cuisine<input name="cuisine" placeholder="Any cuisine" /></label>
      <label>Minimum rating<input type="number" name="min_rating" min="0" max="5" step=".1" placeholder="Any" /></label>
      <label>Diet<select name="diet"><option value="">Saved profile</option><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option></select></label>
      <label>Minimum spice<input type="number" name="min_spice" min="0" max="5" placeholder="Any" /></label>
      <label>Maximum spice<input type="number" name="max_spice" min="0" max="5" placeholder="Any" /></label>
      <button type="reset" className="button secondary" onClick={() => {
        setFormVersion(version => version + 1); setFilterDraft("open_now=false"); setPage(0); setParams("open_now=false");
      }}>Clear all filters</button>
      </div>
    </form>
    <Notice>{error}</Notice>{!rows && !error && <Spinner />}
    {rows && (rows.length ? <div className="restaurant-grid">{rows.map(restaurant => <RestaurantCard restaurant={restaurant} key={restaurant.restaurant_id} />)}</div>
      : <div className="empty panel"><Search /><h2>No matching restaurants</h2>
        {new URLSearchParams(params).get("open_now") === "true" ? <>
          <p>No open restaurants match your filters.</p>
          <button type="button" className="button secondary" onClick={() => {
            const availability = form.current?.elements.namedItem("open_now");
            if (availability instanceof HTMLSelectElement) availability.value = "false";
            const next = new URLSearchParams(params); next.set("open_now", "false");
            const draft = searchParams(form.current); draft.delete("query");
            setFilterDraft(draft.toString()); setPage(0); setParams(next.toString());
          }}>Include closed restaurants</button>
        </> : <p>Try another dish or adjust your filters. Your saved preferences and active cart limits still apply.</p>}
      </div>)}
    {rows && (page > 0 || rows.length === 9) && <div className="pagination">
      <button className="button secondary" disabled={!page} onClick={() => setPage(page - 1)}><ArrowLeft size={16} /> Previous</button>
      <span>Page {page + 1}</span><button className="button secondary" disabled={rows.length < 9} onClick={() => setPage(page + 1)}>Next <ArrowRight size={16} /></button></div>}
  </section>;
}
export function MenuPage() {
  const { id } = useParams();
  const [filters] = useSearchParams();
  const { user, cart } = useStore();
  const params = new URLSearchParams(filters);
  params.set("limit", "30");
  const result = useCatalogueQuery<{ restaurant: Restaurant }>(`/api/restaurants/${id}/menu?${params}`,
    JSON.stringify([user?.id, user?.profile?.revision]), JSON.stringify(cart?.constraints ?? {}));
  const restaurant = result?.data?.restaurant;
  const error = result?.error;
  return <section className="page-width narrow"><Link className="text-link back" to="/explore"><ArrowLeft size={17} /> Explore restaurants</Link>
    <Notice>{error}</Notice>{!restaurant && !error && <Spinner />}
    {restaurant && <><div className="page-heading"><span className="eyebrow">{restaurant.cuisine} · {restaurant.city}</span><h1>{restaurant.name}</h1>
      <p>{restaurant.open_now ? "Accepting orders" : "Closed"} · {restaurant.rating.toFixed(1)} restaurant rating</p></div>
      <div className="panel menu-list"><h2>Menu</h2>{restaurant.matching_dishes.length === 0 && <p>No dishes match your saved preferences.</p>}
        {restaurant.matching_dishes.map(dish => <DishRow key={dish.dish_id} dish={dish} available={restaurant.open_now} />)}</div></>}
  </section>;
}
export function Shield({ cart, confirmation }: { cart: CartView; confirmation?: string }) {
  return <section className="safety"><h3><ShieldCheck size={19} /> Genie Safety Shield</h3>
    {cart.safety_checks.length ? <ul>{cart.safety_checks.map(check => {
      const unknown = check.code === "ALLERGEN_UNKNOWN";
      const Icon = unknown ? CircleHelp : check.ok ? Check : X;
      return <li key={check.key} className={unknown ? "unknown" : check.ok ? "passed" : "failed"}>
        <Icon size={16} aria-hidden="true" /><span><b>{unknown ? "Unknown" : check.ok ? "Passed" : "Blocked"}</b> · {check.message}</span>
      </li>;
    })}</ul> : <p>Checks appear after you add food.</p>}
    <p className="safety-approval">{confirmation ?? "Approval required at checkout"}</p>
    {cart.safety_checks.length > 0 && <small>Allergen checks use catalogue data. Cross-contact is possible.</small>}
  </section>;
}

export function QuoteSummary({ cart, expiresAt, second }: { cart: CartView; expiresAt: string; second: boolean }) {
  return <>
    <h3>{second ? "Second approval required" : "Order ready to review"}</h3>
    <p>{cart.restaurant?.name} · Simulated delivery</p>
    <ul className="quote-items">{cart.items.map(item =>
      <li key={item.dish_id}><span>{item.quantity} × {item.name}</span><b>{money(item.price * item.quantity)}</b></li>)}</ul>
    <dl className="quote-facts">
      <div><dt>Total including fees</dt><dd>{money(cart.total)}</dd></div>
      <div><dt>Estimated delivery</dt><dd>{cart.estimated_delivery_minutes} min</dd></div>
    </dl>
    <p className="quote-expiry"><Clock3 size={15} aria-hidden="true" /> Expires at{" "}
      <time dateTime={expiresAt}>{new Date(expiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</time> IST</p>
  </>;
}

export function useQuoteExpired(expiresAt?: string) {
  const [expiredQuote, setExpiredQuote] = useState<string>();
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(() => setExpiredQuote(expiresAt), Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  return Boolean(expiresAt && (expiredQuote === expiresAt || Date.parse(expiresAt) <= Date.now()));
}
export function CartPanel({ standalone = false }: { standalone?: boolean }) {
  const { cart, setActive, refreshCart, cartError } = useStore();
  const [preview, setPreview] = useState<View>();
  const [quoteRevision, setQuoteRevision] = useState<number>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const quoteExpired = useQuoteExpired(preview?.expires_at);
  const controls = useCartEdit();
  const navigate = useNavigate();
  if (!cart) return <div className="cart-panel"><h2>Your cart</h2>{cartError ?
    <button className="button secondary" onClick={() => void refreshCart().catch(() => undefined)}>Retry loading cart</button> : <Spinner />}</div>;
  const current = cart;
  const validPreview = preview && !cartError && quoteRevision === current.revision && preview.total === current.total && !quoteExpired;
  const stage2 = Boolean(preview && "code" in preview);
  async function checkout() {
    setBusy(true); setError("");
    try {
      if (!validPreview) {
        const quote = await api<z.output<typeof previewSchema>>("/api/cart/preview", "POST", { expected_revision: current.revision });
        setPreview(quote);
        setQuoteRevision(quote.cart.revision);
      } else {
        const result = await api<OrderView | z.output<typeof stageSchema>>("/api/orders", "POST", { confirmation_id: preview.confirmation_id });
        if ("code" in result) setPreview(result);
        else { setPreview(undefined); setActive(result); await refreshCart(); navigate(`/orders/${result.order_id}`); }
      }
    } catch (reason) { setError(messageFor(reason)); setPreview(undefined); void refreshCart().catch(() => undefined); }
    finally { setBusy(false); }
  }
  return <aside className={`cart-panel ${standalone ? "standalone panel" : ""}`} aria-label="Live cart">
    <div className="cart-heading"><span className="cart-mark"><ShoppingBag size={19} /></span><div><h2>Your cart</h2>
      <small>{cart.restaurant?.name ?? "Ready when you are"}</small></div></div>
    {!cart.items.length ? <div className="cart-empty"><ShoppingBag size={34} /><h3>Your cart is empty</h3><p>Add a dish from Genie or explore a menu.</p><Link to="/explore" className="text-link">Explore restaurants <ArrowRight size={15} /></Link></div> : <>
      <div className="cart-items">{cart.items.map(item => <div className="cart-item" key={item.dish_id}>
        <div className="dish-icon" aria-hidden="true"><Utensils size={16} /></div><div><b>{item.name}</b><small>{money(item.price)} each</small>
          <div className="stepper"><button type="button" disabled={controls.busy} aria-label={`Decrease ${item.name}`} onClick={() => void controls.edit({
            operation: item.quantity === 1 ? "remove" : "set", dish_id: item.dish_id, quantity: Math.max(1, item.quantity - 1)
          })}><Minus size={14} /></button><span>{item.quantity}</span><button type="button" disabled={controls.busy} aria-label={`Increase ${item.name}`} onClick={() =>
            void controls.edit({ operation: "set", dish_id: item.dish_id, quantity: item.quantity + 1 })}><Plus size={14} /></button></div></div>
        <button className="icon" aria-label={`Remove ${item.name}`} disabled={controls.busy} onClick={() => void controls.edit({ operation: "remove", dish_id: item.dish_id })}><Trash2 size={17} /></button>
      </div>)}</div>
      <button className="quiet clear-cart" disabled={controls.busy} onClick={() => void controls.edit({ operation: "clear" })}>Clear cart</button>
      <dl className="cart-totals"><div><dt>Subtotal</dt><dd>{money(cart.subtotal)}</dd></div><div><dt>Delivery fee</dt><dd>{money(cart.fees)}</dd></div>
        <div className="total"><dt>Total</dt><dd>{money(cart.total)}</dd></div><div><dt>Remaining budget</dt><dd>{money(cart.remaining_budget)}</dd></div>
        <div><dt>Estimated delivery</dt><dd>{cart.estimated_delivery_minutes} min</dd></div></dl>
    </>}
    <Shield cart={cart} confirmation={validPreview ? stage2 ? "Second approval required" : "Preview ready for approval" : undefined} />
    <Notice>{error || controls.error}</Notice>
    {cart.items.length > 0 && <>
      {preview && !validPreview && <p className="checkout-copy" role="status">{quoteExpired ? "This preview expired." : "This preview is out of date."} Preview the current cart to continue.</p>}
      <div className={validPreview ? "quote manual-quote" : undefined}>
        {validPreview && <QuoteSummary cart={cart} expiresAt={preview.expires_at} second={stage2} />}
        <button className="button checkout" disabled={busy || Boolean(cartError) || cart.safety_checks.some(check => !check.ok)} onClick={() => void checkout()}>
          {busy ? "Checking…" : validPreview ? `${stage2 ? "Confirm again" : "Confirm order"} · ${money(preview.total)}` : "Preview order"}<ArrowRight size={17} />
        </button>
      </div></>}
  </aside>;
}
export function CartPage() {
  return <section className="page-width narrow"><div className="page-heading"><h1>Cart & checkout</h1><p>Review your items, total and delivery estimate before you approve.</p></div><CartPanel standalone /></section>;
}
export function Orders() {
  const live = useTracking();
  const [history, setHistory] = useState<OrderView[]>();
  const [error, setError] = useState("");
  useEffect(() => { void api<{ orders: OrderView[] }>("/api/orders").then(data => setHistory(data.orders)).catch(reason => setError(messageFor(reason))); }, []);
  const orders = live ?? history;
  return <section className="page-width narrow"><div className="page-heading"><span className="eyebrow">Simulated delivery</span><h1>Order history</h1>
    <p>Follow current deliveries and review past orders.</p></div><Notice>{error}</Notice>
    {!orders && !error && <Spinner />}
    {orders?.length === 0 && <div className="empty panel"><ShoppingBag /><h2>No orders yet</h2><Link className="button" to="/genie">Start with Genie</Link></div>}
    <div className="order-list">{orders?.map(order => <Link key={order.order_id} className="order-row panel" to={`/orders/${order.order_id}`}>
      <div><h3>{order.restaurant}</h3><p>{order.items.map(item => `${item.quantity} × ${item.name}`).join(", ")}</p></div>
      <div><b>{money(order.total)}</b><span>{statusLabel(order.status)}</span></div><ArrowRight size={17} />
    </Link>)}</div>
  </section>;
}
export function OrderTimeline({ order }: { order: OrderView }) {
  const stages = order.status === "CANCELLED" ? [...new Set([...order.events.map(event => event.status), "CANCELLED"])] :
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  return <ol className="delivery-steps">{stages.map(status => {
    const event = order.events.find(row => row.status === status);
    const current = status === order.status;
    return <li key={status} aria-current={current ? "step" : undefined}
      className={`${event ? "complete" : "upcoming"}${status === "CANCELLED" ? " cancelled" : ""}`}>
      <span className="delivery-marker" aria-hidden="true">{event && (status === "CANCELLED" ? <X size={15} /> : <Check size={15} />)}</span>
      <div><b>{statusLabel(status)}</b>{event && <time dateTime={event.at}>{new Date(event.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time>}</div>
      {current && <small className="delivery-current">Current status</small>}
    </li>;
  })}</ol>;
}
export function Tracking() {
  const { id } = useParams();
  const live = useTracking(id);
  const [record, setRecord] = useState<OrderView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api<OrderView>(`/api/orders/${id}`).then(setRecord).catch(reason => setError(messageFor(reason))); }, [id]);
  const order = record?.status === "CANCELLED" ? record : live?.[0] ?? record;
  return <section className="page-width narrow"><Link className="text-link back" to="/orders"><ArrowLeft size={16} /> Order history</Link>
    <div className="page-heading"><span className="eyebrow">Simulated delivery</span><h1>{order ? statusLabel(order.status) : "Track order"}</h1>
      {order && <p>{order.restaurant} · {money(order.total)} · Original ETA {order.estimated_delivery_minutes} min</p>}</div>
    <Notice>{error}</Notice>{!order && !error && <Spinner />}
    {order && <div className="panel tracking"><h2>Delivery timeline</h2>
      <OrderTimeline order={order} />
      <h3>Items</h3><ul className="tracking-items">{order.items.map(item => <li key={item.dish_id}>{item.quantity} × {item.name}<b>{money(item.price * item.quantity)}</b></li>)}</ul>
      {["PLACED", "ACCEPTED"].includes(order.status) && <button className="button secondary" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try { setRecord(await api<OrderView>(`/api/orders/${id}/cancel`, "POST")); }
        catch (reason) { setError(messageFor(reason)); }
        finally { setBusy(false); }
      }}>{busy ? "Cancelling…" : "Cancel simulated order"}</button>}
    </div>}
  </section>;
}
