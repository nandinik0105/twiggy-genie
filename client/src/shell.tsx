import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BadgeCheck, ChevronRight, Clock3, Code2, Compass, Menu, MessageCircle, Package, Pause, Play, Plus, ShoppingBag, Sparkles, Trash2, UserRound, UsersRound, Utensils, X } from "lucide-react";
import { api, ApiError, messageFor, statusLabel } from "./api.js";
import { useStore } from "./state.js";
import { Notifications } from "./notifications.js";

export const foodPhoto = "/images/paneer-bowl.png";
const heroPhotos = [
  { src: "/images/paneer-bowl-hero.webp", name: "Paneer tikka bowl", alt: "Paneer tikka and basmati rice with chutney and lime" },
  { src: "/images/masala-dosa-hero.webp", name: "Masala dosa", alt: "Crisp masala dosa with coconut chutney and sambar" },
  { src: "/images/chole-bhature-hero.webp", name: "Chole bhature", alt: "Golden bhature with chickpea curry, sliced onion and lime" }
];
const reducedMotion = "(prefers-reduced-motion: reduce)";
const photoInterval = 10_000;

function HeroPhotos() {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia(reducedMotion).matches);

  useEffect(() => {
    const preference = window.matchMedia(reducedMotion);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setPlaying(false);
    };
    preference.addEventListener("change", onChange);
    return () => preference.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActive((active + 1) % heroPhotos.length);
    }, photoInterval);
    return () => window.clearInterval(timer);
  }, [active, playing]);

  return <>
    <div className="hero-gallery">
      {heroPhotos.map((photo, index) => <img key={photo.src} src={photo.src}
        className={index === active ? "active" : undefined}
        alt={index === active ? photo.alt : ""} aria-hidden={index !== active}
        loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "low"} />)}
    </div>
    <div className="hero-photo-controls">
      <span className="photo-tag" aria-live={playing ? "off" : "polite"}>{heroPhotos[active].name} · Illustrative photo</span>
      <button type="button" className="hero-photo-button" aria-label={playing ? "Pause food photos" : "Play food photos"}
        onClick={() => setPlaying(value => !value)}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <button type="button" className="hero-photo-button" aria-label="Next food photo"
        onClick={() => setActive(index => (index + 1) % heroPhotos.length)}><ChevronRight size={18} /></button>
    </div>
  </>;
}

export function Brand() {
  return <Link to="/" className="brand"><span><Utensils size={18} strokeWidth={2.5} /></span>Twiggy <b>Genie</b></Link>;
}
export function Spinner() { return <div className="skeleton" role="status" aria-label="Loading"><i /><i /><i /></div>; }
export function Notice({ children }: { children: ReactNode }) {
  return children ? <div className="notice" role="alert">{children}</div> : null;
}
export function Landing() {
  const { user } = useStore();
  const target = user ? "/genie" : "/signup";
  return <div className="public">
    <header className="topbar"><Brand /><nav aria-label="Main navigation">
      <Link className="public-nav" to="/integration">MCP integration</Link>
      <Link className="public-nav" to="/evaluations">Evaluations</Link>
      <Link className="text-link" to={user ? "/genie" : "/login"}>{user ? "Dashboard" : "Log in"}</Link>
      <Link className="button small" to={target}>Try Genie <ArrowRight size={15} /></Link>
    </nav></header>
    <main id="main">
      <section className="hero"><div className="hero-copy">
        <span className="hero-label"><Sparkles size={15} /> Conversational food ordering</span>
        <h1>Dinner,<br /><em>decided.</em></h1>
        <p>Find a dish you’ll love. Tell Genie what you’re craving and it’ll check your diet, allergies and budget before you order.</p>
        <div className="hero-actions"><Link className="button gold" to={target}>Start a conversation <ArrowRight size={18} /></Link>
        <Link className="hero-link" to="/explore">Explore restaurants</Link></div>
      </div><HeroPhotos /></section>
      <div className="trust-row">
        <div><span><BadgeCheck /></span><div><b>Your preferences come first</b><p>Diet, allergens and budget checked on every cart.</p></div></div>
        <div><span><Clock3 /></span><div><b>Know when it’ll arrive</b><p>See the full estimate before you approve.</p></div></div>
        <div><span><Code2 /></span><div><b>Connect your assistant</b><p>Use the same commerce tools through remote MCP.</p></div></div>
      </div>
      <section className="landing-bottom"><span className="eyebrow">From conversation to cart</span><h2>What are you craving?</h2>
        <div className="prompt-grid">{["Spicy vegetarian food under ₹300", "Find a quick lunch near me", "Jain-friendly dinner ideas"].map(prompt =>
          <Link to={user ? `/genie?prompt=${encodeURIComponent(prompt)}` : target} key={prompt}><MessageCircle size={18} />{prompt}<ArrowRight size={16} /></Link>)}</div>
      </section>
    </main>
    <footer><Brand /><span>Competition demo · No payments or real deliveries</span><Link to="/integration">Developer integration</Link></footer>
  </div>;
}
export function Protected({ allowIncomplete = false }: { allowIncomplete?: boolean }) {
  const { user } = useStore();
  const location = useLocation();
  if (user === undefined) return <main className="center-card"><Spinner /></main>;
  if (!user) return <Navigate replace to="/login" state={{ from: location.pathname + location.search }} />;
  if (!allowIncomplete && !user.profile) return <Navigate replace to="/onboarding" />;
  return <Outlet />;
}
export type Recent = { id: string; title: string };
export function Shell() {
  const { user, cart, active, setUser } = useStore();
  const [recent, setRecent] = useState<{ owner: string; chats: Recent[] }>();
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<string>();
  const [deleteError, setDeleteError] = useState<{ owner: string; message: string }>();
  const location = useLocation();
  const inGenie = location.pathname === "/genie" || location.pathname.startsWith("/genie/");
  const navigate = useNavigate();
  const owner = user?.id;
  const chats = recent && recent.owner === owner ? recent.chats : [];
  const requestVersion = useRef(0);
  const currentRoute = useRef({ owner, path: location.pathname });
  currentRoute.current = { owner, path: location.pathname };
  useEffect(() => {
    if (!menu) return;
    menuClose.current?.focus();
    const desktop = window.matchMedia("(min-width: 721px)");
    const resize = () => { if (desktop.matches) setMenu(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        requestAnimationFrame(() => menuButton.current?.focus());
      }
    };
    desktop.addEventListener("change", resize);
    window.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, [menu]);
  function closeMenu() {
    setMenu(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }
  useEffect(() => {
    if (!owner) return;
    let current = true;
    function refresh() {
      if (!owner) return;
      const version = ++requestVersion.current;
      void api<{ chats: Recent[] }>("/api/chats").then(data => {
        if (current && version === requestVersion.current) setRecent({ owner, chats: data.chats });
      }).catch(() => undefined);
    }
    refresh();
    window.addEventListener("twiggy:chats", refresh);
    return () => { current = false; window.removeEventListener("twiggy:chats", refresh); };
  }, [owner]);
  async function deleteChat(chat: Recent) {
    if (!owner || !window.confirm("Delete this conversation? Its messages will be permanently removed.")) return;
    setDeleting(chat.id);
    setDeleteError(undefined);
    try {
      await api("/api/chats/" + encodeURIComponent(chat.id), "DELETE").catch(error => {
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
      });
      if (currentRoute.current.owner !== owner) return;
      requestVersion.current++;
      setRecent(previous => previous?.owner === owner ? { owner, chats: previous.chats.filter(item => item.id !== chat.id) } : previous);
      window.dispatchEvent(new Event("twiggy:chats"));
      if (currentRoute.current.path === "/genie/" + chat.id) {
        setMenu(false);
        navigate("/genie", { replace: true });
      }
    } catch (error) {
      if (currentRoute.current.owner === owner) setDeleteError({ owner, message: messageFor(error) });
    } finally { setDeleting(undefined); }
  }
  const nav = [[MessageCircle, "/genie", "Genie chat"], [Compass, "/explore", "Explore restaurants"], [Package, "/orders", "Order history"],
    [UsersRound, "/groups", "Group orders"], [UserRound, "/profile", "Profile & preferences"], [Code2, "/integration", "MCP integration"]] as const;
  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return <div className="app-shell">
    <a className="skip" href="#main" inert={menu}>Skip to content</a>
    <aside id="workspace-navigation" className={`sidebar ${menu ? "open" : ""}`}
      role={menu ? "dialog" : undefined} aria-modal={menu || undefined} aria-label={menu ? "Workspace navigation" : undefined}><div className="sidebar-brand"><Brand />
      <button ref={menuClose} className="icon mobile-only" aria-label="Close navigation" onClick={closeMenu}><X /></button></div>
      <Link to="/genie?new=1" className="button new-chat" onClick={() => setMenu(false)}><Plus size={18} /> New chat</Link>
      <nav aria-label="Workspace">{nav.map(([Icon, to, label]) => <NavLink key={to} to={to} onClick={() => setMenu(false)}>
        <Icon size={18} />{label}</NavLink>)}</nav>
      {chats.length > 0 && <div className="recent"><span className="eyebrow">Recent conversations</span>
        {chats.slice(0, 7).map(chat => <div className="recent-row" key={chat.id}>
          <NavLink onClick={() => setMenu(false)} to={`/genie/${chat.id}`}>{chat.title}</NavLink>
          <button type="button" className="icon recent-delete" aria-label={"Delete conversation: " + chat.title}
            title="Delete conversation" disabled={Boolean(deleting)} onClick={() => void deleteChat(chat)}>
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>)}</div>}
      {deleteError && deleteError.owner === owner && <Notice>{deleteError.message}</Notice>}
      <div className="sidebar-foot"><span className="avatar">{user?.name.slice(0, 1).toUpperCase()}</span>
        <div><b>{user?.name}</b><button className="quiet" onClick={async () => {
          try { await api("/api/auth/logout", "POST"); setUser(null); navigate("/"); }
          catch (error) { setNotice(messageFor(error)); }
        }}>Log out</button></div></div><Notice>{notice}</Notice>
    </aside>
    {menu && <div className="scrim" aria-hidden="true" onClick={closeMenu} />}
    <div className={`workspace${inGenie ? " workspace-in-genie" : ""}`} inert={menu}>
      <header className="workspace-header">
        <button ref={menuButton} className="icon mobile-only" onClick={() => setMenu(true)} aria-label="Open navigation"
          aria-expanded={menu} aria-controls="workspace-navigation"><Menu /></button>
        <div className="location"><span>Delivery city</span><Link to="/profile">{user?.profile?.city}</Link></div>
        <div className="workspace-actions">
          {active && <Link className="active-order" to={`/orders/${active.order_id}`} aria-label={`Track order, ${statusLabel(active.status)}`}>
            <Package size={18} aria-hidden="true" /><span>{statusLabel(active.status)}</span></Link>}
          <span className="demo-tag">Simulated delivery</span>
          {user && <Notifications key={user.id} />}
          <Link className={`cart-link ${location.pathname === "/cart" ? "selected" : ""}`} to="/cart" aria-label={`Cart, ${count} items`}><ShoppingBag size={18} /><span>{count}</span></Link>
        </div>
      </header>
      <main id="main" className="workspace-body" tabIndex={-1}><Outlet /></main>
    </div>
  </div>;
}
