/**
 * DraftBoard — Collaborative Project Management & Kanban Server
 * Zero external npm dependencies. Runs out-of-the-box with `node server.js`
 * on restricted college / campus networks without requiring `npm install`.
 */

const http = require('http');
const path = require('path');
const { Router, serveStatic } = require('./src/lib/router');
const { registerApiRoutes } = require('./src/routes/api');
const { wsHub } = require('./src/lib/ws');

const PORT = Number(process.env.PORT) || 3002;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const router = new Router();
registerApiRoutes(router);

const server = http.createServer(async (req, res) => {
  const handledByApi = await router.handle(req, res);
  if (!handledByApi) {
    serveStatic(PUBLIC_DIR, req, res);
  }
});

// Attach native RFC 6455 WebSocket upgrade server for live Kanban & notification updates
wsHub.attach(server);

server.listen(PORT, HOST, () => {
  console.log(`DraftBoard server listening on http://${HOST}:${PORT}`);
});
