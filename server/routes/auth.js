'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const auth = require('../auth');
const { str, email, bad } = require('../lib/validate');
const { logActivity } = require('../lib/events');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.' },
});

function managerRow() {
  return db.get("SELECT id, password_hash FROM users WHERE role = 'manager' LIMIT 1");
}

router.get('/session', (req, res) => {
  const manager = managerRow();
  res.json({
    authenticated: !!req.user,
    user: auth.publicUser(req.user),
    needsManagerSetup: !!(manager && !manager.password_hash),
  });
});

router.post('/login', loginLimiter, (req, res) => {
  const mail = email(req.body?.email);
  const password = str(req.body?.password, { field: 'Password', min: 1, max: 200 });
  const user = db.get('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1', [mail]);

  if (!user || !user.password_hash || !auth.verifyPassword(password, user.password_hash)) {
    logActivity(user ? user.id : null, 'login_failed', 'user', user ? user.id : null, { email: mail });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'This account is deactivated. Please contact the manager.' });
  }

  const { token } = auth.createSession(user.id, req.headers['user-agent']);
  auth.setSessionCookie(req, res, token);
  db.run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", [user.id]);
  logActivity(user.id, 'login', 'user', user.id);
  return res.json({ user: auth.publicUser(user) });
});

/**
 * First-run bootstrap for the single manager account.
 * Only usable while the manager row exists with no password yet; afterwards it
 * is permanently closed and the manager must sign in normally.
 */
router.post('/manager-setup', loginLimiter, (req, res) => {
  const manager = managerRow();
  if (!manager) return res.status(400).json({ error: 'No manager account exists in this workspace.' });
  if (manager.password_hash) {
    return res.status(409).json({ error: 'The manager account is already set up. Please sign in.' });
  }
  const row = db.get('SELECT * FROM users WHERE id = ?', [manager.id]);
  const mail = email(req.body?.email);
  if (String(row.email || '').toLowerCase() !== mail) {
    return res.status(400).json({ error: 'That email does not match the manager account for this workspace.' });
  }
  const problem = auth.passwordProblem(req.body?.password);
  if (problem) bad(problem);

  db.run("UPDATE users SET password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?", [
    auth.hashPassword(req.body.password),
    manager.id,
  ]);
  const { token } = auth.createSession(manager.id, req.headers['user-agent']);
  auth.setSessionCookie(req, res, token);
  logActivity(manager.id, 'manager_account_setup', 'user', manager.id);
  const fresh = db.get('SELECT * FROM users WHERE id = ?', [manager.id]);
  return res.json({ user: auth.publicUser(fresh) });
});

router.post('/logout', (req, res) => {
  auth.destroySession(req.sessionToken);
  auth.clearSessionCookie(req, res);
  res.json({ ok: true });
});

router.get('/me', auth.requireAuth, (req, res) => {
  const unread = db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]);
  res.json({ user: auth.publicUser(req.user), unread_notifications: unread ? unread.c : 0 });
});

/** Public: inspect an invitation / password setup token before showing the form. */
router.get('/invite/:token', (req, res) => {
  const hash = auth.hashToken(req.params.token);
  const user = db.get('SELECT * FROM users WHERE invite_token = ? OR reset_token = ?', [hash, hash]);
  if (!user) return res.json({ valid: false, reason: 'This link is not valid. Ask the manager for a new invitation.' });
  const expires = user.invite_token === hash ? user.invite_expires_at : user.reset_expires_at;
  if (!expires || new Date(expires).getTime() < Date.now()) {
    return res.json({ valid: false, reason: 'This link has expired. Ask the manager for a new one.' });
  }
  return res.json({
    valid: true,
    kind: user.invite_token === hash ? 'invite' : 'reset',
    full_name: user.full_name,
    email: user.email,
    role: user.role,
  });
});

/** Accept an invitation or reset link: sets the password and signs the account in. */
router.post('/accept', (req, res) => {
  const token = str(req.body?.token, { field: 'Token', min: 20, max: 200 });
  const problem = auth.passwordProblem(req.body?.password);
  if (problem) bad(problem);

  const hash = auth.hashToken(token);
  const user = db.get('SELECT * FROM users WHERE invite_token = ? OR reset_token = ?', [hash, hash]);
  if (!user) return res.status(400).json({ error: 'This link is not valid. Ask the manager for a new invitation.' });

  const isInvite = user.invite_token === hash;
  const expires = isInvite ? user.invite_expires_at : user.reset_expires_at;
  if (!expires || new Date(expires).getTime() < Date.now()) {
    return res.status(400).json({ error: 'This link has expired. Ask the manager for a new one.' });
  }

  db.run(
    `UPDATE users
        SET password_hash = ?, invite_token = NULL, invite_expires_at = NULL,
            reset_token = NULL, reset_expires_at = NULL, is_active = 1,
            updated_at = datetime('now')
      WHERE id = ?`,
    [auth.hashPassword(req.body.password), user.id]
  );
  db.run('UPDATE password_resets SET used_at = datetime(\'now\') WHERE user_id = ? AND used_at IS NULL', [user.id]);

  const { token: sessionToken } = auth.createSession(user.id, req.headers['user-agent']);
  auth.setSessionCookie(req, res, sessionToken);
  logActivity(user.id, isInvite ? 'invitation_accepted' : 'password_reset_completed', 'user', user.id);

  const fresh = db.get('SELECT * FROM users WHERE id = ?', [user.id]);
  res.json({ user: auth.publicUser(fresh) });
});

/** Member-initiated reset request. Always answers generically (no account enumeration). */
router.post('/forgot', forgotLimiter, (req, res) => {
  const mail = email(req.body?.email);
  const user = db.get('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1', [mail]);
  if (user) {
    const pending = db.get('SELECT id FROM password_resets WHERE user_id = ? AND used_at IS NULL', [user.id]);
    if (!pending) {
      db.run('INSERT INTO password_resets (user_id, token_hash, requested_via, expires_at) VALUES (?, ?, ?, ?)', [
        user.id,
        auth.hashToken(auth.newToken()),
        'forgot',
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      ]);
      logActivity(user.id, 'password_reset_requested', 'user', user.id);
    }
  }
  res.json({
    ok: true,
    message: 'If that email belongs to a team account, a reset request has been recorded for the manager.',
  });
});

router.post('/change-password', auth.requireAuth, (req, res) => {
  const current = str(req.body?.current_password, { field: 'Current password', min: 1, max: 200 });
  const problem = auth.passwordProblem(req.body?.new_password);
  if (problem) bad(problem);
  if (!auth.verifyPassword(current, req.user.password_hash)) {
    return res.status(400).json({ error: 'Your current password is incorrect.' });
  }
  db.run("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", [
    auth.hashPassword(req.body.new_password),
    req.user.id,
  ]);
  logActivity(req.user.id, 'password_changed', 'user', req.user.id);
  res.json({ ok: true });
});

module.exports = router;
