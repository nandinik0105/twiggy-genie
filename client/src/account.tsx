import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import type { Profile } from "@prisma/client";
import { api, ApiError, messageFor } from "./api.js";
import { Brand, foodPhoto, Notice, Spinner } from "./shell.js";
import { useStore, type User } from "./state.js";
import { hasPendingGroupInvite } from "./group-invite.js";

export function Account({ signup }: { signup: boolean }) {
  const { user, setUser } = useStore();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const from = location.state?.from;
  const next = typeof from === "string" && /^\/(?![/\\])/.test(from) ? from :
    hasPendingGroupInvite() ? "/group-invite" : "/genie";
  if (user) return <Navigate replace to={user.profile ? next : "/onboarding"} />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError("");
    try {
      const account = await api<User>(`/api/auth/${signup ? "register" : "login"}`, "POST", values);
      setUser(account);
    } catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  return <main className="account-page"><div className="account-form"><Brand /><form onSubmit={submit}>
    <span className="eyebrow">Twiggy Genie</span><h1>{signup ? "Set a place for yourself." : "Welcome back."}</h1>
    <p>{signup ? "Create an account to save what works for you." : "Sign in to pick up your conversation or check an order."}</p>
    {signup && <label>Name<input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>}
    <label>Email<input name="email" type="email" required autoComplete="email" /></label>
    <label>Password<input name="password" type="password" required minLength={10} maxLength={72} autoComplete={signup ? "new-password" : "current-password"} /></label>
    {!signup && <Link className="text-link" to="/forgot-password">Forgot password?</Link>}
    <Notice>{error}</Notice><button className="button" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Log in"} <ArrowRight size={17} /></button>
    <p>{signup ? "Already have an account?" : "New to Twiggy Genie?"} <Link className="text-link" to={signup ? "/login" : "/signup"}
      state={location.state}>{signup ? "Log in" : "Sign up"}</Link></p>
  </form></div><div className="account-photo"><img src={foodPhoto} alt="" /><span>Competition demo · Simulated delivery</span></div></main>;
}
export function PasswordRecovery({ reset = false }: { reset?: boolean }) {
  const { setUser } = useStore();
  const [token] = useState(() => reset ? window.location.hash.slice(1) : "");
  const [step, setStep] = useState(reset && !/^[A-Za-z0-9_-]{43}$/.test(token) ? "invalid" : "form");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (reset && window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [reset]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (reset && data.password !== data.confirm_password) {
      setError("The passwords must match.");
      return;
    }
    if (reset && new TextEncoder().encode(String(data.password)).byteLength > 72) {
      setError("Use a shorter password. The limit is 72 bytes.");
      return;
    }
    setBusy(true); setError("");
    try {
      if (reset) {
        await api("/api/auth/reset-password", "POST", { ...data, token });
        setUser(null);
      } else await api("/api/auth/forgot-password", "POST", data);
      setStep("done");
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "RESET_INVALID") setStep("invalid");
      else setError(messageFor(reason));
    } finally { setBusy(false); }
  }
  const title = step === "invalid" ? "Reset link expired or invalid" : step === "done" ?
    reset ? "Password updated" : "Check your email" : reset ? "Choose a new password" : "Reset your password";
  return <main className="account-page"><div className="account-form"><Brand />
    <form onSubmit={submit}>
      <h1>{title}</h1>
      {step === "form" && <>
        {reset ? <>
          <p>Use a unique password with at least 10 characters. A passphrase of several words works well.</p>
          <label>New password<input name="password" type={visible ? "text" : "password"} autoComplete="new-password"
            minLength={10} maxLength={72} required /></label>
          <label>Confirm password<input name="confirm_password" type={visible ? "text" : "password"} autoComplete="new-password"
            minLength={10} maxLength={72} required /></label>
          <label className="checkbox"><input type="checkbox" checked={visible} onChange={event => setVisible(event.target.checked)} /> Show passwords</label>
        </> : <label>Account email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>}
        <Notice>{error}</Notice>
        <button className="button" disabled={busy}>{reset ? busy ? "Updating password…" : "Update password" :
          busy ? "Sending reset link…" : "Send reset link"}</button>
      </>}
      {step === "done" && <p role="status">{reset ? "Your previous sessions have ended. Sign in with your new password." :
        "If an account exists for this email address, a password-reset link will be sent."}</p>}
      {step === "invalid" && <Link className="button" to="/forgot-password">Request a new link</Link>}
      <Link className="text-link" to="/login">Return to login</Link>
    </form>
  </div><div className="account-photo"><img src={foodPhoto} alt="" /></div></main>;
}
const options = ["peanut", "tree_nut", "gluten", "dairy", "egg", "soy", "shellfish", "fish", "sesame", "mustard"];
export function Preferences({ onboarding = false }: { onboarding?: boolean }) {
  const { user, setUser } = useStore();
  const profile = user?.profile;
  const navigate = useNavigate();
  const [cities, setCities] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { void api<{ cities: string[] }>("/api/cities").then(result => setCities(result.cities)).catch(reason => setError(messageFor(reason))); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setNotice(""); setError("");
    try {
      const next = await api<Profile>("/api/profile", "PATCH", {
        city: fields.get("city"), address: fields.get("address"), diet: fields.get("diet"), allergens: fields.getAll("allergens"),
        budget: Number(fields.get("budget")), cuisines: String(fields.get("cuisines")).split(",").map(value => value.trim()).filter(Boolean),
        spice_level: fields.get("spice") === "" ? undefined : Number(fields.get("spice")), memory_enabled: fields.has("memory")
      });
      setUser({ ...user, profile: next });
      if (onboarding) navigate(hasPendingGroupInvite() ? "/group-invite" : "/genie");
      else setNotice("Preferences saved.");
    } catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  return <div className={onboarding ? "onboarding page-width" : "page-width"}>
    {onboarding && <Brand />}<div className="page-heading"><span className="eyebrow"><ShieldCheck size={16} /> Genie Safety Shield</span>
      <h1>{onboarding ? "Make Genie yours." : "Profile & preferences"}</h1>
      <p>Genie uses these settings to check every order.</p></div>
    <Notice>{error}</Notice>{!cities && !error && <Spinner />}
    {cities && <form className="panel form-grid" onSubmit={submit}>
      <label>Delivery city<select name="city" required defaultValue={profile?.city ?? ""}><option value="" disabled>Select your city</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
      <label>Default order budget (₹)<input name="budget" type="number" min=".01" max="100000" step=".01" required defaultValue={profile ? profile.budgetPaise / 100 : 500} /></label>
      <label className="span-full">Delivery address<input name="address" required minLength={5} maxLength={300} defaultValue={profile?.address} autoComplete="street-address" /></label>
      <label>Diet<select name="diet" defaultValue={profile?.diet ?? "veg"}>
        <option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option>
      </select></label>
      <label>Preferred spice<select name="spice" defaultValue={profile?.spiceLevel ?? ""}><option value="">Any spice level</option>
        {[0, 1, 2, 3, 4, 5].map(level => <option key={level} value={level}>{level === 0 ? "0 · No spice" : level === 5 ? "5 · Very spicy" : level}</option>)}</select></label>
      <fieldset className="span-full"><legend>Declared allergens</legend><div className="chip-list">{options.map(option =>
        <label className="chip" key={option}><input type="checkbox" name="allergens" value={option} defaultChecked={profile?.allergens.includes(option)} />{option.replaceAll("_", " ")}</label>)}</div></fieldset>
      <label className="span-full">Favorite cuisines<input name="cuisines" placeholder="South Indian, Punjabi" defaultValue={profile?.cuisines.join(", ")} /></label>
      <label className="checkbox span-full"><input name="memory" type="checkbox" defaultChecked={profile?.memoryEnabled ?? true} /> Use completed orders for recommendations</label>
      <div className="span-full form-actions"><button className="button" disabled={busy}>{busy ? "Saving…" : onboarding ? "Continue to Genie" : "Save preferences"} <ArrowRight size={16} /></button>
        {!onboarding && <button type="button" className="button secondary" onClick={async () => {
          try { await api("/api/memory", "DELETE"); setNotice("Preference memory cleared."); } catch (reason) { setError(messageFor(reason)); }
        }}>Clear memory</button>}<span role="status">{notice}</span></div>
    </form>}
  </div>;
}
