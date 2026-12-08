'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { int, bad } = require('../lib/validate');

const router = express.Router();
router.use(auth.requireAuth);

const ACTIVE_STATUSES = ['not_started', 'in_progress', 'submitted', 'under_review', 'revision_required'];

function chapterProgress(chapterId) {
  const tasks = db.all('SELECT status FROM tasks WHERE chapter_id = ?', [chapterId]);
  const total = tasks.length;
  const done = tasks.filter((t) => ['approved', 'completed'].includes(t.status)).length;
  const sections = db.all(
    `SELECT s.id, s.section_number, s.title,
            (SELECT COUNT(*) FROM tasks t WHERE t.section_id = s.id) AS task_count,
            (SELECT COUNT(*) FROM tasks t WHERE t.section_id = s.id AND t.status IN ('approved','completed')) AS done_count
       FROM chapter_sections s WHERE s.chapter_id = ? ORDER BY s.section_number, s.id`,
    [chapterId]
  );
  return {
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : 0,
    sections: sections.map((s) => ({
      ...s,
      percent: s.task_count ? Math.round((s.done_count / s.task_count) * 100) : 0,
    })),
  };
}

router.get('/dashboard', (req, res) => {
  const user = req.user;
  const chapters = db.all('SELECT * FROM chapters ORDER BY chapter_number');
  const project = db.get('SELECT * FROM projects ORDER BY id LIMIT 1');
  const chapterId = chapters.length ? chapters[0].id : null;

  if (user.role === 'manager') {
    const members = db.all("SELECT id, full_name, track, department, is_active FROM users WHERE role = 'member' ORDER BY full_name");
    const tasks = db.all(
      `SELECT t.*, u.full_name AS assignee_name, s.title AS section_title, s.section_number
         FROM tasks t LEFT JOIN users u ON u.id = t.assigned_to
         LEFT JOIN chapter_sections s ON s.id = t.section_id`
    );
    const today = new Date().toISOString().slice(0, 10);
    const submissions = db.all(
      `SELECT sub.*, t.title AS task_title, u.full_name AS submitter_name
         FROM submissions sub JOIN tasks t ON t.id = sub.task_id
         LEFT JOIN users u ON u.id = sub.submitted_by
        ORDER BY sub.submitted_at DESC LIMIT 6`
    );
    const activity = db.all(
      `SELECT a.*, u.full_name AS user_name FROM activity_logs a
         LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC, a.id DESC LIMIT 8`
    );
    const upcoming = db.all(
      `SELECT t.id, t.title, t.due_date, t.status, t.priority, u.full_name AS assignee_name
         FROM tasks t LEFT JOIN users u ON u.id = t.assigned_to
        WHERE t.due_date IS NOT NULL AND t.status NOT IN ('approved','completed')
        ORDER BY t.due_date LIMIT 6`
    );
    const trackCounts = db.all(
      "SELECT track, COUNT(*) AS count FROM users WHERE role = 'member' GROUP BY track ORDER BY count DESC"
    );
    const statusCounts = db.all('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status');

    const pendingSubmissions = submissions.filter((s) => ['submitted', 'under_review'].includes(s.status)).length;
    const totalPending = db.get("SELECT COUNT(*) AS c FROM submissions WHERE status IN ('submitted','under_review')").c;

    return res.json({
      role: 'manager',
      project,
      chapters,
      stats: {
        members: members.length,
        activeMembers: members.filter((m) => m.is_active).length,
        tasks: tasks.length,
        activeTasks: tasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
        completedTasks: tasks.filter((t) => ['approved', 'completed'].includes(t.status)).length,
        pendingSubmissions: totalPending,
        revisionsRequested: tasks.filter((t) => t.status === 'revision_required').length,
        overdueTasks: tasks.filter((t) => t.due_date && t.due_date < today && !['approved', 'completed'].includes(t.status)).length,
        progress: chapterId ? chapterProgress(chapterId).percent : 0,
      },
      chapterProgress: chapterId ? chapterProgress(chapterId) : null,
      statusCounts,
      trackCounts,
      recentSubmissions: submissions.slice(0, 5),
      latestSubmissionsCount: pendingSubmissions,
      activity,
      upcoming,
      members,
    });
  }

  const myTasks = db.all(
    `SELECT t.*, s.title AS section_title, s.section_number, c.chapter_number
       FROM tasks t LEFT JOIN chapter_sections s ON s.id = t.section_id
       LEFT JOIN chapters c ON c.id = t.chapter_id
      WHERE t.assigned_to = ? ORDER BY COALESCE(t.due_date,'9999-12-31')`,
    [user.id]
  );
  const mySubmissions = db.all(
    `SELECT sub.*, t.title AS task_title FROM submissions sub JOIN tasks t ON t.id = sub.task_id
      WHERE sub.submitted_by = ? ORDER BY sub.submitted_at DESC LIMIT 8`,
    [user.id]
  );
  const feedback = db.all(
    `SELECT f.*, t.title AS task_title, sub.version_number, u.full_name AS manager_name
       FROM submission_feedback f
       JOIN submissions sub ON sub.id = f.submission_id
       JOIN tasks t ON t.id = sub.task_id
       LEFT JOIN users u ON u.id = f.manager_id
      WHERE sub.submitted_by = ? ORDER BY f.created_at DESC LIMIT 6`,
    [user.id]
  );
  const today = new Date().toISOString().slice(0, 10);
  const done = myTasks.filter((t) => ['approved', 'completed'].includes(t.status)).length;

  res.json({
    role: 'member',
    project,
    chapters,
    stats: {
      tasks: myTasks.length,
      activeTasks: myTasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
      completedTasks: done,
      pendingSubmissions: mySubmissions.filter((s) => ['submitted', 'under_review'].includes(s.status)).length,
      revisionsRequested: myTasks.filter((t) => t.status === 'revision_required').length,
      overdueTasks: myTasks.filter((t) => t.due_date && t.due_date < today && !['approved', 'completed'].includes(t.status)).length,
      progress: myTasks.length ? Math.round((done / myTasks.length) * 100) : 0,
    },
    myTasks,
    mySubmissions,
    feedback,
    upcoming: myTasks
      .filter((t) => t.due_date && !['approved', 'completed'].includes(t.status))
      .slice(0, 6),
  });
});

router.get('/notifications', (req, res) => {
  const rows = db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50', [req.user.id]);
  const unread = db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id]).c;
  res.json({ notifications: rows, unread });
});

router.post('/notifications/:id/read', (req, res) => {
  const id = int(req.params.id, 'Notification id');
  const row = db.get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!row) bad('Notification not found.', 404);
  db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req, res) => {
  db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.id]);
  res.json({ ok: true });
});

router.get('/activity', auth.requireManager, (req, res) => {
  const limit = Math.min(int(req.query.limit || 100, 'Limit'), 300);
  const rows = db.all(
    `SELECT a.*, u.full_name AS user_name FROM activity_logs a
       LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    [limit]
  );
  res.json({ activity: rows });
});

router.get('/project', (req, res) => {
  const project = db.get('SELECT * FROM projects ORDER BY id LIMIT 1');
  const chapters = db.all('SELECT * FROM chapters ORDER BY chapter_number');
  const members = req.user.role === 'manager'
    ? db.all("SELECT id, full_name, track, department, email, role, is_active FROM users ORDER BY role DESC, full_name")
    : db.all("SELECT id, full_name, track, department, role FROM users ORDER BY role DESC, full_name");
  res.json({ project, chapters, members });
});

module.exports = router;
