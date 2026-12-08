'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const storage = require('../lib/storage');
const { str, optionalStr, oneOf, isoDate, int, optionalInt, bad } = require('../lib/validate');
const { logActivity, notify, notifyManager } = require('../lib/events');

const router = express.Router();
router.use(auth.requireAuth);

const STATUSES = ['not_started', 'in_progress', 'submitted', 'under_review', 'revision_required', 'approved', 'completed'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const MEMBER_SETTABLE = ['not_started', 'in_progress'];

const uploadAttachment = storage.makeUploader(storage.DOCUMENT_EXT);

const TASK_SELECT = `
  SELECT t.*, u.full_name AS assignee_name, u.track AS assignee_track, u.department AS assignee_department,
         c.chapter_number, c.chapter_title, s.title AS section_title, s.section_number,
         (SELECT COUNT(*) FROM submissions sub WHERE sub.task_id = t.id) AS submission_count,
         (SELECT MAX(sub.submitted_at) FROM submissions sub WHERE sub.task_id = t.id) AS last_submission_at
    FROM tasks t
    LEFT JOIN users u ON u.id = t.assigned_to
    LEFT JOIN chapters c ON c.id = t.chapter_id
    LEFT JOIN chapter_sections s ON s.id = t.section_id`;

function taskOr404(id) {
  const task = db.get(`${TASK_SELECT} WHERE t.id = ?`, [id]);
  if (!task) bad('Task not found.', 404);
  return task;
}

function assertTaskAccess(user, task) {
  if (user.role === 'manager') return;
  if (Number(task.assigned_to) !== Number(user.id)) {
    bad('You do not have access to this task.', 403);
  }
}

router.get('/', (req, res) => {
  const where = [];
  const params = [];

  if (req.user.role === 'member') {
    where.push('t.assigned_to = ?');
    params.push(req.user.id);
  } else if (req.query.assigned_to) {
    where.push('t.assigned_to = ?');
    params.push(int(req.query.assigned_to, 'Member id'));
  }

  if (req.query.status) {
    const status = oneOf(req.query.status, STATUSES, 'Status');
    where.push('t.status = ?');
    params.push(status);
  }
  if (req.query.priority) {
    where.push('t.priority = ?');
    params.push(oneOf(req.query.priority, PRIORITIES, 'Priority'));
  }
  if (req.query.chapter_id) {
    where.push('t.chapter_id = ?');
    params.push(int(req.query.chapter_id, 'Chapter id'));
  }
  if (req.query.section_id) {
    where.push('t.section_id = ?');
    params.push(int(req.query.section_id, 'Section id'));
  }
  if (req.query.track) {
    where.push('t.track = ?');
    params.push(String(req.query.track));
  }
  if (req.query.overdue === '1') {
    where.push("t.due_date IS NOT NULL AND t.due_date < date('now') AND t.status NOT IN ('approved','completed')");
  }
  if (req.query.search) {
    const like = `%${String(req.query.search).toLowerCase()}%`;
    where.push("(lower(t.title) LIKE ? OR lower(COALESCE(t.description,'')) LIKE ? OR lower(COALESCE(u.full_name,'')) LIKE ?)");
    params.push(like, like, like);
  }

  const sortable = { due_date: 'COALESCE(t.due_date, \'9999-12-31\')', created_at: 't.created_at', priority: "CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END", title: 't.title' };
  const sortKey = sortable[String(req.query.sort || 'due_date')] || sortable.due_date;
  const dir = String(req.query.dir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const rows = db.all(`${TASK_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${sortKey} ${dir}`, params);
  res.json({ tasks: rows, total: rows.length, statuses: STATUSES, priorities: PRIORITIES });
});

router.get('/:id', (req, res) => {
  const task = taskOr404(int(req.params.id, 'Task id'));
  assertTaskAccess(req.user, task);

  const submissionWhere = req.user.role === 'manager' ? 'sub.task_id = ?' : 'sub.task_id = ? AND sub.submitted_by = ?';
  const params = req.user.role === 'manager' ? [task.id] : [task.id, req.user.id];
  const submissions = db.all(
    `SELECT sub.*, u.full_name AS submitter_name, r.full_name AS reviewer_name
       FROM submissions sub
       LEFT JOIN users u ON u.id = sub.submitted_by
       LEFT JOIN users r ON r.id = sub.reviewed_by
      WHERE ${submissionWhere} ORDER BY sub.version_number DESC`,
    params
  );
  const feedback = submissions.length
    ? db.all(
        `SELECT f.*, u.full_name AS manager_name FROM submission_feedback f
           LEFT JOIN users u ON u.id = f.manager_id
          WHERE f.submission_id IN (${submissions.map(() => '?').join(',')})
          ORDER BY f.created_at DESC`,
        submissions.map((s) => s.id)
      )
    : [];
  const attachments = db.all('SELECT id, file_name, size_bytes, mime_type, uploaded_at FROM task_attachments WHERE task_id = ?', [task.id]);
  res.json({ task, submissions, feedback, attachments });
});

router.post('/', auth.requireManager, (req, res) => {
  const title = str(req.body?.title, { field: 'Task title', min: 3, max: 200 });
  const description = optionalStr(req.body?.description, { field: 'Description', max: 8000 });
  const assigned_to = int(req.body?.assigned_to, 'Assignee');
  const assignee = db.get('SELECT id, role FROM users WHERE id = ?', [assigned_to]);
  if (!assignee) bad('The selected assignee does not exist.');
  if (assignee.role === 'manager') bad('Tasks must be assigned to a team member.');
  const chapter_id = optionalInt(req.body?.chapter_id, { field: 'Chapter' });
  const section_id = optionalInt(req.body?.section_id, { field: 'Section' });
  if (section_id) {
    const section = db.get('SELECT * FROM chapter_sections WHERE id = ?', [section_id]);
    if (!section) bad('The selected section does not exist.');
    if (chapter_id && Number(section.chapter_id) !== Number(chapter_id)) bad('The selected section does not belong to that chapter.');
  }
  const priority = req.body?.priority === undefined ? 'medium' : oneOf(req.body.priority, PRIORITIES, 'Priority');
  const track = optionalStr(req.body?.track, { field: 'Track', max: 80 });
  const start_date = isoDate(req.body?.start_date, 'Start date');
  const due_date = isoDate(req.body?.due_date, 'Due date');
  if (start_date && due_date && due_date < start_date) bad('The due date cannot be before the start date.');

  const result = db.run(
    `INSERT INTO tasks (chapter_id, section_id, assigned_to, title, description, track, priority, status, start_date, due_date, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?)`,
    [chapter_id, section_id, assigned_to, title, description, track, priority, start_date, due_date, req.user.id]
  );
  logActivity(req.user.id, 'task_created', 'task', result.lastInsertRowid, { title, assigned_to });
  notify(assigned_to, {
    title: 'New task assigned',
    message: `${title}${due_date ? ` · due ${due_date}` : ''}`,
    type: 'task',
    link: `/tasks/${result.lastInsertRowid}`,
  });
  res.status(201).json({ task: taskOr404(result.lastInsertRowid) });
});

/** Bulk creation used after the manager approves generated task suggestions. */
router.post('/bulk', auth.requireManager, (req, res) => {
  const incoming = req.body?.tasks;
  if (!Array.isArray(incoming) || !incoming.length) bad('Provide at least one task.');
  if (incoming.length > 100) bad('Too many tasks in one batch (max 100).');

  const created = db.tx(() =>
    incoming.map((row) => {
      const title = str(row?.title, { field: 'Task title', min: 3, max: 200 });
      const assigned_to = int(row?.assigned_to, 'Assignee');
      const assignee = db.get('SELECT id, role FROM users WHERE id = ?', [assigned_to]);
      if (!assignee || assignee.role === 'manager') bad('Each task must be assigned to a team member.');
      const result = db.run(
        `INSERT INTO tasks (chapter_id, section_id, assigned_to, title, description, track, priority, status, due_date, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?)`,
        [
          optionalInt(row?.chapter_id, { field: 'Chapter' }),
          optionalInt(row?.section_id, { field: 'Section' }),
          assigned_to,
          title,
          optionalStr(row?.description, { field: 'Description', max: 8000 }),
          optionalStr(row?.track, { field: 'Track', max: 80 }),
          row?.priority === undefined ? 'medium' : oneOf(row.priority, PRIORITIES, 'Priority'),
          isoDate(row?.due_date, 'Due date'),
          req.user.id,
        ]
      );
      notify(assigned_to, { title: 'New task assigned', message: title, type: 'task', link: `/tasks/${result.lastInsertRowid}` });
      return taskOr404(result.lastInsertRowid);
    })
  );
  logActivity(req.user.id, 'tasks_bulk_created', 'task', null, { count: created.length });
  res.status(201).json({ tasks: created, count: created.length });
});

router.patch('/:id', (req, res) => {
  const task = taskOr404(int(req.params.id, 'Task id'));
  assertTaskAccess(req.user, task);

  if (req.user.role === 'member') {
    // Members may only advance the status of their own task, never redefine it.
    const status = oneOf(req.body?.status, MEMBER_SETTABLE, 'Status');
    if (['submitted', 'under_review', 'approved', 'completed', 'revision_required'].includes(task.status) && status !== 'in_progress') {
      bad('This task is waiting on a submission review. Upload your deliverable or wait for manager feedback.', 409);
    }
    db.run("UPDATE tasks SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, task.id]);
    logActivity(req.user.id, 'task_status_updated', 'task', task.id, { status });
    return res.json({ task: taskOr404(task.id) });
  }

  const title = req.body?.title === undefined ? task.title : str(req.body.title, { field: 'Task title', min: 3, max: 200 });
  const description = req.body?.description === undefined ? task.description : optionalStr(req.body.description, { field: 'Description', max: 8000 });
  const priority = req.body?.priority === undefined ? task.priority : oneOf(req.body.priority, PRIORITIES, 'Priority');
  const status = req.body?.status === undefined ? task.status : oneOf(req.body.status, STATUSES, 'Status');
  const track = req.body?.track === undefined ? task.track : optionalStr(req.body.track, { field: 'Track', max: 80 });
  const start_date = req.body?.start_date === undefined ? task.start_date : isoDate(req.body.start_date, 'Start date');
  const due_date = req.body?.due_date === undefined ? task.due_date : isoDate(req.body.due_date, 'Due date');
  const chapter_id = req.body?.chapter_id === undefined ? task.chapter_id : optionalInt(req.body.chapter_id, { field: 'Chapter' });
  const section_id = req.body?.section_id === undefined ? task.section_id : optionalInt(req.body.section_id, { field: 'Section' });

  let assigned_to = task.assigned_to;
  let reassigned = false;
  if (req.body?.assigned_to !== undefined) {
    assigned_to = int(req.body.assigned_to, 'Assignee');
    const assignee = db.get('SELECT id, role FROM users WHERE id = ?', [assigned_to]);
    if (!assignee || assignee.role === 'manager') bad('Tasks must be assigned to a team member.');
    reassigned = Number(assigned_to) !== Number(task.assigned_to);
  }
  if (start_date && due_date && due_date < start_date) bad('The due date cannot be before the start date.');

  db.run(
    `UPDATE tasks SET chapter_id = ?, section_id = ?, assigned_to = ?, title = ?, description = ?, track = ?, priority = ?,
            status = ?, start_date = ?, due_date = ?, updated_at = datetime('now')
      WHERE id = ?`,
    [chapter_id, section_id, assigned_to, title, description, track, priority, status, start_date, due_date, task.id]
  );
  logActivity(req.user.id, 'task_updated', 'task', task.id, { status, assigned_to });
  if (reassigned) {
    notify(assigned_to, { title: 'New task assigned', message: title, type: 'task', link: `/tasks/${task.id}` });
    if (task.assigned_to) {
      notify(task.assigned_to, { title: 'Task reassigned', message: `${title} is no longer assigned to you.`, type: 'info', link: '/tasks' });
    }
  } else if (status !== task.status) {
    notify(assigned_to, { title: `Task status updated: ${status.replace(/_/g, ' ')}`, message: title, type: 'task', link: `/tasks/${task.id}` });
  }
  res.json({ task: taskOr404(task.id) });
});

router.delete('/:id', auth.requireManager, (req, res) => {
  const task = taskOr404(int(req.params.id, 'Task id'));
  const submissions = db.get('SELECT COUNT(*) AS c FROM submissions WHERE task_id = ?', [task.id]);
  if (submissions.c > 0) {
    bad('This task has submissions and cannot be deleted. Its history is preserved; set the status instead.', 409);
  }
  db.run('DELETE FROM tasks WHERE id = ?', [task.id]);
  logActivity(req.user.id, 'task_deleted', 'task', task.id, { title: task.title });
  if (task.assigned_to) {
    notify(task.assigned_to, { title: 'Task removed', message: task.title, type: 'info', link: '/tasks' });
  }
  res.json({ ok: true });
});

router.post('/:id/attachments', auth.requireManager, uploadAttachment.single('file'), (req, res) => {
  const task = taskOr404(int(req.params.id, 'Task id'));
  const stored = storage.persist(req.file, 'task-attachments');
  const result = db.run(
    'INSERT INTO task_attachments (task_id, file_name, storage_path, size_bytes, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)',
    [task.id, stored.file_name, stored.storage_path, stored.size_bytes, stored.mime_type, req.user.id]
  );
  logActivity(req.user.id, 'task_attachment_uploaded', 'task', task.id, { file_name: stored.file_name });
  if (task.assigned_to) {
    notify(task.assigned_to, { title: 'Reference document added', message: stored.file_name, type: 'task', link: `/tasks/${task.id}` });
  }
  res.status(201).json({
    attachment: db.get('SELECT id, file_name, size_bytes, mime_type, uploaded_at FROM task_attachments WHERE id = ?', [result.lastInsertRowid]),
  });
});

router.get('/attachments/:id/download', (req, res) => {
  const attachment = db.get('SELECT * FROM task_attachments WHERE id = ?', [int(req.params.id, 'Attachment id')]);
  if (!attachment) bad('Attachment not found.', 404);
  const task = db.get('SELECT id, assigned_to FROM tasks WHERE id = ?', [attachment.task_id]);
  if (req.user.role !== 'manager' && (!task || Number(task.assigned_to) !== Number(req.user.id))) {
    bad('You do not have access to this file.', 403);
  }
  storage.sendFile(res, attachment, { inline: req.query.inline === '1' });
});

module.exports = router;
