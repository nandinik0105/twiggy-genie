import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import type { Profile } from "@prisma/client";
import { api, messageFor } from "./api.js";
import { Brand, foodPhoto, Notice, Spinner } from "./shell.js";
import { useStore, type User } from "./state.js";

export function Account({ signup }: { signup: boolean }) {
  const { user, setUser } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user) return <Navigate replace to={user.profile ? "/genie" : "/onboarding"} />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError("");
    try {
      const account = await api<User>(`/api/auth/${signup ? "register" : "login"}`, "POST", values);
      setUser(account);
      const next = location.state?.from;
      navigate(account.profile ? typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/genie" : "/onboarding", { replace: true });
    } catch (reason) { setError(messageFor(reason)); }
    finally { setBusy(false); }
  }
  return <main className="account-page"><div className="account-form"><Brand /><form onSubmit={submit}>
    <span className="eyebrow">Twiggy Genie</span><h1>{signup ? "Set a place for yourself." : "Welcome back."}</h1>
    <p>{signup ? "Create an account to save what works for you." : "Sign in to pick up your conversation or check an order."}</p>
    {signup && <label>Name<input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>}
    <label>Email<input name="email" type="email" required autoComplete="email" /></label>
    <label>Password<input name="password" type="password" required minLength={10} maxLength={72} autoComplete={signup ? "new-password" : "current-password"} /></label>
    <Notice>{error}</Notice><button className="button" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Log in"} <ArrowRight size={17} /></button>
    <p>{signup ? "Already have an account?" : "New to Twiggy Genie?"} <Link className="text-link" to={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Sign up"}</Link></p>
  </form></div><div className="account-photo"><img src={foodPhoto} alt="" /><span>Competition demo · Simulated delivery</span></div></main>;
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
      if (onboarding) navigate("/genie");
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
