import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Activity, ArrowDown, ArrowRight, Check, ChevronDown, Clock3, Compass, Flame, Leaf, Mic, MicOff, Send, ShoppingBag, Utensils, Volume2, X } from "lucide-react";
import type { OrderView } from "../../server/src/commerce.js";
import type { Trace } from "../../server/src/agent.js";
import { api, messageFor, readStream, statusLabel } from "./api.js";
import { Notice, Spinner } from "./shell.js";
import { CartPanel, OrderTimeline, QuoteSummary, RestaurantCard, useQuoteExpired, type Restaurant } from "./shop.js";
import { useStore, useTracking } from "./state.js";
import { Recommendations } from "./recommendations.js";
import { spokenLocale, useDictation } from "./dictation.js";

type Pending = { stage: number; total: number; expires_at: string; revision: number };
type ChatMessage = { id: string; role: string; content: string; traces?: Trace[] | null };
type ChatState = { id: string; title: string; pending: Pending | null; messages: ChatMessage[]; last_order_id?: string | null };
type Event =
  | { type: "text"; text: string }
  | ({ type: "tool" } & Trace)
  | { type: "pending"; pending: Pending | null }
  | { type: "order"; order: OrderView }
  | { type: "orders"; orders: OrderView[] }
  | { type: "catalogue"; data: { restaurants?: Restaurant[]; restaurant?: Restaurant } }
  | { type: "error"; message: string }
  | { type: "cart_changed" | "done" };
const suggestions = [
  { icon: Flame, title: "Spicy on a budget", text: "Find me something spicy under ₹300." },
  { icon: Clock3, title: "Quick lunch", text: "Find lunch that can arrive within 30 minutes." },
  { icon: Leaf, title: "Vegetarian ideas", text: "Show me vegetarian dinner options." },
  { icon: Compass, title: "Something different", text: "Suggest a cuisine I should try today." }
];
function TraceList({ traces }: { traces: Trace[] }) {
  if (!traces.length) return null;
  const running = traces.some(trace => trace.status === "running");
  return <details className="trace"><summary><Activity size={15} aria-hidden="true" /> Tool activity
    <span>{running ? "Running" : traces.length}</span><ChevronDown size={15} aria-hidden="true" /></summary>
    <ul>{traces.map((trace, index) => <li key={`${trace.name}-${index}`}>
      <span className={trace.status} aria-hidden="true">{trace.status === "success" ? <Check size={14} /> : trace.status === "failed" ? <X size={14} /> : <Activity size={14} />}</span>
      <div><b>{trace.name}</b><small>{trace.summary}</small></div>
      <small>{trace.status === "running" ? "Running" : `${trace.status === "success" ? "Done" : "Failed"} · ${trace.duration_ms} ms`}</small>
    </li>)}</ul></details>;
}
export function Chat() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { user, cart, active, cartError, refreshCart, setActive } = useStore();
  const [chat, setChat] = useState<ChatState>();
  const [message, setMessage] = useState("");
  const [response, setResponse] = useState("");
  const [traces, setTraces] = useState<Trace[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [cards, setCards] = useState<Restaurant[]>([]);
  const [order, setOrder] = useState<OrderView>();
  const [recentOrders, setRecentOrders] = useState<OrderView[]>([]);
  const expired = useQuoteExpired(pending?.expires_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState<boolean>();
  const [multilingual, setMultilingual] = useState<boolean>();
  const [voice, setVoice] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const stream = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  const followLatest = useRef(true);
  const routeChat = useRef(id);
  routeChat.current = id;
  const { phase, automatic, dictate } = useDictation(JSON.stringify([user?.id, id, search.toString()]), multilingual === true,
    message || chat?.messages.findLast(entry => entry.role === "user")?.content || "", phrase => {
      setMessage(value => [value.trimEnd(), phrase].filter(Boolean).join(" ").slice(0, 2400));
      input.current?.focus();
    }, setError);
  const recording = phase === "recording";

  useEffect(() => {
    void api<{ model_configured: boolean; multilingual_dictation?: boolean }>("/api/integration").then(data => {
      setConfigured(data.model_configured); setMultilingual(Boolean(data.multilingual_dictation));
    }).catch(() => setMultilingual(false));
    return () => stream.current?.abort();
  }, []);
  useEffect(() => {
    let current = true;
    followLatest.current = true;
    setAwayFromLatest(false);
    if (conversation.current) conversation.current.scrollTop = 0;
    setCards([]); setTraces([]); setResponse(""); setOrder(undefined); setRecentOrders([]); setError(""); setBusy(false);
    setChat(undefined); setPending(null);
    if (id) void api<ChatState>(`/api/chats/${id}`).then(data => {
      if (current) { setChat(data); setPending(data.pending); }
    }).catch(reason => { if (current) setError(messageFor(reason)); });
    else {
      setChat(undefined); setPending(null); setMessage(search.get("prompt") ?? "");
      if (search.has("new")) navigate("/genie", { replace: true });
    }
    return () => { current = false; stream.current?.abort(); stream.current = null; };
  }, [id, search, navigate, user?.id]);
  useEffect(() => {
    const element = conversation.current;
    if (element && followLatest.current && (chat || busy)) element.scrollTop = element.scrollHeight;
  }, [chat, response, busy, traces, cards, pending, order, recentOrders]);
  useEffect(() => {
    if (!drawer) return;
    dialog.current?.showModal();
    const wide = window.matchMedia("(min-width: 1081px)");
    const resize = () => { if (wide.matches) dialog.current?.close(); };
    wide.addEventListener("change", resize);
    return () => wide.removeEventListener("change", resize);
  }, [drawer]);
  async function send(text?: string, approval?: "confirm" | "confirm_high_value" | "reject") {
    if (busy || (!text?.trim() && !approval)) return;
    let chatId = id ?? chat?.id;
    followLatest.current = true;
    setAwayFromLatest(false);
    setBusy(true); setError(""); setResponse(""); setTraces([]); setCards([]);
    let finalText = "";
    let streamError = false;
    const controller = new AbortController();
    stream.current = controller;
    const current = () => stream.current === controller && !controller.signal.aborted && routeChat.current === id;
    try {
      if (!chatId) {
        const created = await api<{ id: string; title: string }>("/api/chats", "POST");
        if (!current()) return;
        chatId = created.id;
        setChat({ ...created, pending: null, messages: [] });
      }
      const visibleText = text?.trim() ?? (approval === "reject" ? "Reject the preview." :
        approval === "confirm" ? "Place the order." : "Confirm the high-value order.");
      const currentId = chatId;
      setChat(value => ({ id: value?.id ?? currentId, title: value?.title ?? "New conversation", pending: value?.pending ?? null,
        messages: [...value?.messages ?? [], { id: Date.now().toString(), role: "user", content: visibleText }] }));
      setMessage("");
      const result = await fetch(`/api/chats/${chatId}/stream`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ ...(approval ? { approval } : { message: visibleText }),
          preview_stage: preview?.stage ?? null, preview_revision: preview?.revision })
      });
      await readStream<Event>(result, event => {
        if (!current()) return;
        if (event.type === "text") { finalText += event.text; setResponse(finalText); }
        if (event.type === "error") { streamError = true; setError(event.message); }
        if (event.type === "pending") setPending(event.pending);
        if (event.type === "cart_changed") void refreshCart().catch(() => undefined);
        if (event.type === "order") { setOrder(event.order); if (!["DELIVERED", "CANCELLED"].includes(event.order.status)) setActive(event.order); void refreshCart().catch(() => undefined); }
        if (event.type === "orders") setRecentOrders(event.orders);
        if (event.type === "catalogue") setCards(event.data.restaurants?.slice(0, 3) ?? (event.data.restaurant ? [event.data.restaurant] : []));
        if (event.type === "tool") setTraces(previous => {
          const next = [...previous];
          const active = next.findLastIndex(item => item.name === event.name && item.status === "running");
          if (active >= 0 && event.status !== "running") next[active] = event;
          else next.push(event);
          return next;
        });
      });
      if (!current()) return;
      if (!streamError && voice && "speechSynthesis" in window && finalText) {
        const speech = new SpeechSynthesisUtterance(finalText);
        speech.lang = spokenLocale(finalText);
        speechSynthesis.speak(speech);
      }
      window.dispatchEvent(new EventConstructor("twiggy:chats"));
      const saved = await api<ChatState>(`/api/chats/${chatId}`);
      if (current()) {
        setChat(saved); setPending(saved.pending); setResponse(""); setTraces([]);
      }
    } catch (reason) { if (current()) setError(messageFor(reason)); }
    finally { if (current()) { stream.current = null; setBusy(false); } }
  }
  const EventConstructor = window.Event;
  function submit(event: FormEvent) { event.preventDefault(); if (phase === "idle") void send(message); }
  const preview = pending && !cartError && cart?.revision === pending.revision && cart.total === pending.total &&
    cart.safety_checks.every(check => check.ok) && !expired && Date.parse(pending.expires_at) > Date.now() ? pending : null;
  const orderId = order?.order_id ?? chat?.last_order_id ?? undefined;
  const orderUpdates = useTracking(orderId, Boolean(orderId && user), user?.id);
  const visibleOrder = orderUpdates?.find(item => item.order_id === orderId) ??
    (active?.order_id === orderId ? active : order);
  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return <div className="genie-layout">
    <section className="chat-panel" aria-label="Genie conversation">
      <div className="chat-heading"><span className="genie-icon" aria-hidden="true"><Utensils size={19} strokeWidth={2.5} /></span><div><h2>Genie</h2><small>Food ordering assistant</small></div>
        <button className={`icon voice-toggle ${voice ? "selected" : ""}`} disabled={!("speechSynthesis" in window)}
          aria-pressed={voice} aria-label="Toggle spoken replies" onClick={() => setVoice(!voice)}><Volume2 size={20} /></button>
        <button ref={drawerTrigger} className="button secondary small cart-mobile" aria-haspopup="dialog" aria-label={`Open cart drawer, ${count} items`}
          onClick={() => setDrawer(true)}><ShoppingBag size={18} aria-hidden="true" /> Cart <span>{count}</span></button></div>
      <div ref={conversation} className="conversation" onScroll={event => {
        const element = event.currentTarget;
        const nearEnd = element.scrollHeight - element.scrollTop - element.clientHeight < 72;
        followLatest.current = nearEnd;
        setAwayFromLatest(!nearEnd);
      }}>
        {id && !chat && !error && <Spinner />}
        {!id && !chat && <div className="chat-welcome">
          <span className="welcome-icon" aria-hidden="true"><Utensils size={27} strokeWidth={2.5} /></span>
          <h1>What sounds good, <span>{user?.name.split(" ")[0]}?</span></h1>
          <p>Tell Genie what you’re craving, how much you want to spend and when you’d like it.</p>
          <div className="suggestions">{suggestions.map(({ icon: Icon, title, text }) =>
            <button key={title} onClick={() => { setMessage(text); input.current?.focus(); }}><Icon size={19} /><span>{title}</span><ArrowRight size={15} /></button>)}</div>
          {user?.profile && <Recommendations key={user.id + ":" + user.profile.revision} />}
        </div>}
        {chat?.messages.map(entry => <article key={entry.id} className={`chat-message ${entry.role}`}>
          <b className="speaker">{entry.role === "user" ? "You" : <><Utensils size={14} aria-hidden="true" /> Genie</>}</b><div className="message-text">{entry.content}</div>
          <TraceList traces={entry.traces ?? []} /></article>)}
        {(response || traces.length > 0 || busy) && <article className="chat-message assistant"><b className="speaker"><Utensils size={14} aria-hidden="true" /> Genie</b>
          <div className={`message-text${busy && response ? " streaming" : ""}`}>{response || (busy ? "Working on your request…" : "")}</div><TraceList traces={traces} /></article>}
        {cards.length > 0 && <div className="chat-cards">{cards.map(restaurant => <RestaurantCard restaurant={restaurant} key={restaurant.restaurant_id} compact />)}</div>}
        {visibleOrder && <section className="panel tracking chat-tracking" aria-label="Simulated delivery timeline">
          <h2 aria-live="polite">{statusLabel(visibleOrder.status)}</h2><Link className="text-link" to={`/orders/${visibleOrder.order_id}`}>
            {visibleOrder.restaurant} · Simulated delivery <ArrowRight size={16} /></Link>
          <OrderTimeline order={visibleOrder} />
        </section>}
        {recentOrders.map(item => <Link key={item.order_id} className="text-link" to={`/orders/${item.order_id}`}>
          {item.restaurant} · {item.status.toLowerCase().replaceAll("_", " ")} · {item.order_id}</Link>)}
        {pending && !preview && <p role="status">{expired ? "This preview expired." : "This preview is out of date."} Ask Genie to preview the current cart.</p>}
        {preview && cart && <section className="quote approval" aria-label="Order preview">
          <QuoteSummary cart={cart} expiresAt={preview.expires_at} second={preview.stage === 2} />
          <div className="quote-actions">
          <button className="button small" disabled={busy} onClick={() => void send(undefined, preview.stage === 2 ? "confirm_high_value" : "confirm")}>
            {preview.stage === 2 ? "Confirm again" : "Confirm simulated order"}</button>{" "}
          <button className="button secondary small" disabled={busy} onClick={() => void send(undefined, "reject")}>Reject preview</button></div></section>}
      </div>
      <div className="chat-composer">
        {chat && awayFromLatest && <button type="button" className="button secondary small jump-latest" onClick={() => {
          followLatest.current = true; setAwayFromLatest(false);
          if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight;
          input.current?.focus();
        }}><ArrowDown size={15} aria-hidden="true" /> Jump to latest</button>}
        <span className="sr-only" role="status">{busy ? "Genie is responding." : chat?.messages.at(-1)?.role === "assistant" ? "Genie replied." : ""}</span>
        <Notice>{error || (configured === false ? "A model provider is required for Genie chat. Restaurant discovery and manual checkout are available." : "")}</Notice>
        <form onSubmit={submit}><textarea ref={input} aria-label="Message Genie" placeholder="Type in English, Hindi, or Hinglish…" rows={2}
          value={message} onChange={event => setMessage(event.target.value)} maxLength={2400}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault(); if (phase === "idle") void send(message);
            }
          }} />
          <button type="button" className={`icon ${recording ? "recording" : ""}`} aria-label={recording ? "Stop recording" : "Dictate request"}
            title={automatic ? "Dictate in English, Hindi, or Hinglish with Gemini" : "Dictate using browser speech recognition"}
            disabled={multilingual === undefined || phase === "starting" || phase === "transcribing"} onClick={() => void dictate()}>
            {recording ? <MicOff size={20} /> : <Mic size={20} />}</button>
          <button className="button send" type="submit" aria-label="Send message" disabled={busy || phase !== "idle" || !message.trim()}><Send size={19} /></button></form>
        <p aria-live="polite">{phase === "transcribing" ? "Transcribing. Review your draft before sending." :
          recording ? automatic ? "Listening in English, Hindi, or Hinglish. Gemini transcribes your recording." :
            "Listening. Review the transcript before sending." : "Demo only · No payment or real delivery"}</p>
      </div>
    </section>
    <div className="desktop-cart"><CartPanel /></div>
    {drawer && <dialog ref={dialog} className="drawer" aria-label="Cart"
      onClose={() => { setDrawer(false); drawerTrigger.current?.focus(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current?.close();
      }}>
      <button className="icon drawer-close" autoFocus aria-label="Close cart" onClick={() => dialog.current?.close()}><X size={22} /></button><CartPanel /></dialog>}
  </div>;
}
