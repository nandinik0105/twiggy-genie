import { useEffect, useRef, useState } from "react";
import { Bell, Check, Package } from "lucide-react";
import { Link } from "react-router-dom";
import { api, messageFor } from "./api.js";

type Item = { id: string; orderId: string; groupId?: string; title: string; message: string; createdAt: string; readAt: string | null };
type Inbox = { notifications: Item[]; unread: number };

export function Notifications() {
  const [inbox, setInbox] = useState<Inbox>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const latest = useRef<string | undefined>(undefined);
  const request = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  async function refresh() {
    const version = ++request.current;
    try {
      const data = await api<Inbox>("/api/notifications");
      if (version !== request.current) return;
      const newest = data.notifications[0];
      if (latest.current !== undefined && newest && newest.id !== latest.current && !newest.readAt) setToast(newest.title);
      latest.current = newest?.id ?? "";
      setInbox(data); setError("");
    } catch (reason) {
      if (version === request.current) setError(messageFor(reason));
    }
  }
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
    const focus = () => void refresh();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener("focus", focus);
    document.addEventListener("pointerdown", outside);
    return () => {
      request.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  async function mark(id?: string) {
    setBusy(true);
    try {
      await api("/api/notifications", "PATCH", id ? { id } : { all: true });
      await refresh();
    } catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  return <div className="notification-root" ref={panel} onKeyDown={event => {
    if (event.key === "Escape" && open) { setOpen(false); bell.current?.focus(); }
  }}>
    <button ref={bell} type="button" className="icon" aria-label={"Notifications, " + (inbox?.unread ?? 0) + " unread"}
      aria-expanded={open} aria-controls={open ? "notification-panel" : undefined}
      onClick={() => { setOpen(!open); if (!open) void refresh(); }}>
      <Bell size={20} />{Boolean(inbox?.unread) && <span className="notification-count">{inbox!.unread}</span>}
    </button>
    {toast && <div className="notification-toast" role="status">{toast} · Simulated delivery</div>}
    {open && <section id="notification-panel" className="notification-panel panel" aria-label="Order notifications">
      <div className="notification-heading"><h2>Notifications</h2>
        <button className="text-link" disabled={busy || !inbox?.unread} onClick={() => void mark()}>Mark all as read</button></div>
      {error && <p role="alert">{error} <button className="text-link" onClick={() => void refresh()}>Retry</button></p>}
      {!error && !inbox && <p role="status">Loading notifications…</p>}
      {inbox?.notifications.length === 0 && <p>Notifications will appear here when you place a simulated order.</p>}
      {inbox?.notifications.map(item => <article key={item.id} className={item.readAt ? "" : "notification-unread"}>
        <Package size={17} aria-hidden="true" />
        <div><Link to={item.groupId ? "/groups/" + item.groupId : "/orders/" + item.orderId}
          onClick={() => { setOpen(false); if (!item.readAt) void mark(item.id); }}>{item.title}</Link>
          <small>{item.message}</small><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
        </div>
        {!item.readAt && <button type="button" className="icon" aria-label={"Mark " + item.title + " as read"} disabled={busy}
          onClick={() => void mark(item.id)}><Check size={16} /></button>}
      </article>)}
    </section>}
  </div>;
}
