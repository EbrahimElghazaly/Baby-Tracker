'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const storage = require('../lib/storage');
const analyze = require('../lib/analyze');
const { str, optionalStr, oneOf, int, optionalInt, bool, bad } = require('../lib/validate');
const { logActivity, notifyMembers, notifyManager } = require('../lib/events');

const router = express.Router();
router.use(auth.requireAuth);

const uploadDoc = storage.makeUploader(storage.DOCUMENT_EXT);
const uploadSource = storage.makeUploader(['pdf', 'docx', 'txt']);

function project() {
  return db.get('SELECT * FROM projects ORDER BY id ASC LIMIT 1');
}

function chapterOr404(id) {
  const chapter = db.get('SELECT * FROM chapters WHERE id = ?', [id]);
  if (!chapter) bad('Chapter not found.', 404);
  return chapter;
}

function progressFor(chapterId) {
  const tasks = db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status IN ('approved','completed') THEN 1 ELSE 0 END) AS done,
            SUM(CASE WHEN status IN ('submitted','under_review') THEN 1 ELSE 0 END) AS in_review,
            SUM(CASE WHEN status = 'revision_required' THEN 1 ELSE 0 END) AS revisions,
            SUM(CASE WHEN due_date IS NOT NULL AND due_date < date('now') AND status NOT IN ('approved','completed') THEN 1 ELSE 0 END) AS overdue
       FROM tasks WHERE chapter_id = ?`,
    [chapterId]
  ) || { total: 0, done: 0 };
  const sections = db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN EXISTS (
              SELECT 1 FROM tasks t WHERE t.section_id = s.id AND t.status IN ('approved','completed')
            ) THEN 1 ELSE 0 END) AS completed
       FROM chapter_sections s WHERE s.chapter_id = ?`,
    [chapterId]
  ) || { total: 0, completed: 0 };
  const total = Number(tasks.total || 0);
  const done = Number(tasks.done || 0);
  return {
    tasks_total: total,
    tasks_done: done,
    tasks_in_review: Number(tasks.in_review || 0),
    tasks_revision: Number(tasks.revisions || 0),
    tasks_overdue: Number(tasks.overdue || 0),
    sections_total: Number(sections.total || 0),
    sections_completed: Number(sections.completed || 0),
    percent: total ? Math.round((done / total) * 100) : 0,
  };
}

router.get('/project', (req, res) => {
  const p = project();
  if (!p) return res.status(404).json({ error: 'No project configured yet.' });
  const chapters = db.all(
    `SELECT c.*,
       (SELECT COUNT(*) FROM chapter_sections s WHERE s.chapter_id = c.id) AS section_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.chapter_id = c.id) AS task_count,
       (SELECT COUNT(*) FROM chapter_files f WHERE f.chapter_id = c.id) AS file_count,
       (SELECT COUNT(*) FROM final_chapter_versions v WHERE v.chapter_id = c.id) AS version_count
     FROM chapters c WHERE c.project_id = ? ORDER BY c.chapter_number`,
    [p.id]
  );
  res.json({
    project: p,
    chapters: chapters.map((c) => ({ ...c, progress: progressFor(c.id) })),
  });
});

router.patch('/project', auth.requireManager, (req, res) => {
  const p = project();
  if (!p) return res.status(404).json({ error: 'No project configured yet.' });
  const project_name = req.body?.project_name === undefined ? p.project_name : str(req.body.project_name, { field: 'Project name', min: 3, max: 160 });
  const description = req.body?.description === undefined ? p.description : optionalStr(req.body.description, { field: 'Description', max: 4000 });
  const status = req.body?.status === undefined ? p.status : oneOf(req.body.status, ['planning', 'active', 'on_hold', 'completed', 'archived'], 'Status');
  db.run("UPDATE projects SET project_name = ?, description = ?, status = ?, updated_at = datetime('now') WHERE id = ?", [
    project_name,
    description,
    status,
    p.id,
  ]);
  logActivity(req.user.id, 'project_updated', 'project', p.id, { project_name, status });
  res.json({ project: db.get('SELECT * FROM projects WHERE id = ?', [p.id]) });
});

router.post('/chapters', auth.requireManager, (req, res) => {
  const p = project();
  if (!p) return res.status(404).json({ error: 'No project configured yet.' });
  const chapter_number = int(req.body?.chapter_number, 'Chapter number', { min: 1, max: 99 });
  const chapter_title = str(req.body?.chapter_title, { field: 'Chapter title', min: 2, max: 160 });
  const description = optionalStr(req.body?.description, { field: 'Description', max: 4000 });
  const exists = db.get('SELECT id FROM chapters WHERE project_id = ? AND chapter_number = ?', [p.id, chapter_number]);
  if (exists) bad('A chapter with that number already exists.');
  const result = db.run(
    "INSERT INTO chapters (project_id, chapter_number, chapter_title, description, status) VALUES (?, ?, ?, ?, 'planning')",
    [p.id, chapter_number, chapter_title, description]
  );
  logActivity(req.user.id, 'chapter_created', 'chapter', result.lastInsertRowid, { chapter_number });
  notifyMembers({ title: `Chapter ${chapter_number} added`, message: chapter_title, type: 'info', link: `/chapters/${result.lastInsertRowid}` });
  res.status(201).json({ chapter: db.get('SELECT * FROM chapters WHERE id = ?', [result.lastInsertRowid]) });
});

router.patch('/chapters/:id', auth.requireManager, (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const chapter_title = req.body?.chapter_title === undefined ? chapter.chapter_title : str(req.body.chapter_title, { field: 'Chapter title', min: 2, max: 160 });
  const description = req.body?.description === undefined ? chapter.description : optionalStr(req.body.description, { field: 'Description', max: 4000 });
  const status = req.body?.status === undefined ? chapter.status : oneOf(req.body.status, ['planning', 'in_progress', 'review', 'completed'], 'Status');
  db.run("UPDATE chapters SET chapter_title = ?, description = ?, status = ?, updated_at = datetime('now') WHERE id = ?", [
    chapter_title,
    description,
    status,
    chapter.id,
  ]);
  logActivity(req.user.id, 'chapter_updated', 'chapter', chapter.id, { status });
  res.json({ chapter: db.get('SELECT * FROM chapters WHERE id = ?', [chapter.id]) });
});

router.delete('/chapters/:id', auth.requireManager, (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const tasks = db.get('SELECT COUNT(*) AS c FROM tasks WHERE chapter_id = ?', [chapter.id]);
  if (tasks.c > 0) bad('This chapter still has tasks. Delete or move them before deleting the chapter.', 409);
  db.run('DELETE FROM chapters WHERE id = ?', [chapter.id]);
  logActivity(req.user.id, 'chapter_deleted', 'chapter', chapter.id);
  res.json({ ok: true });
});

router.get('/chapters/:id', (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const sections = db.all(
    `SELECT s.*,
       (SELECT COUNT(*) FROM tasks t WHERE t.section_id = s.id) AS task_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.section_id = s.id AND t.status IN ('approved','completed')) AS approved_tasks
     FROM chapter_sections s WHERE s.chapter_id = ? ORDER BY s.section_number, s.id`,
    [chapter.id]
  );
  const files = db.all('SELECT id, file_name, file_type, size_bytes, mime_type, created_at, uploaded_by FROM chapter_files WHERE chapter_id = ? ORDER BY created_at DESC', [chapter.id]);
  const versions = db.all(
    `SELECT v.id, v.version_number, v.file_name, v.version_notes, v.size_bytes, v.is_current, v.created_at, u.full_name AS uploaded_by_name
       FROM final_chapter_versions v LEFT JOIN users u ON u.id = v.uploaded_by
      WHERE v.chapter_id = ? ORDER BY v.version_number DESC`,
    [chapter.id]
  );
  const tasks = db.all(
    `SELECT t.*, u.full_name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assigned_to
      WHERE t.chapter_id = ? ORDER BY t.created_at DESC`,
    [chapter.id]
  );
  res.json({ chapter, sections, files, versions, tasks, progress: progressFor(chapter.id) });
});

router.post('/chapters/:id/sections', auth.requireManager, (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const title = str(req.body?.title, { field: 'Section title', min: 2, max: 200 });
  const section_number = optionalStr(req.body?.section_number, { field: 'Section number', max: 20 });
  const description = optionalStr(req.body?.description, { field: 'Description', max: 2000 });
  const page_reference = optionalStr(req.body?.page_reference, { field: 'Page reference', max: 40 });
  const content_notes = optionalStr(req.body?.content_notes, { field: 'Content notes', max: 4000 });
  const parent_section_id = optionalInt(req.body?.parent_section_id, { field: 'Parent section' });
  const result = db.run(
    `INSERT INTO chapter_sections (chapter_id, parent_section_id, section_number, title, description, page_reference, content_notes, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [chapter.id, parent_section_id, section_number, title, description, page_reference, content_notes, req.body?.source === 'extracted' ? 'extracted' : 'manual']
  );
  logActivity(req.user.id, 'section_created', 'chapter_section', result.lastInsertRowid, { title });
  res.status(201).json({ section: db.get('SELECT * FROM chapter_sections WHERE id = ?', [result.lastInsertRowid]) });
});

router.patch('/sections/:id', auth.requireManager, (req, res) => {
  const section = db.get('SELECT * FROM chapter_sections WHERE id = ?', [int(req.params.id, 'Section id')]);
  if (!section) bad('Section not found.', 404);
  const title = req.body?.title === undefined ? section.title : str(req.body.title, { field: 'Section title', min: 2, max: 200 });
  const section_number = req.body?.section_number === undefined ? section.section_number : optionalStr(req.body.section_number, { field: 'Section number', max: 20 });
  const description = req.body?.description === undefined ? section.description : optionalStr(req.body.description, { field: 'Description', max: 2000 });
  const page_reference = req.body?.page_reference === undefined ? section.page_reference : optionalStr(req.body.page_reference, { field: 'Page reference', max: 40 });
  const content_notes = req.body?.content_notes === undefined ? section.content_notes : optionalStr(req.body.content_notes, { field: 'Content notes', max: 4000 });
  db.run(
    'UPDATE chapter_sections SET title = ?, section_number = ?, description = ?, page_reference = ?, content_notes = ? WHERE id = ?',
    [title, section_number, description, page_reference, content_notes, section.id]
  );
  logActivity(req.user.id, 'section_updated', 'chapter_section', section.id, { title });
  res.json({ section: db.get('SELECT * FROM chapter_sections WHERE id = ?', [section.id]) });
});

router.delete('/sections/:id', auth.requireManager, (req, res) => {
  const section = db.get('SELECT * FROM chapter_sections WHERE id = ?', [int(req.params.id, 'Section id')]);
  if (!section) bad('Section not found.', 404);
  db.run('DELETE FROM chapter_sections WHERE id = ?', [section.id]);
  logActivity(req.user.id, 'section_deleted', 'chapter_section', section.id);
  res.json({ ok: true });
});

/** Bulk import of the manager-approved extracted structure. */
router.post('/chapters/:id/sections/import', auth.requireManager, (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const incoming = req.body?.sections;
  if (!Array.isArray(incoming) || !incoming.length) bad('Provide at least one section to import.');
  if (incoming.length > 200) bad('Too many sections in one import (max 200).');

  const created = db.tx(() =>
    incoming.map((row) => {
      const title = str(row?.title, { field: 'Section title', min: 2, max: 200 });
      const result = db.run(
        `INSERT INTO chapter_sections (chapter_id, section_number, title, description, page_reference, content_notes, source)
         VALUES (?, ?, ?, ?, ?, ?, 'extracted')`,
        [
          chapter.id,
          optionalStr(row?.section_number, { field: 'Section number', max: 20 }),
          title,
          optionalStr(row?.description, { field: 'Description', max: 2000 }),
          optionalStr(row?.page_reference, { field: 'Page reference', max: 40 }),
          optionalStr(row?.content_notes, { field: 'Content notes', max: 4000 }),
        ]
      );
      return db.get('SELECT * FROM chapter_sections WHERE id = ?', [result.lastInsertRowid]);
    })
  );
  logActivity(req.user.id, 'sections_imported', 'chapter', chapter.id, { count: created.length });
  res.status(201).json({ sections: created });
});

/** Analyze an uploaded chapter document. Nothing is persisted here. */
router.post('/chapters/:id/analyze', auth.requireManager, uploadSource.single('file'), async (req, res, next) => {
  try {
    const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
    if (!req.file) bad('Upload a PDF, DOCX or TXT chapter document.');
    let extraction;
    try {
      extraction = await analyze.extractText(req.file.buffer, req.file.originalname);
    } catch (readError) {
      return bad(
        'That document could not be read. Upload a valid PDF, DOCX or TXT file, or add the sections manually.'
      );
    }
    const sections = analyze.detectSections(extraction);
    const suggestions = analyze.suggestTasks(
      sections.map((s) => ({ ...s, id: null })),
      { chapterNumber: chapter.chapter_number }
    );
    logActivity(req.user.id, 'chapter_analyzed', 'chapter', chapter.id, {
      file_name: req.file.originalname,
      sections_found: sections.length,
    });
    res.json({
      file_name: req.file.originalname,
      source_kind: extraction.kind,
      page_count: (extraction.pages || []).length,
      sections,
      suggestions,
      text_excerpt: String(extraction.text || '').slice(0, 4000),
      note:
        sections.length === 0
          ? 'No numbered headings were detected in this document. Add sections manually or upload a document with numbered headings.'
          : 'Detected sections come from the uploaded document. Task suggestions are generated and require your approval before they are saved.',
    });
  } catch (err) {
    next(err);
  }
});

/** Task suggestions derived from sections already saved in the database. */
router.post('/chapters/:id/suggestions', auth.requireManager, (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const sections = db.all('SELECT * FROM chapter_sections WHERE chapter_id = ? ORDER BY section_number, id', [chapter.id]);
  res.json({
    suggestions: analyze.suggestTasks(sections, { chapterNumber: chapter.chapter_number }),
    sections_used: sections.length,
    note: 'Suggestions are generated from saved sections and are not tasks until you approve them.',
  });
});

router.post('/chapters/:id/files', auth.requireManager, uploadDoc.single('file'), (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const stored = storage.persist(req.file, 'chapter-files');
  const file_type = optionalStr(req.body?.file_type, { field: 'File type', max: 40 }) || stored.extension;
  const result = db.run(
    'INSERT INTO chapter_files (chapter_id, file_name, storage_path, file_type, size_bytes, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [chapter.id, stored.file_name, stored.storage_path, file_type, stored.size_bytes, stored.mime_type, req.user.id]
  );
  logActivity(req.user.id, 'chapter_file_uploaded', 'chapter', chapter.id, { file_name: stored.file_name });
  notifyMembers({ title: `Chapter ${chapter.chapter_number} document uploaded`, message: stored.file_name, type: 'info', link: `/chapters/${chapter.id}` });
  res.status(201).json({
    file: db.get('SELECT id, file_name, file_type, size_bytes, mime_type, created_at FROM chapter_files WHERE id = ?', [result.lastInsertRowid]),
  });
});

router.get('/chapter-files/:id/download', (req, res) => {
  const file = db.get('SELECT * FROM chapter_files WHERE id = ?', [int(req.params.id, 'File id')]);
  if (!file) bad('File not found.', 404);
  storage.sendFile(res, file, { inline: req.query.inline === '1' });
});

router.delete('/chapter-files/:id', auth.requireManager, (req, res) => {
  const file = db.get('SELECT * FROM chapter_files WHERE id = ?', [int(req.params.id, 'File id')]);
  if (!file) bad('File not found.', 404);
  db.run('DELETE FROM chapter_files WHERE id = ?', [file.id]);
  storage.remove(file.storage_path);
  logActivity(req.user.id, 'chapter_file_deleted', 'chapter', file.chapter_id, { file_name: file.file_name });
  res.json({ ok: true });
});

router.post('/chapters/:id/final-versions', auth.requireManager, uploadDoc.single('file'), (req, res) => {
  const chapter = chapterOr404(int(req.params.id, 'Chapter id'));
  const stored = storage.persist(req.file, 'final-chapters');
  const version_notes = optionalStr(req.body?.version_notes, { field: 'Version notes', max: 4000 });
  const makeCurrent = bool(req.body?.make_current === undefined ? true : req.body.make_current, 'make_current');

  const version = db.tx(() => {
    const last = db.get('SELECT MAX(version_number) AS v FROM final_chapter_versions WHERE chapter_id = ?', [chapter.id]);
    const versionNumber = Number(last?.v || 0) + 1;
    if (makeCurrent) db.run('UPDATE final_chapter_versions SET is_current = 0 WHERE chapter_id = ?', [chapter.id]);
    const result = db.run(
      `INSERT INTO final_chapter_versions (chapter_id, version_number, file_name, storage_path, version_notes, size_bytes, mime_type, is_current, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [chapter.id, versionNumber, stored.file_name, stored.storage_path, version_notes, stored.size_bytes, stored.mime_type, makeCurrent ? 1 : 0, req.user.id]
    );
    return db.get('SELECT * FROM final_chapter_versions WHERE id = ?', [result.lastInsertRowid]);
  });

  logActivity(req.user.id, 'final_version_uploaded', 'chapter', chapter.id, { version_number: version.version_number });
  notifyMembers({
    title: `Final Chapter ${chapter.chapter_number} version ${version.version_number} uploaded`,
    message: version.version_notes || version.file_name,
    type: 'chapter',
    link: `/chapters/${chapter.id}`,
  });
  res.status(201).json({ version });
});

router.post('/final-versions/:id/current', auth.requireManager, (req, res) => {
  const version = db.get('SELECT * FROM final_chapter_versions WHERE id = ?', [int(req.params.id, 'Version id')]);
  if (!version) bad('Version not found.', 404);
  db.tx(() => {
    db.run('UPDATE final_chapter_versions SET is_current = 0 WHERE chapter_id = ?', [version.chapter_id]);
    db.run('UPDATE final_chapter_versions SET is_current = 1 WHERE id = ?', [version.id]);
  });
  logActivity(req.user.id, 'final_version_marked_current', 'chapter', version.chapter_id, { version_number: version.version_number });
  res.json({ ok: true });
});

router.get('/final-versions/:id/download', (req, res) => {
  const version = db.get('SELECT * FROM final_chapter_versions WHERE id = ?', [int(req.params.id, 'Version id')]);
  if (!version) bad('Version not found.', 404);
  storage.sendFile(res, version, { inline: req.query.inline === '1' });
});

module.exports = router;
