import { createApp } from "../server/src/app.js";
import { config } from "../server/src/config.js";

export default createApp({ mcpEndpoint: new URL("/mcp", config.APP_BASE_URL) });
