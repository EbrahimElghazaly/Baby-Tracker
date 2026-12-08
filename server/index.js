'use strict';
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./db');
const auth = require('./auth');
const { HttpError } = require('./lib/validate');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.resolve(__dirname, '..');
const CLIENT_DIST = path.join(ROOT, 'client', 'dist');

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());

// Security headers (no external CDNs are used, so the CSP can stay strict).
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; " +
      "font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );
  if (process.env.NODE_ENV === 'production' && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(auth.attachUser);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, driver: db.driver, time: new Date().toISOString() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/overview'));
app.use('/api/team', require('./routes/team'));
app.use('/api', require('./routes/project'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api', require('./routes/submissions'));
app.use('/api/reports', require('./routes/reports'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

// Static client (built by Vite). Unknown non-API paths fall back to index.html.
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  app.get(/.*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) =>
    res
      .status(200)
      .type('html')
      .send('<h1>CAPSTONE HUB API</h1><p>The client bundle is not built. Run <code>npm run build</code>.</p>')
  );
}

// Central error handler: never leak stack traces or SQL details to clients.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details || undefined });
  }
  if (err && (err.code === 'LIMIT_FILE_SIZE' || err.code === 'INVALID_FILE_TYPE')) {
    return res.status(400).json({ error: err.message });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' });
  }
  console.error('[capstone-hub] unhandled error:', err?.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

db.init();

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CAPSTONE HUB listening on http://0.0.0.0:${PORT} (db driver: ${db.driver})`);
  });
}

module.exports = app;
