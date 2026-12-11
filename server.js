'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3200;
const HOST = process.env.HOST || '127.0.0.1';
const VERSION = '1.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  );
}

function sendJson(res, status, data) {
  securityHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function resolvePublicFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded === '/' ? '/index.html' : decoded;
  const filePath = path.resolve(PUBLIC, `.${relative}`);
  if (!filePath.startsWith(PUBLIC + path.sep)) return null;
  return filePath;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    securityHeaders(res);
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  } catch {
    securityHeaders(res);
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'HemoLens',
      version: VERSION,
      processing: 'client-side only',
      patientDataStored: false
    });
    return;
  }

  if (pathname === '/favicon.ico') pathname = '/favicon.svg';

  const filePath = resolvePublicFile(pathname);
  if (!filePath) {
    securityHeaders(res);
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      securityHeaders(res);
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>404 · HemoLens</title><body style="font-family:system-ui;padding:48px;background:#f6f1eb;color:#2a2022"><h1>页面不存在</h1><p><a href="/" style="color:#8c2f45">返回 HemoLens</a></p></body>');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    securityHeaders(res);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    if (filePath.includes(`${path.sep}vendor${path.sep}`) || filePath.includes(`${path.sep}assets${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (['.html', '.css', '.js', '.svg'].includes(ext)) {
      // The app is a local tool; always revalidate editable source files so a
      // browser refresh never leaves a user staring at a stale interface.
      res.setHeader('Cache-Control', 'no-cache');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
    res.setHeader('Content-Length', stat.size);
    if (req.method === 'HEAD') {
      res.writeHead(200);
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    });
    res.writeHead(200);
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log('');
  console.log('  HemoLens · 贫血智能分诊与分型解释');
  console.log(`  ${url}`);
  console.log('  All analysis runs locally in the browser; no CBC data is sent or stored.');
  console.log('  按 Ctrl+C 停止服务。');
  console.log('');
  if (process.env.OPEN_BROWSER === '1' && process.platform === 'win32') {
    try {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } catch {
      // The URL above can be opened manually.
    }
  }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。可设置 PORT 后重新启动。`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
