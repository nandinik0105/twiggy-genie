import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Activity, ArrowRight, Check, ChevronDown, Clock3, Compass, Flame, Leaf, Mic, MicOff, Send, ShieldCheck, ShoppingBag, Sparkles, Volume2, X } from "lucide-react";
import type { OrderView } from "../../server/src/commerce.js";
import type { Trace } from "../../server/src/agent.js";
import { api, messageFor, money, readStream } from "./api.js";
import { Notice, Spinner } from "./shell.js";
import { CartPanel, RestaurantCard, type Restaurant } from "./shop.js";
import { useStore } from "./state.js";

type Pending = { stage: number; total: number; expires_at: string; revision: number };
type ChatMessage = { id: string; role: string; content: string; traces?: Trace[] | null };
type ChatState = { id: string; title: string; pending: Pending | null; messages: ChatMessage[] };
type Event =
  | { type: "text"; text: string }
  | ({ type: "tool" } & Trace)
  | { type: "pending"; pending: Pending | null }
  | { type: "order"; order: OrderView }
  | { type: "catalogue"; data: { restaurants?: Restaurant[]; restaurant?: Restaurant } }
  | { type: "error"; message: string }
  | { type: "cart_changed" | "done" };
interface Recognition {
  lang: string;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
}
const speechWindow = window as Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
const suggestions = [
  { icon: Flame, title: "Spicy on a budget", text: "Find me something spicy under ₹300." },
  { icon: Clock3, title: "Quick lunch", text: "Find lunch that can arrive within 30 minutes." },
  { icon: Leaf, title: "Vegetarian ideas", text: "Show me vegetarian dinner options." },
  { icon: Compass, title: "Something different", text: "Suggest a cuisine I should try today." }
];
function TraceList({ traces }: { traces: Trace[] }) {
  if (!traces.length) return null;
  return <details className="trace"><summary><Activity size={15} /> Tool activity <span>{traces.length}</span><ChevronDown size={15} /></summary>
    <ul>{traces.map((trace, index) => <li key={`${trace.name}-${index}`}>
      <span className={trace.status}>{trace.status === "success" ? <Check size={14} /> : trace.status === "failed" ? <X size={14} /> : <Activity size={14} />}</span>
      <div><b>{trace.name}</b><small>{trace.summary}</small></div><small>{trace.status === "running" ? "Running" : `${trace.duration_ms} ms`}</small>
    </li>)}</ul></details>;
}
export function Chat() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { user, cart, refreshCart, setActive } = useStore();
  const [chat, setChat] = useState<ChatState>();
  const [message, setMessage] = useState("");
  const [response, setResponse] = useState("");
  const [traces, setTraces] = useState<Trace[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [cards, setCards] = useState<Restaurant[]>([]);
  const [order, setOrder] = useState<OrderView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState<boolean>();
  const [recording, setRecording] = useState(false);
  const [voice, setVoice] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const stream = useRef<AbortController | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const routeChat = useRef(id);
  routeChat.current = id;

  useEffect(() => {
    void api<{ model_configured: boolean }>("/api/integration").then(data => setConfigured(data.model_configured)).catch(() => undefined);
    return () => { stream.current?.abort(); recognition.current?.stop(); };
  }, []);
  useEffect(() => {
    let current = true;
    setCards([]); setTraces([]); setResponse(""); setOrder(undefined); setError("");
    if (id) void api<ChatState>(`/api/chats/${id}`).then(data => {
      if (current) { setChat(data); setPending(data.pending); }
    }).catch(reason => { if (current) setError(messageFor(reason)); });
    else {
      setChat(undefined); setPending(null); setMessage(search.get("prompt") ?? "");
      if (search.has("new")) navigate("/genie", { replace: true });
    }
    return () => { current = false; };
  }, [id, search, navigate]);
  useEffect(() => { if (busy || response) last.current?.scrollIntoView({ block: "nearest" }); }, [response, busy]);
  useEffect(() => {
    if (!drawer) return;
    function key(event: KeyboardEvent) { if (event.key === "Escape") setDrawer(false); }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [drawer]);
  function dictate() {
    setError("");
    if (recording) { recognition.current?.stop(); return; }
    if (!Recognition) { setError("Speech recognition is unavailable in this browser. You can type your request."); return; }
    try {
      const speech = new Recognition();
      recognition.current = speech;
      speech.lang = "en-IN";
      speech.interimResults = false;
      speech.onresult = event => {
        const phrase = Array.from(event.results).map(result => result[0]?.transcript ?? "").join(" ");
        setMessage(value => [value, phrase].filter(Boolean).join(" "));
        input.current?.focus();
      };
      speech.onerror = event => { setError(event.error === "not-allowed" ? "Microphone permission was denied. You can type your request." : "Speech recognition stopped. Try again or type your request."); setRecording(false); };
      speech.onend = () => setRecording(false);
      speech.start(); setRecording(true);
    } catch (reason) { setError(messageFor(reason)); }
  }
  async function send(text?: string, approval?: "confirm" | "confirm_high_value") {
    if (busy || (!text?.trim() && !approval)) return;
    let chatId = id ?? chat?.id;
    setBusy(true); setError(""); setResponse(""); setTraces([]); setCards([]);
    let finalText = "";
    let streamError = false;
    let nextOrder: OrderView | undefined;
    const controller = new AbortController();
    stream.current = controller;
    try {
      if (!chatId) {
        const created = await api<{ id: string; title: string }>("/api/chats", "POST");
        chatId = created.id;
        setChat({ ...created, pending: null, messages: [] });
      }
      const visibleText = text?.trim() ?? (approval === "confirm" ? "Place the order." : "Confirm the high-value order.");
      const currentId = chatId;
      setChat(value => ({ id: value?.id ?? currentId, title: value?.title ?? "New conversation", pending: value?.pending ?? null,
        messages: [...value?.messages ?? [], { id: Date.now().toString(), role: "user", content: visibleText }] }));
      setMessage("");
      const result = await fetch(`/api/chats/${chatId}/stream`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify(approval ? { approval } : { message: visibleText })
      });
      await readStream<Event>(result, event => {
        if (event.type === "text") { finalText += event.text; setResponse(finalText); }
        if (event.type === "error") { streamError = true; setError(event.message); }
        if (event.type === "pending") setPending(event.pending);
        if (event.type === "cart_changed") void refreshCart().catch(() => undefined);
        if (event.type === "order") { nextOrder = event.order; setOrder(event.order); setActive(event.order); void refreshCart().catch(() => undefined); }
        if (event.type === "catalogue") setCards(event.data.restaurants?.slice(0, 3) ?? (event.data.restaurant ? [event.data.restaurant] : []));
        if (event.type === "tool") setTraces(previous => {
          const next = [...previous];
          const active = next.findLastIndex(item => item.name === event.name && item.status === "running");
          if (active >= 0 && event.status !== "running") next[active] = event;
          else next.push(event);
          return next;
        });
      });
      if (!streamError && voice && "speechSynthesis" in window && finalText) {
        const speech = new SpeechSynthesisUtterance(finalText);
        speech.lang = "en-IN";
        speechSynthesis.speak(speech);
      }
      window.dispatchEvent(new EventConstructor("twiggy:chats"));
      if (!id && routeChat.current === id) {
        if (nextOrder) navigate(`/orders/${nextOrder.order_id}`);
        else {
          const saved = await api<ChatState>(`/api/chats/${chatId}`);
          setChat(saved); setPending(saved.pending); setResponse(""); setTraces([]);
        }
      } else if (routeChat.current === id) {
        const saved = await api<ChatState>(`/api/chats/${chatId}`);
        setChat(saved); setPending(saved.pending); setResponse(""); setTraces([]);
      }
    } catch (reason) { if (!controller.signal.aborted) setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  const EventConstructor = window.Event;
  function submit(event: FormEvent) { event.preventDefault(); void send(message); }
  const preview = pending && cart?.revision === pending.revision && Date.parse(pending.expires_at) > Date.now() ? pending : null;
  return <div className="genie-layout">
    <section className="chat-panel" aria-label="Genie conversation">
      <div className="chat-heading"><span className="genie-icon"><Sparkles size={19} /></span><div><h2>Genie</h2><small>Food ordering assistant</small></div>
        <button className={`icon voice-toggle ${voice ? "selected" : ""}`} disabled={!("speechSynthesis" in window)}
          aria-pressed={voice} aria-label="Toggle spoken replies" onClick={() => setVoice(!voice)}><Volume2 size={20} /></button>
        <button className="icon cart-mobile" aria-label="Open cart drawer" onClick={() => setDrawer(true)}><ShoppingBag size={20} /></button></div>
      <div className="conversation" role="log" aria-label="Conversation">
        {id && !chat && !error && <Spinner />}
        {!id && !chat && <div className="chat-welcome">
          <span className="welcome-icon"><Sparkles size={32} /></span><span className="eyebrow">Your table, your rules</span>
          <h1>What sounds good,<br />{user?.name.split(" ")[0]}?</h1>
          <p>Tell Genie what you’re craving, how much you want to spend and when you’d like it.</p>
          <div className="suggestions">{suggestions.map(({ icon: Icon, title, text }) =>
            <button key={title} onClick={() => { setMessage(text); input.current?.focus(); }}><Icon size={19} /><span>{title}</span><ArrowRight size={15} /></button>)}</div>
        </div>}
        {chat?.messages.map(entry => <div key={entry.id} className={`chat-message ${entry.role}`}>
          <b>{entry.role === "user" ? "You" : "Genie"}</b><div className="message-text">{entry.content}</div>
          <TraceList traces={entry.traces ?? []} /></div>)}
        {(response || traces.length > 0 || busy) && <div className="chat-message assistant"><b>Genie</b>
          <div className="message-text">{response || (busy ? "Working on your request…" : "")}</div><TraceList traces={traces} /></div>}
        {cards.length > 0 && <div className="chat-cards">{cards.map(restaurant => <RestaurantCard restaurant={restaurant} key={restaurant.restaurant_id} compact />)}</div>}
        {order && <Link className="button secondary" to={`/orders/${order.order_id}`}>Track simulated order <ArrowRight size={16} /></Link>}
        {preview && <div className="approval"><ShieldCheck size={22} /><div><b>{preview.stage === 2 ? "Second approval required" : "Order ready to review"}</b>
          <p>{cart?.items.map(item => `${item.quantity} × ${item.name}`).join(", ")} · {cart?.estimated_delivery_minutes} min · {money(preview.total)}</p>
          <button className="button small" disabled={busy} onClick={() => void send(undefined, preview.stage === 2 ? "confirm_high_value" : "confirm")}>
            {preview.stage === 2 ? "Confirm again" : "Confirm simulated order"}</button></div></div>}
        <div ref={last} />
      </div>
      <div className="chat-composer">
        <Notice>{error || (configured === false ? "A model provider is required for Genie chat. Restaurant discovery and manual checkout are available." : "")}</Notice>
        <form onSubmit={submit}><textarea ref={input} aria-label="Message Genie" placeholder="Tell Genie what you’re craving…" rows={2}
          value={message} onChange={event => setMessage(event.target.value)} maxLength={2400}
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(message); } }} />
          <button type="button" className={`icon ${recording ? "recording" : ""}`} aria-label={recording ? "Stop recording" : "Dictate request"} onClick={dictate}>
            {recording ? <MicOff size={20} /> : <Mic size={20} />}</button>
          <button className="button send" type="submit" aria-label="Send message" disabled={busy || !message.trim()}><Send size={19} /></button></form>
        <p>{recording ? "Listening. Review the transcript before sending." : "Demo only · No payment or real delivery"}</p>
      </div>
    </section>
    <div className="desktop-cart"><CartPanel /></div>
    {drawer && <div className="drawer-overlay" onClick={() => setDrawer(false)}><section className="drawer" role="dialog" aria-modal="true" aria-label="Cart" onClick={event => event.stopPropagation()}>
      <button className="icon drawer-close" autoFocus aria-label="Close cart" onClick={() => setDrawer(false)}><X size={22} /></button><CartPanel /></section></div>}
  </div>;
}
