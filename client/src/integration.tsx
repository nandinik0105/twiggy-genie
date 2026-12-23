import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clipboard, Code2, ExternalLink, KeyRound } from "lucide-react";
import { api, messageFor } from "./api.js";
import { Brand, Notice, Spinner } from "./shell.js";
import { useStore } from "./state.js";

type IntegrationInfo = { endpoint: string; tools: { name: string; description: string }[] };
export function Integration() {
  const { user } = useStore();
  const [info, setInfo] = useState<IntegrationInfo>();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api<IntegrationInfo>("/api/integration").then(setInfo).catch(reason => setError(messageFor(reason))); }, []);
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setStatus("Copied."); } catch (reason) { setError(messageFor(reason)); }
  }
  const base = info ? new URL(info.endpoint).origin : "";
  return <div className="public docs-page"><header className="topbar"><Brand /><Link className="button small" to={user ? "/genie" : "/login"}>{user ? "Back to Genie" : "Log in"}</Link></header>
    <main className="page-width narrow"><div className="page-heading"><span className="eyebrow"><Code2 size={17} /> Developer integration</span><h1>Connect over MCP</h1>
      <p>Discover menus, edit carts and place simulated orders through authenticated Streamable HTTP.</p></div>
      <Notice>{error}</Notice>{!info && !error && <Spinner />}
      {info && <>
        <section className="panel doc-section"><h2>Endpoint</h2><div className="copy-row"><code>{info.endpoint}</code>
          <button className="icon" aria-label="Copy MCP endpoint" onClick={() => void copy(info.endpoint)}><Clipboard size={18} /></button></div>
          <p>Transport <b>Streamable HTTP</b> · Authentication <b>Bearer token</b></p>
          {user ? <div className="form-actions">
            <button className="button small" disabled={busy} onClick={async () => {
              setBusy(true); setError("");
              try { setToken((await api<{ token: string }>("/api/integration/token", "POST")).token); setStatus("Token expires in one hour."); }
              catch (reason) { setError(messageFor(reason)); }
              finally { setBusy(false); }
            }}><KeyRound size={16} /> Create connection token</button>
            <button className="button secondary small" disabled={busy} onClick={async () => {
              try { await api("/api/integration/tokens", "DELETE"); setToken(""); setStatus("Connection tokens revoked."); }
              catch (reason) { setError(messageFor(reason)); }
            }}>Revoke tokens</button></div> : <Link className="text-link" to="/login">Log in for a connection token <ArrowRight size={16} /></Link>}
          {token && <div className="copy-row"><input aria-label="Connection token" type="password" readOnly value={token} />
            <button className="button secondary small" onClick={() => void copy(token)}>Copy token</button></div>}<p role="status">{status}</p>
        </section>
        <section className="panel doc-section"><h2>Competition evaluation token</h2><p>Each valid request creates a fresh account. Choose a supported city and send the profile as JSON.</p>
          <pre>{`POST ${base}/api/eval/token\nContent-Type: application/json\n\n{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}`}</pre></section>
        <section className="panel doc-section"><h2>Connect MCP Inspector</h2><ol>
          <li>Run <code>npx @modelcontextprotocol/inspector</code> and open its local interface.</li>
          <li>Select Streamable HTTP and enter the endpoint shown above.</li>
          <li>Add the <code>Authorization</code> header with value <code>Bearer YOUR_TOKEN</code>.</li>
          <li>Connect, list tools, and run <code>view_cart</code> to verify authentication.</li>
        </ol><p>Check token expiry and city setup if an authenticated call fails. For high-value orders, collect a second approval after the tool returns the next confirmation ID.</p>
          <p>Protocol integration is covered by an official TypeScript SDK client test.</p>
          <a className="text-link" href="https://modelcontextprotocol.io/docs/tools/inspector" target="_blank" rel="noreferrer">MCP Inspector guide <ExternalLink size={15} /></a></section>
        <section className="panel doc-section"><h2>Tool catalogue</h2>{info.tools.map(tool => <div className="tool-doc" key={tool.name}><code>{tool.name}</code><p>{tool.description}</p></div>)}</section>
      </>}
    </main></div>;
}

type Report = {
  status: string; message?: string; tested?: number; passed?: number; failed?: number; constraint_violations?: number;
  model?: string; at?: string; tasks?: { id: number; passed: boolean; reasons: string[] }[];
};
export function Evaluations() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => { void api<Report>("/api/evaluations").then(setReport).catch(reason => setError(messageFor(reason))); }, []);
  return <div className="public docs-page"><header className="topbar"><Brand /><Link className="text-link" to="/integration">Developer integration <ArrowRight size={16} /></Link></header>
    <main className="page-width narrow"><div className="page-heading"><span className="eyebrow">Official competition intents</span><h1>Evaluation results</h1>
      <p>The official suite evaluates real Genie turns and checks outcomes against actual cart, tool and order state.</p></div>
      <Notice>{error}</Notice>{!report && !error && <Spinner />}
      {report && <section className="panel doc-section"><h2>{report.status === "completed" ? "Latest live run" : "Run status"}</h2><p>{report.message}</p>
        {typeof report.tested === "number" && <dl className="report-metrics">
          <div><dt>Tested</dt><dd>{report.tested}</dd></div><div><dt>Passed</dt><dd>{report.passed ?? "—"}</dd></div>
          <div><dt>Failed</dt><dd>{report.failed ?? "—"}</dd></div><div><dt>Constraint violations</dt><dd>{report.constraint_violations ?? "—"}</dd></div>
        </dl>}
        {report.model && <p>{report.model} · {report.at}</p>}
        {report.tasks?.map(task => <div className="tool-doc" key={task.id}><b>Intent {task.id} · {task.passed ? "Passed" : "Failed"}</b><p>{task.reasons.join(" ")}</p></div>)}
        <pre>npm run eval</pre>
      </section>}
    </main></div>;
}
