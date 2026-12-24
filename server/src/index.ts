import { createApp } from "./app.js";
import { advanceActiveOrders } from "./commerce.js";
import { config, db } from "./config.js";
import { pruneExpiredCredentials } from "./auth.js";

const server = createApp().listen(config.PORT, config.HOST, () => {
  console.info(JSON.stringify({ event: "server.started", port: config.PORT }));
});
let advancing = false;
const simulation = setInterval(async () => {
  if (advancing) return;
  advancing = true;
  try { await advanceActiveOrders(); }
  catch { console.warn(JSON.stringify({ event: "simulation.retry" })); }
  finally { advancing = false; }
}, 4000);
simulation.unref();
const cleanup = process.env.NODE_ENV === "production" ? setInterval(() => {
  void pruneExpiredCredentials().catch(() => console.warn(JSON.stringify({ event: "retention.retry" })));
}, 3600000) : undefined;
cleanup?.unref();
function stop() {
  clearInterval(simulation);
  clearInterval(cleanup);
  server.close(() => { void db.$disconnect(); });
  setTimeout(() => process.exit(0), 10000).unref();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
