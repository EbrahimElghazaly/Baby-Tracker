'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const storage = require('../lib/storage');
const { str, optionalStr, oneOf, int, bad } = require('../lib/validate');
const { logActivity, notify, notifyManager } = require('../lib/events');

const router = express.Router();
router.use(auth.requireAuth);

const uploadSubmission = storage.makeUploader(storage.ANY_EXT);
const DECISIONS = ['approved', 'rejected', 'revision_required', 'comment'];

const SUBMISSION_SELECT = `
  SELECT sub.*, t.title AS task_title, t.status AS task_status, t.due_date, t.assigned_to,
         u.full_name AS submitter_name, u.track AS submitter_track,
         r.full_name AS reviewer_name, c.chapter_number, s.title AS section_title
    FROM submissions sub
    JOIN tasks t ON t.id = sub.task_id
    LEFT JOIN users u ON u.id = sub.submitted_by
    LEFT JOIN users r ON r.id = sub.reviewed_by
    LEFT JOIN chapters c ON c.id = t.chapter_id
    LEFT JOIN chapter_sections s ON s.id = t.section_id`;

function submissionOr404(id) {
  const row = db.get(`${SUBMISSION_SELECT} WHERE sub.id = ?`, [id]);
  if (!row) bad('Submission not found.', 404);
  return row;
}

function assertSubmissionAccess(user, submission) {
  if (user.role === 'manager') return;
  if (Number(submission.submitted_by) !== Number(user.id)) bad('You do not have access to this submission.', 403);
}

router.post('/tasks/:id/submissions', uploadSubmission.single('file'), (req, res) => {
  const task = db.get('SELECT * FROM tasks WHERE id = ?', [int(req.params.id, 'Task id')]);
  if (!task) bad('Task not found.', 404);
  if (Number(task.assigned_to) !== Number(req.user.id)) {
    bad('You can only submit work for tasks assigned to you.', 403);
  }
  if (['approved', 'completed'].includes(task.status)) bad('This task is already approved and cannot accept new versions.', 409);
  if (!req.file) bad('Attach the deliverable file you want to submit.');

  const stored = storage.persist(req.file, 'submissions');
  const notes = optionalStr(req.body?.submission_notes, { field: 'Submission notes', max: 4000 });

  const submission = db.tx(() => {
    const last = db.get('SELECT MAX(version_number) AS v FROM submissions WHERE task_id = ?', [task.id]);
    const versionNumber = Number(last?.v || 0) + 1;
    const result = db.run(
      `INSERT INTO submissions (task_id, submitted_by, version_number, file_name, storage_path, submission_notes, status, size_bytes, mime_type)
       VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?, ?)`,
      [task.id, req.user.id, versionNumber, stored.file_name, stored.storage_path, notes, stored.size_bytes, stored.mime_type]
    );
    db.run("UPDATE tasks SET status = 'submitted', updated_at = datetime('now') WHERE id = ?", [task.id]);
    return db.get('SELECT * FROM submissions WHERE id = ?', [result.lastInsertRowid]);
  });

  logActivity(req.user.id, 'submission_created', 'submission', submission.id, {
    task_id: task.id,
    version_number: submission.version_number,
  });
  notifyManager({
    title: 'New submission received',
    message: `${req.user.full_name} submitted v${submission.version_number} for "${task.title}".`,
    type: 'submission',
    link: `/submissions`,
  });

  res.status(201).json({ submission });
});

router.get('/submissions', (req, res) => {
  const where = [];
  const params = [];

  if (req.user.role === 'member') {
    where.push('sub.submitted_by = ?');
    params.push(req.user.id);
  } else if (req.query.member_id) {
    where.push('sub.submitted_by = ?');
    params.push(int(req.query.member_id, 'Member id'));
  }
  if (req.query.status) {
    where.push('sub.status = ?');
    params.push(oneOf(req.query.status, ['submitted', 'under_review', 'approved', 'rejected', 'revision_required'], 'Status'));
  }
  if (req.query.task_id) {
    where.push('sub.task_id = ?');
    params.push(int(req.query.task_id, 'Task id'));
  }
  if (req.query.pending === '1') {
    where.push("sub.status IN ('submitted','under_review')");
  }
  if (req.query.search) {
    const like = `%${String(req.query.search).toLowerCase()}%`;
    where.push("(lower(t.title) LIKE ? OR lower(COALESCE(u.full_name,'')) LIKE ? OR lower(sub.file_name) LIKE ?)");
    params.push(like, like, like);
  }

  const rows = db.all(
    `${SUBMISSION_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY sub.submitted_at DESC, sub.id DESC`,
    params
  );
  res.json({ submissions: rows, total: rows.length });
});

router.get('/submissions/:id', (req, res) => {
  const submission = submissionOr404(int(req.params.id, 'Submission id'));
  assertSubmissionAccess(req.user, submission);

  const feedback = db.all(
    `SELECT f.*, u.full_name AS manager_name FROM submission_feedback f
       LEFT JOIN users u ON u.id = f.manager_id
      WHERE f.submission_id = ? ORDER BY f.created_at DESC`,
    [submission.id]
  );
  const history = db.all(
    `SELECT id, version_number, file_name, status, submitted_at, submission_notes, reviewed_at
       FROM submissions WHERE task_id = ? ORDER BY version_number DESC`,
    [submission.task_id]
  );
  res.json({ submission, feedback, history });
});

router.get('/submissions/:id/download', (req, res) => {
  const submission = submissionOr404(int(req.params.id, 'Submission id'));
  assertSubmissionAccess(req.user, submission);
  storage.sendFile(res, submission, { inline: false });
});

router.get('/submissions/:id/preview', (req, res) => {
  const submission = submissionOr404(int(req.params.id, 'Submission id'));
  assertSubmissionAccess(req.user, submission);
  const mime = String(submission.mime_type || '');
  const previewable = mime === 'application/pdf' || mime.startsWith('image/') || mime === 'text/plain';
  if (!previewable) {
    return res.status(415).json({ error: 'This file type cannot be previewed in the browser. Download it instead.' });
  }
  storage.sendFile(res, submission, { inline: true });
});

router.post('/submissions/:id/start-review', auth.requireManager, (req, res) => {
  const submission = submissionOr404(int(req.params.id, 'Submission id'));
  if (submission.status !== 'submitted') return res.json({ submission });
  db.tx(() => {
    db.run("UPDATE submissions SET status = 'under_review' WHERE id = ?", [submission.id]);
    db.run("UPDATE tasks SET status = 'under_review', updated_at = datetime('now') WHERE id = ? AND status = 'submitted'", [submission.task_id]);
  });
  logActivity(req.user.id, 'submission_review_started', 'submission', submission.id);
  res.json({ submission: submissionOr404(submission.id) });
});

router.post('/submissions/:id/review', auth.requireManager, (req, res) => {
  const submission = submissionOr404(int(req.params.id, 'Submission id'));
  const decision = oneOf(req.body?.decision, DECISIONS, 'Decision');
  const feedbackText = decision === 'comment'
    ? str(req.body?.feedback, { field: 'Feedback', min: 3, max: 4000 })
    : str(req.body?.feedback, { field: 'Feedback', min: 3, max: 4000 });

  if (decision === 'approved' && submission.status === 'approved') {
    return res.json({ submission, feedback: [] });
  }

  const result = db.tx(() => {
    const feedbackResult = db.run(
      'INSERT INTO submission_feedback (submission_id, manager_id, feedback, decision) VALUES (?, ?, ?, ?)',
      [submission.id, req.user.id, feedbackText, decision]
    );

    if (decision === 'approved') {
      db.run("UPDATE submissions SET status = 'approved', reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?", [
        req.user.id,
        submission.id,
      ]);
      db.run("UPDATE tasks SET status = 'approved', updated_at = datetime('now') WHERE id = ?", [submission.task_id]);
    } else if (decision === 'rejected') {
      db.run("UPDATE submissions SET status = 'rejected', reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?", [
        req.user.id,
        submission.id,
      ]);
      db.run("UPDATE tasks SET status = 'revision_required', updated_at = datetime('now') WHERE id = ?", [submission.task_id]);
    } else if (decision === 'revision_required') {
      db.run("UPDATE submissions SET status = 'revision_required', reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?", [
        req.user.id,
        submission.id,
      ]);
      db.run("UPDATE tasks SET status = 'revision_required', updated_at = datetime('now') WHERE id = ?", [submission.task_id]);
    }

    return db.get('SELECT * FROM submission_feedback WHERE id = ?', [feedbackResult.lastInsertRowid]);
  });

  logActivity(req.user.id, `submission_${decision}`, 'submission', submission.id, { task_id: submission.task_id });

  if (decision !== 'comment') {
    const titles = {
      approved: 'Submission approved',
      rejected: 'Submission rejected',
      revision_required: 'Revision requested',
    };
    notify(submission.submitted_by, {
      title: titles[decision],
      message: `${submission.task_title} — v${submission.version_number}: ${feedbackText.slice(0, 180)}`,
      type: decision === 'approved' ? 'success' : 'revision',
      link: `/tasks/${submission.task_id}`,
    });
  } else {
    notify(submission.submitted_by, {
      title: 'Manager feedback',
      message: `${submission.task_title}: ${feedbackText.slice(0, 180)}`,
      type: 'feedback',
      link: `/tasks/${submission.task_id}`,
    });
  }

  res.status(201).json({ submission: submissionOr404(submission.id), feedback: result });
});

module.exports = router;
