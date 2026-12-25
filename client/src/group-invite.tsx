import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, ApiError, messageFor } from "./api.js";
import { Brand, Notice, Spinner } from "./shell.js";
import { useStore } from "./state.js";

const inviteKey = "twiggy-pending-group-invite";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function savedInvite() {
  try { return sessionStorage.getItem(inviteKey) ?? ""; } catch { return ""; }
}
function updateInvite(token: string) {
  try {
    if (token) sessionStorage.setItem(inviteKey, token);
    else sessionStorage.removeItem(inviteKey);
  } catch { /* The current page keeps the token in memory. */ }
}

export function hasPendingGroupInvite() {
  return tokenPattern.test(savedInvite());
}

export function GroupInvite() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useStore();
  const fragment = location.hash.slice(1);
  const [token, setToken] = useState(() => fragment || savedInvite());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!fragment) return;
    setToken(fragment);
    updateInvite(tokenPattern.test(fragment) ? fragment : "");
    window.history.replaceState(window.history.state, "", location.pathname);
  }, [fragment, location.pathname]);

  async function join() {
    setBusy(true); setError("");
    try {
      const group = await api<{ id: string }>("/api/groups/join", "POST", { token });
      updateInvite("");
      navigate("/groups/" + group.id, { replace: true });
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 404) {
        updateInvite(""); setToken("");
      }
      setError(messageFor(reason));
    } finally { setBusy(false); }
  }
  return <main className="page-width narrow"><Brand />
    <div className="page-heading"><h1>Join a group order</h1></div>
    <section className="panel group-panel">
      <Notice>{error}</Notice>
      {!tokenPattern.test(token) ? <p>This link is invalid or has expired. Ask the host for a new invitation.</p> :
        user === undefined ? <Spinner /> : !user ? <>
          <p>Sign in or create an account to add your dishes with your saved safety preferences.</p>
          <div className="group-actions">
            <Link className="button" to="/login" state={{ from: "/group-invite" }}>Log in</Link>
            <Link className="button secondary" to="/signup" state={{ from: "/group-invite" }}>Create account</Link>
          </div>
        </> : !user.profile ? <><p>Set your delivery profile before joining.</p><Link className="button" to="/onboarding">Set up profile</Link></> :
          <><p>Join as {user.name}. Your saved profile is used to check your own selections.</p>
            <button className="button" disabled={busy} onClick={() => void join()}>{busy ? "Joining…" : "Join group"}</button></>}
    </section>
  </main>;
}
