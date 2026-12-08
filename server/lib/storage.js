'use strict';
/**
 * Persistent file storage. Uploads are written outside the web root and are only
 * reachable through authorized API endpoints (never static file serving).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');
const db = require('../db');
const { bad } = require('./validate');

const MAX_FILE_BYTES = 25 * 1024 * 1024;

const EXT_MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  txt: 'text/plain',
};

const DOCUMENT_EXT = ['pdf', 'docx', 'doc', 'pptx', 'xlsx', 'zip', 'txt'];
const ANY_EXT = [...DOCUMENT_EXT, 'png', 'jpg', 'jpeg', 'gif', 'webp'];

function extensionOf(name) {
  const ext = path.extname(String(name || '')).replace('.', '').toLowerCase();
  return ext;
}

function makeUploader(allowed = ANY_EXT) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    fileFilter(req, file, cb) {
      const ext = extensionOf(file.originalname);
      if (!allowed.includes(ext)) {
        return cb(new Error(`File type ".${ext || 'unknown'}" is not allowed. Allowed: ${allowed.join(', ')}.`));
      }
      cb(null, true);
    },
  });
}

function safeOriginalName(name) {
  const base = path.basename(String(name || 'file')).replace(/[^\w.\-() \u0600-\u06FF]/g, '_');
  return base.slice(0, 180) || 'file';
}

function persist(file, category) {
  if (!file || !file.buffer || !file.buffer.length) bad('A file is required.');
  const ext = extensionOf(file.originalname);
  if (!EXT_MIME[ext]) bad(`File type ".${ext}" is not allowed.`);
  if (file.size > MAX_FILE_BYTES) bad('File exceeds the 25 MB limit.', 413);
  const dir = path.join(db.STORAGE_DIR, category);
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const absolute = path.join(dir, storedName);
  fs.writeFileSync(absolute, file.buffer);
  return {
    storage_path: `${category}/${storedName}`,
    file_name: safeOriginalName(file.originalname),
    size_bytes: file.size,
    mime_type: file.mimetype && file.mimetype !== 'application/octet-stream' ? file.mimetype : EXT_MIME[ext],
    extension: ext,
  };
}

function resolvePath(storagePath) {
  const absolute = path.resolve(db.STORAGE_DIR, String(storagePath || ''));
  const root = path.resolve(db.STORAGE_DIR) + path.sep;
  if (!absolute.startsWith(root)) throw new Error('Invalid storage path.');
  return absolute;
}

function exists(storagePath) {
  try {
    return fs.existsSync(resolvePath(storagePath));
  } catch (_) {
    return false;
  }
}

function sendFile(res, record, { inline = false } = {}) {
  const absolute = resolvePath(record.storage_path);
  if (!fs.existsSync(absolute)) return res.status(410).json({ error: 'The stored file is no longer available.' });
  const type = record.mime_type || 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(record.file_name || 'file')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(absolute).pipe(res);
}

function remove(storagePath) {
  try {
    const absolute = resolvePath(storagePath);
    if (fs.existsSync(absolute)) fs.unlinkSync(absolute);
  } catch (_) {
    /* best effort */
  }
}

module.exports = {
  MAX_FILE_BYTES,
  DOCUMENT_EXT,
  ANY_EXT,
  EXT_MIME,
  makeUploader,
  persist,
  resolvePath,
  exists,
  sendFile,
  remove,
};
