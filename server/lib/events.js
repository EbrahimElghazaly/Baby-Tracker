'use strict';
const db = require('../db');

function notify(userId, { title, message = null, type = 'info', link = null }) {
  if (!userId) return;
  db.run(
    'INSERT INTO notifications (user_id, title, message, notification_type, link) VALUES (?, ?, ?, ?, ?)',
    [Number(userId), title, message, type, link]
  );
}

function managerId() {
  const row = db.get("SELECT id FROM users WHERE role = 'manager' LIMIT 1");
  return row ? row.id : null;
}

function notifyManager(payload) {
  notify(managerId(), payload);
}

function notifyMembers(payload, exceptUserId = null) {
  const members = db.all("SELECT id FROM users WHERE role = 'member' AND is_active = 1");
  members.forEach((m) => {
    if (exceptUserId && Number(m.id) === Number(exceptUserId)) return;
    notify(m.id, payload);
  });
}

function logActivity(userId, action, entityType = null, entityId = null, details = null) {
  db.run('INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)', [
    userId ? Number(userId) : null,
    action,
    entityType,
    entityId === null || entityId === undefined ? null : String(entityId),
    details === null || details === undefined
      ? null
      : typeof details === 'string'
        ? details
        : JSON.stringify(details),
  ]);
}

module.exports = { notify, notifyManager, notifyMembers, logActivity, managerId };
