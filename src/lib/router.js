/**
 * Minimal Zero-Dependency HTTP Router & Static Asset Helper
 */

const fs = require('fs');
const path = require('path');
const { verifyToken } = require('./crypto');
const { store } = require('./store');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const userId = verifyToken(token);
  if (!userId) return null;
  return store.state.users.find((u) => u.id === userId) || null;
}

class Router {
  constructor() {
    this.routes = [];
  }

  register(method, pattern, handler, { auth = false } = {}) {
    const paramNames = [];
    const regexSource = pattern
      .replace(/\/:([A-Za-z0-9_]+)/g, (_full, paramName) => {
        paramNames.push(paramName);
        return '/([^/]+)';
      })
      .replace(/\//g, '\\/');

    const regex = new RegExp(`^${regexSource}$`);
    this.routes.push({ method: method.toUpperCase(), regex, paramNames, handler, auth });
  }

  get(pattern, handler, opts) {
    this.register('GET', pattern, handler, opts);
  }
  post(pattern, handler, opts) {
    this.register('POST', pattern, handler, opts);
  }
  put(pattern, handler, opts) {
    this.register('PUT', pattern, handler, opts);
  }
  patch(pattern, handler, opts) {
    this.register('PATCH', pattern, handler, opts);
  }
  delete(pattern, handler, opts) {
    this.register('DELETE', pattern, handler, opts);
  }

  async handle(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
      });
      res.end();
      return true;
    }

    const urlObj = new URL(req.url, 'http://localhost');
    const pathname = urlObj.pathname;

    for (const route of this.routes) {
      if (route.method !== req.method) continue;
      const match = pathname.match(route.regex);
      if (!match) continue;

      const params = {};
      route.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(match[idx + 1]);
      });

      req.params = params;
      req.query = Object.fromEntries(urlObj.searchParams.entries());
      req.user = getAuthUser(req);

      if (route.auth && !req.user) {
        sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
        return true;
      }

      try {
        if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
          req.body = await parseBody(req);
        } else {
          req.body = {};
        }
        await route.handler(req, res);
      } catch (err) {
        if (err.message === 'Invalid JSON payload') {
          sendJson(res, 400, { error: 'Malformed JSON body.' });
        } else {
          console.error('API Error:', err);
          sendJson(res, 500, { error: 'Internal server error.' });
        }
      }
      return true;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API route not found.' });
      return true;
    }

    return false;
  }
}

function serveStatic(publicDir, req, res) {
  const urlObj = new URL(req.url, 'http://localhost');
  let safePath = path.normalize(decodeURIComponent(urlObj.pathname)).replace(/^(\.\.[/\\])+/, '');
  if (safePath === '/' || safePath === '') {
    safePath = '/index.html';
  }

  let filePath = path.join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(publicDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500);
      res.end('Error loading file');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  });
}

module.exports = {
  Router,
  sendJson,
  serveStatic
};
