-- CAPSTONE HUB — relational schema (SQLite dialect, migration 001)
-- All private application data lives here. Access is always mediated by the server,
-- which enforces authentication, role checks and per-row ownership.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  auth_user_id      TEXT UNIQUE,
  full_name         TEXT NOT NULL,
  email             TEXT UNIQUE,
  department        TEXT,
  track             TEXT,
  role              TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('manager','member')),
  avatar_url        TEXT,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  password_hash     TEXT,
  invite_token      TEXT UNIQUE,
  invite_expires_at TEXT,
  reset_token       TEXT UNIQUE,
  reset_expires_at  TEXT,
  last_login_at     TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- There is exactly ONE manager in the platform.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_manager ON users(role) WHERE role = 'manager';
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_track ON users(track);

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_resets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  requested_via TEXT NOT NULL DEFAULT 'forgot',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at    TEXT NOT NULL,
  used_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS projects (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_name TEXT NOT NULL,
  description  TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planning','active','on_hold','completed','archived')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chapters (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_number INTEGER NOT NULL,
  chapter_title  TEXT NOT NULL,
  description    TEXT,
  status         TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning','in_progress','review','completed')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, chapter_number)
);
CREATE INDEX IF NOT EXISTS idx_chapters_project ON chapters(project_id);

CREATE TABLE IF NOT EXISTS chapter_sections (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id        INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  parent_section_id INTEGER REFERENCES chapter_sections(id) ON DELETE CASCADE,
  section_number    TEXT,
  title             TEXT NOT NULL,
  description       TEXT,
  page_reference    TEXT,
  content_notes     TEXT,
  source            TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','extracted')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sections_chapter ON chapter_sections(chapter_id);

CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id  INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
  section_id  INTEGER REFERENCES chapter_sections(id) ON DELETE SET NULL,
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT,
  track       TEXT,
  priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  status      TEXT NOT NULL DEFAULT 'not_started'
              CHECK (status IN ('not_started','in_progress','submitted','under_review','revision_required','approved','completed')),
  start_date  TEXT,
  due_date    TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_chapter ON tasks(chapter_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

CREATE TABLE IF NOT EXISTS task_attachments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id      INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  file_name    TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes   INTEGER,
  mime_type    TEXT,
  uploaded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON task_attachments(task_id);

CREATE TABLE IF NOT EXISTS submissions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id          INTEGER NOT NULL REFERENCES tasks(id) ON DELETE RESTRICT,
  submitted_by     INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  version_number   INTEGER NOT NULL DEFAULT 1,
  file_name        TEXT NOT NULL,
  storage_path     TEXT NOT NULL,
  submission_notes TEXT,
  status           TEXT NOT NULL DEFAULT 'submitted'
                   CHECK (status IN ('submitted','under_review','approved','rejected','revision_required')),
  size_bytes       INTEGER,
  mime_type        TEXT,
  submitted_at     TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at      TEXT,
  reviewed_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (task_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_submissions_task ON submissions(task_id);
CREATE INDEX IF NOT EXISTS idx_submissions_member ON submissions(submitted_by);

CREATE TABLE IF NOT EXISTS submission_feedback (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  manager_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  feedback      TEXT NOT NULL,
  decision      TEXT NOT NULL CHECK (decision IN ('approved','rejected','revision_required','comment')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_feedback_submission ON submission_feedback(submission_id);

CREATE TABLE IF NOT EXISTS chapter_files (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id   INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  file_name    TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_type    TEXT,
  size_bytes   INTEGER,
  mime_type    TEXT,
  uploaded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chapter_files_chapter ON chapter_files(chapter_id);

CREATE TABLE IF NOT EXISTS final_chapter_versions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id     INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  file_name      TEXT NOT NULL,
  storage_path   TEXT NOT NULL,
  version_notes  TEXT,
  size_bytes     INTEGER,
  mime_type      TEXT,
  is_current     INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0,1)),
  uploaded_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (chapter_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_final_versions_chapter ON final_chapter_versions(chapter_id);

CREATE TABLE IF NOT EXISTS notifications (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  message           TEXT,
  notification_type TEXT NOT NULL DEFAULT 'info',
  link              TEXT,
  is_read           INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS activity_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  details     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
