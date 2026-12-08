'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { str, optionalStr, email, int, bool, bad } = require('../lib/validate');
const { logActivity } = require('../lib/events');

const router = express.Router();
router.use(auth.requireAuth, auth.requireManager);

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function memberWithStats(row) {
  return {
    ...auth.publicUser(row),
    task_count: row.task_count || 0,
    completed_count: row.completed_count || 0,
    open_count: row.open_count || 0,
    submission_count: row.submission_count || 0,
    overdue_count: row.overdue_count || 0,
  };
}

const STATS_SELECT = `
  SELECT u.*,
    (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = u.id) AS task_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = u.id AND t.status IN ('approved','completed')) AS completed_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = u.id AND t.status NOT IN ('approved','completed')) AS open_count,
    (SELECT COUNT(*) FROM submissions s WHERE s.submitted_by = u.id) AS submission_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = u.id AND t.due_date IS NOT NULL
        AND t.due_date < date('now') AND t.status NOT IN ('approved','completed')) AS overdue_count
  FROM users u`;

router.get('/', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.search) {
    where.push('(lower(u.full_name) LIKE ? OR lower(COALESCE(u.email, \'\')) LIKE ? OR lower(COALESCE(u.track, \'\')) LIKE ?)');
    const like = `%${String(req.query.search).toLowerCase()}%`;
    params.push(like, like, like);
  }
  if (req.query.department) {
    where.push('u.department = ?');
    params.push(String(req.query.department));
  }
  if (req.query.track) {
    where.push('u.track = ?');
    params.push(String(req.query.track));
  }
  if (req.query.role) {
    where.push('u.role = ?');
    params.push(String(req.query.role));
  }
  const sql = `${STATS_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY u.role DESC, u.full_name ASC`;
  const rows = db.all(sql, params);
  const tracks = db.all("SELECT DISTINCT track FROM users WHERE track IS NOT NULL ORDER BY track");
  const departments = db.all("SELECT DISTINCT department FROM users WHERE department IS NOT NULL ORDER BY department");
  res.json({
    members: rows.map(memberWithStats),
    tracks: tracks.map((t) => t.track),
    departments: departments.map((d) => d.department),
  });
});

router.get('/reset-requests', (req, res) => {
  const rows = db.all(
    `SELECT pr.id, pr.created_at, u.id AS user_id, u.full_name, u.email
       FROM password_resets pr JOIN users u ON u.id = pr.user_id
      WHERE pr.used_at IS NULL AND pr.expires_at > ?
      ORDER BY pr.created_at DESC`,
    [new Date().toISOString()]
  );
  res.json({ requests: rows });
});

router.post('/', (req, res) => {
  const full_name = str(req.body?.full_name, { field: 'Full name', min: 3, max: 160 });
  const mail = req.body?.email ? email(req.body.email) : null;
  const department = optionalStr(req.body?.department, { field: 'Department', max: 40 });
  const track = optionalStr(req.body?.track, { field: 'Track', max: 80 });
  const result = db.run(
    "INSERT INTO users (full_name, email, department, track, role, is_active) VALUES (?, ?, ?, ?, 'member', 1)",
    [full_name, mail, department, track]
  );
  logActivity(req.user.id, 'member_created', 'user', result.lastInsertRowid, { full_name });
  const created = db.get('SELECT * FROM users WHERE id = ?', [result.lastInsertRowid]);
  res.status(201).json({ member: auth.publicUser(created) });
});

router.get('/:id', (req, res) => {
  const id = int(req.params.id, 'Member id');
  const row = db.get(`${STATS_SELECT} WHERE u.id = ?`, [id]);
  if (!row) return res.status(404).json({ error: 'Member not found.' });
  const tasks = db.all(
    `SELECT t.*, c.chapter_number, s.title AS section_title,
       (SELECT COUNT(*) FROM submissions sub WHERE sub.task_id = t.id) AS submission_count
       FROM tasks t
       LEFT JOIN chapters c ON c.id = t.chapter_id
       LEFT JOIN chapter_sections s ON s.id = t.section_id
      WHERE t.assigned_to = ? ORDER BY COALESCE(t.due_date, '9999') ASC`,
    [id]
  );
  const submissions = db.all(
    `SELECT sub.*, t.title AS task_title FROM submissions sub JOIN tasks t ON t.id = sub.task_id
      WHERE sub.submitted_by = ? ORDER BY sub.submitted_at DESC LIMIT 50`,
    [id]
  );
  const feedback = db.all(
    `SELECT f.*, sub.task_id, t.title AS task_title
       FROM submission_feedback f
       JOIN submissions sub ON sub.id = f.submission_id
       JOIN tasks t ON t.id = sub.task_id
      WHERE sub.submitted_by = ? ORDER BY f.created_at DESC LIMIT 20`,
    [id]
  );
  res.json({ member: memberWithStats(row), tasks, submissions, feedback });
});

router.patch('/:id', (req, res) => {
  const id = int(req.params.id, 'Member id');
  const target = db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!target) return res.status(404).json({ error: 'Member not found.' });

  const full_name = req.body?.full_name === undefined ? target.full_name : str(req.body.full_name, { field: 'Full name', min: 3, max: 160 });
  const mail = req.body?.email === undefined || req.body?.email === '' ? null : email(req.body.email);
  const department = req.body?.department === undefined ? target.department : optionalStr(req.body.department, { field: 'Department', max: 40 });
  const track = req.body?.track === undefined ? target.track : optionalStr(req.body.track, { field: 'Track', max: 80 });
  const is_active = req.body?.is_active === undefined ? !!target.is_active : bool(req.body.is_active, 'is_active');

  if (target.role === 'manager' && !is_active) bad('The manager account cannot be deactivated.');
  if (mail) {
    const clash = db.get('SELECT id FROM users WHERE lower(email) = lower(?) AND id <> ?', [mail, id]);
    if (clash) bad('That email address is already assigned to another team member.');
  }

  db.run(
    `UPDATE users SET full_name = ?, email = ?, department = ?, track = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?`,
    [full_name, mail, department, track, is_active ? 1 : 0, id]
  );
  if (!is_active) db.run('DELETE FROM sessions WHERE user_id = ?', [id]);
  logActivity(req.user.id, 'member_updated', 'user', id, { full_name, is_active });
  const fresh = db.get(`${STATS_SELECT} WHERE u.id = ?`, [id]);
  res.json({ member: memberWithStats(fresh) });
});

/** Creates a one-time invitation link for a member. The raw token is returned once. */
router.post('/:id/invite', (req, res) => {
  const id = int(req.params.id, 'Member id');
  const target = db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!target) return res.status(404).json({ error: 'Member not found.' });
  if (!target.email) bad('Assign an email address to this member before sending an invitation.');
  if (target.password_hash && !req.body?.force) {
    bad('This account already has a password. Generate a password reset link instead.');
  }
  const token = auth.newToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  db.run('UPDATE users SET invite_token = ?, invite_expires_at = ? WHERE id = ?', [auth.hashToken(token), expiresAt, id]);
  logActivity(req.user.id, 'invitation_created', 'user', id, { email: target.email });
  res.json({ link: `/accept-invite?token=${token}`, expires_at: expiresAt, email: target.email });
});

/** Manager-generated password reset link (also used to satisfy member reset requests). */
router.post('/:id/reset-link', (req, res) => {
  const id = int(req.params.id, 'Member id');
  const target = db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!target) return res.status(404).json({ error: 'Member not found.' });
  if (!target.email) bad('Assign an email address before generating a reset link.');
  const token = auth.newToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  db.run('UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?', [auth.hashToken(token), expiresAt, id]);
  db.run("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL", [id]);
  logActivity(req.user.id, 'reset_link_created', 'user', id);
  res.json({ link: `/accept-invite?token=${token}`, expires_at: expiresAt, email: target.email });
});

module.exports = router;
