import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, messageFor, money, statusLabel } from "./api.js";
import type { getGroup, groupMenu, listGroups, previewGroup } from "../../server/src/groups.js";
import { Notice, Spinner } from "./shell.js";
import { useStore } from "./state.js";

type Group = Awaited<ReturnType<typeof getGroup>>;
type Summary = Awaited<ReturnType<typeof listGroups>>[number];
type MenuDish = Awaited<ReturnType<typeof groupMenu>>[number];
type Quote = Awaited<ReturnType<typeof previewGroup>>;
type Restaurant = { restaurant_id: string; name: string; open_now: boolean };
type Invitation = { url: string | null; expires_at: string | null };

export function Groups() {
  const { user } = useStore();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<Summary[]>();
  const [restaurants, setRestaurants] = useState<Restaurant[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.all([
      api<{ groups: Summary[] }>("/api/groups"),
      api<{ restaurants: Restaurant[] }>("/api/restaurants?open_now=false&limit=30")
    ]).then(([owned, matches]) => {
      if (current) { setGroups(owned.groups); setRestaurants(matches.restaurants); }
    }).catch(reason => { if (current) setError(messageFor(reason)); });
    return () => { current = false; };
  }, [user?.id, user?.profile?.revision]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const budget = Number(form.get("budget"));
    const maximum = form.get("max_eta");
    const excludes = String(form.get("allergens")).split(",").map(value => value.trim()).filter(Boolean);
    setBusy(true); setError("");
    try {
      const result = await api<{ id: string }>("/api/groups", "POST", {
        name: form.get("name"), restaurant_id: form.get("restaurant_id"), budget, restrictions: {
          diet: form.get("diet") || undefined, max_eta: maximum ? Number(maximum) : undefined,
          exclude_allergens: excludes.length ? excludes : undefined
        }
      });
      navigate("/groups/" + result.id);
    } catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  return <section className="page-width narrow">
    <div className="page-heading"><h1>Group orders</h1><p>Choose one restaurant, share a cart, and check out together.</p></div>
    <Notice>{error}</Notice>
    <form className="panel form-grid group-panel" onSubmit={create}>
      <h2 className="span-full">Start a group</h2>
      <label>Group name<input name="name" minLength={2} maxLength={60} placeholder="Friday lunch" required /></label>
      <label>Restaurant<select name="restaurant_id" required defaultValue="">
        <option value="" disabled>Choose a restaurant</option>
        {restaurants?.map(item => <option key={item.restaurant_id} value={item.restaurant_id}>{item.name}{item.open_now ? "" : " · Closed"}</option>)}
      </select></label>
      <label>Group budget (₹)<input name="budget" type="number" min=".01" step=".01" required
        max={(user?.profile?.budgetPaise ?? 0) / 100} defaultValue={(user?.profile?.budgetPaise ?? 0) / 100} /></label>
      <label>Shared diet<select name="diet"><option value="">Use each person’s saved diet</option><option value="veg">Vegetarian</option>
        <option value="jain">Jain</option><option value="eggetarian">Eggetarian</option></select></label>
      <label>Shared allergen exclusions<input name="allergens" maxLength={200} placeholder="Peanuts, milk" /></label>
      <label>Maximum delivery time (minutes)<input name="max_eta" type="number" min="1" max="180" placeholder="Any" /></label>
      <p className="span-full">Delivery uses your saved address in {user?.profile?.city}. Guests can see the city.</p>
      {restaurants?.length === 0 && <p className="span-full">No restaurants match your current cart and profile filters.</p>}
      <button className="button" disabled={busy || !restaurants?.length}>{busy ? "Creating…" : "Create group"}</button>
    </form>
    <h2>Your groups</h2>
    {!groups && !error && <Spinner />}
    {groups?.length === 0 && <p>You haven’t joined any groups yet.</p>}
    <div className="group-list">{groups?.map(group => <Link key={group.id} className="panel group-panel" to={"/groups/" + group.id}>
      <b>{group.name}</b><span>{group.restaurant} · {group.host ? "Host" : "Guest"} · {statusLabel(group.status)}</span>
    </Link>)}</div>
  </section>;
}

export function GroupPage() {
  const { id } = useParams();
  const { user } = useStore();
  return id && user ? <GroupDetail key={id + ":" + user.id} id={id} profileRevision={user.profile?.revision} /> : <Spinner />;
}

function GroupDetail({ id, profileRevision }: { id: string; profileRevision?: number }) {
  const root = "/api/groups/" + encodeURIComponent(id);
  const navigate = useNavigate();
  const [group, setGroup] = useState<Group>();
  const [menu, setMenu] = useState<MenuDish[]>();
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [menuError, setMenuError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const [invite, setInvite] = useState<Invitation>();
  const [copied, setCopied] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const next = await api<Group>(root);
      if (request.current === version) { setGroup(next); setLoadError(""); }
    } catch (reason) {
      if (request.current !== version) return;
      setLoadError(messageFor(reason));
      if ((reason as { status?: number }).status === 404 || (reason as { status?: number }).status === 401) {
        setGroup(undefined); setMenu(undefined); setQuote(undefined); setInvite(undefined);
      }
    }
  }, [root]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 3000);
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => { request.current++; window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [refresh]);
  const visibleRevision = group?.revision;
  const closed = group?.closed;
  useEffect(() => {
    if (visibleRevision === undefined || closed) return;
    let current = true;
    void api<{ dishes: MenuDish[] }>(root + "/menu").then(value => {
      if (current) { setMenu(value.dishes); setMenuError(""); }
    }).catch(reason => { if (current) setMenuError(messageFor(reason)); });
    return () => { current = false; };
  }, [root, profileRevision, visibleRevision, closed]);
  async function act(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); }
    catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); await refresh(); }
  }
  if (!group) return <section className="page-width narrow"><Link to="/groups">Back to group orders</Link>
    {loadError ? <Notice>{loadError}</Notice> : <Spinner />}</section>;
  const current = group;
  const mine = group.members.find(member => member.own);
  const checkoutReady = group.total > 0 && group.checks.every(check => check.ok);
  const liveQuote = quote && quote.revision === group.revision && quote.total === group.total && quote.eta === group.eta &&
    Date.parse(quote.expires_at) > Date.now() && checkoutReady ? quote : undefined;
  const canEdit = !group.closed && !busy && !loadError;
  async function edit(dishId: string, quantity: number) {
    await act(async () => {
      await api(root + "/items", "PATCH", { dish_id: dishId, quantity, revision: current.revision });
    });
  }
  async function checkout() {
    await act(async () => {
      if (!liveQuote) {
        setQuote(await api<Quote>(root + "/preview", "POST", { revision: current.revision }));
        return;
      }
      setQuote(undefined);
      const result = await api<Quote | { order: NonNullable<Group["order"]> }>(root + "/checkout", "POST",
        { confirmation_id: liveQuote.confirmation_id, stage: liveQuote.stage });
      if (!("order" in result)) setQuote(result);
    });
  }
  async function shareInvitation(revoke: boolean) {
    setCopied(false);
    await act(async () => {
      if (revoke) { await api(root + "/invitation", "DELETE"); setInvite(undefined); }
      else setInvite(await api<Invitation>(root + "/invitation", "POST"));
    });
  }
  const allowedInvite = invite?.url && invite.expires_at && invite.expires_at === group.invite_expires_at &&
    Date.parse(invite.expires_at) > Date.now() ? invite.url : null;
  return <section className="page-width group-page">
    <Link className="text-link" to="/groups">Back to group orders</Link>
    <div className="page-heading"><h1>{group.name}</h1><p>{group.restaurant} · {group.city} · {group.host ? "Host" : "Guest"} · Shared cart</p></div>
    <Notice>{loadError || error}</Notice>
    {group.order && <section className="panel group-panel" aria-label="Group delivery">
      <h2>{statusLabel(group.order.status)}</h2><p>Simulated group delivery · {money(group.order.total)}</p>
      <ol>{group.order.events.map(event => <li key={event.status}>{statusLabel(event.status)} · <time dateTime={event.at}>
        {new Date(event.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}</time></li>)}</ol>
      {group.host && <Link className="text-link" to={"/orders/" + group.order.order_id}>Open order tracking</Link>}
    </section>}
    <div className="group-layout">
      {!group.order && <section className="panel group-panel" aria-label="Shared cart">
        <h2>Shared cart</h2>
        {group.members.map(member => <article className="group-member" key={member.id}>
          <div className="group-row"><b>{member.name}{member.own ? " (you)" : ""}</b><span>{money(member.subtotal)}</span></div>
          {member.items.length === 0 && <p>No dishes yet</p>}
          {member.items.map(item => <div className="group-row" key={item.id}>
            <span>{item.quantity} × {item.name}{!item.eligible && !current.closed ? " · Review safety settings" : ""}</span>
            {member.own && !current.closed && <div className="group-actions">
              <button type="button" className="button secondary small" aria-label={"Decrease " + item.name} disabled={!canEdit}
                onClick={() => void edit(item.id, item.quantity - 1)}>−</button>
              <button type="button" className="button secondary small" aria-label={"Increase " + item.name}
                disabled={!canEdit || !item.eligible || item.quantity >= 50} onClick={() => void edit(item.id, item.quantity + 1)}>+</button>
              <button type="button" className="text-link" aria-label={"Remove " + item.name}
                disabled={!canEdit} onClick={() => void edit(item.id, 0)}>Remove</button>
            </div>}
          </div>)}
          {group.host && !member.host && !group.closed && <button className="text-link" disabled={!canEdit}
            onClick={() => void act(() => api(root + "/members/" + encodeURIComponent(member.id), "DELETE"))}>Remove {member.name}</button>}
        </article>)}
        <p>Items {money(group.subtotal)} · Delivery {money(group.fees)} · Group budget {money(group.budget)}</p>
        <p><strong>Total {money(group.total)}</strong>{group.eta !== null && " · " + group.eta + " min estimated"}</p>
        {!group.closed && group.checks.filter(check => !check.ok).map(check => <p key={check.key} className="closed-status">{check.message}</p>)}
        {!group.closed && group.host && <>
          {liveQuote && <p role="status">{liveQuote.stage === 2 ? "Second approval required" : "Preview ready"} · {money(liveQuote.total)}
            {liveQuote.eta !== null && " · " + liveQuote.eta + " min"}</p>}
          {quote && !liveQuote && <p role="status">This preview expired or changed. Review the cart and preview again.</p>}
          <div className="group-actions">
            <button type="button" className="button" disabled={!canEdit || !checkoutReady} onClick={() => void checkout()}>
              {!liveQuote ? "Preview group order" : liveQuote.stage === 2 ? "Confirm again" : "Confirm simulated group order"}
            </button>
            {liveQuote && <button type="button" className="button secondary" onClick={() => setQuote(undefined)}>Dismiss preview</button>}
          </div>
        </>}
        {!group.closed && !group.host && <p>The host reviews and places the group order.</p>}
        {group.closed && !group.order && <p>The host closed this group.</p>}
      </section>}
      {!group.closed && <div className="group-list">
        {group.host && <section className="panel group-panel">
          <h2>Invite friends</h2>
          <p>Invite links expire after 24 hours. Creating a new link revokes the previous link.</p>
          <div className="group-actions">
            <button className="button secondary" disabled={!canEdit} onClick={() => void shareInvitation(false)}>
              {group.invite_expires_at && Date.parse(group.invite_expires_at) > Date.now() ? "Regenerate link" : "Create invite link"}
            </button>
            {group.invite_expires_at && <button className="button secondary" disabled={!canEdit}
              onClick={() => void shareInvitation(true)}>Revoke link</button>}
          </div>
          {allowedInvite && <div className="group-actions"><label>Invitation link<input readOnly value={allowedInvite} onFocus={event => event.currentTarget.select()} /></label>
            <button className="button secondary" onClick={async () => {
              try { await navigator.clipboard.writeText(allowedInvite); setCopied(true); }
              catch { setError("Select and copy the invitation link."); }
            }}>{copied ? "Copied" : "Copy link"}</button>
            {typeof navigator.share === "function" && <button className="button secondary" onClick={() => {
              void navigator.share({ title: current.name, url: allowedInvite }).catch(() => undefined);
            }}>Share link</button>}</div>}
          <form className="group-actions" onSubmit={event => {
            event.preventDefault();
            const budget = Number(new FormData(event.currentTarget).get("budget"));
            void act(() => api(root, "PATCH", { budget }));
          }}>
            <label>Group budget (₹)<input key={group.budget} name="budget" type="number" min=".01" step=".01" defaultValue={group.budget} required /></label>
            <button className="button secondary" disabled={!canEdit}>Update budget</button>
          </form>
          <button className="text-link" disabled={!canEdit} onClick={() => {
            if (window.confirm("Close this group and disable its invitation and checkout?")) void act(() => api(root + "/close", "POST"));
          }}>Close group</button>
        </section>}
        <section className="panel group-panel" aria-label="Group menu">
          <h2>Your eligible dishes</h2>
          <Notice>{menuError}</Notice>
          {!menu && !menuError && <Spinner />}
          {menu?.length === 0 && <p>No dishes match your profile and the shared restrictions.</p>}
          {menu?.map(dish => {
            const count = mine?.items.find(item => item.id === dish.dish_id)?.quantity ?? 0;
            return <div className="group-row" key={dish.dish_id}><div><b>{dish.name}</b><small>
              {money(dish.price)} · {statusLabel(dish.diet)} · Spice {dish.spice_level}/5
            </small></div><button className="button secondary small" disabled={!canEdit || count >= 50}
              aria-label={"Add " + dish.name + " to group"} onClick={() => void edit(dish.dish_id, count + 1)}>Add</button></div>;
          })}
        </section>
        {!group.host && mine && <button className="text-link" disabled={!canEdit} onClick={() => {
          if (window.confirm("Leave this group and remove your dishes?")) void act(async () => {
            await api(root + "/members/" + encodeURIComponent(mine.id), "DELETE");
            navigate("/groups", { replace: true });
          });
        }}>Leave group</button>}
      </div>}
    </div>
  </section>;
}
