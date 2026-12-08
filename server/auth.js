'use strict';
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

const SESSION_COOKIE = 'ch_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 11;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashPassword(password) {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}

function verifyPassword(password, hash) {
  if (!hash) return false;
  try {
    return bcrypt.compareSync(password, hash);
  } catch (_) {
    return false;
  }
}

function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number.';
  }
  if (password.length > 200) return 'Password is too long.';
  return null;
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    department: row.department,
    track: row.track,
    role: row.role,
    avatar_url: row.avatar_url,
    is_active: !!row.is_active,
    has_password: !!row.password_hash,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

function createSession(userId, userAgent) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.run('INSERT INTO sessions (id, user_id, user_agent, expires_at) VALUES (?, ?, ?, ?)', [
    hashToken(token),
    userId,
    userAgent ? String(userAgent).slice(0, 250) : null,
    expiresAt,
  ]);
  return { token, expiresAt };
}

function destroySession(token) {
  if (!token) return;
  db.run('DELETE FROM sessions WHERE id = ?', [hashToken(token)]);
}

function userForToken(token) {
  if (!token) return null;
  const row = db.get(
    `SELECT u.*, s.expires_at AS session_expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ?`,
    [hashToken(token)]
  );
  if (!row) return null;
  if (new Date(row.session_expires_at).getTime() < Date.now()) {
    db.run('DELETE FROM sessions WHERE id = ?', [hashToken(token)]);
    return null;
  }
  if (!row.is_active) return null;
  return row;
}

function isSecureRequest(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req, res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(req, res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
  });
}

function attachUser(req, res, next) {
  const token = req.cookies ? req.cookies[SESSION_COOKIE] : null;
  req.sessionToken = token;
  req.user = userForToken(token);
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  next();
}

function requireManager(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  if (req.user.role !== 'manager') return res.status(403).json({ error: 'Manager access required.' });
  next();
}

module.exports = {
  SESSION_COOKIE,
  hashToken,
  newToken,
  hashPassword,
  verifyPassword,
  passwordProblem,
  publicUser,
  createSession,
  destroySession,
  userForToken,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  requireAuth,
  requireManager,
};
