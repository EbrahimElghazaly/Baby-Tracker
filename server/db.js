'use strict';
/**
 * Database layer. Uses the Node built-in SQLite driver when available (Node >= 22)
 * and falls back to better-sqlite3 (optional dependency) on older runtimes.
 * All access goes through this module so the storage engine stays swappable.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = process.env.DATABASE_FILE || path.join(DATA_DIR, 'capstone-hub.db');
const STORAGE_DIR = process.env.STORAGE_DIR || path.join(DATA_DIR, 'storage');
const SCHEMA_FILE = path.join(ROOT, 'db', 'schema.sql');

const SEED_MEMBERS = [
  { full_name: 'Ahmed Hussein Kamal Harbi', department: 'IT', track: 'Backend Developer', role: 'member' },
  { full_name: 'Omar El-Sayed Mohamed Abdel-Wahab Shalaby', department: 'IS', track: 'UI/UX Designer', role: 'member' },
  { full_name: 'Salma Ahmed Khidr Rashad Abdullah', department: 'IT', track: 'Frontend Developer', role: 'member' },
  {
    full_name: 'Ibrahim Mohamed Ibrahim El-Bayoumi El-Ghazaly',
    department: 'IT',
    track: 'Manager / Team Leader',
    role: 'manager',
    email: 'ebraelghazaly@gmail.com',
  },
  { full_name: 'Abdelmoneim Abdelkader Abdullah Youssef', department: 'IS', track: 'UI/UX Designer', role: 'member' },
  { full_name: 'El-Sayed Ahmed El-Sayed Rizk', department: 'IS', track: 'Cyber Security', role: 'member' },
  { full_name: 'Youssef Abd El-Sattar Abd ElGhany Radwan', department: 'IS', track: 'Backend Developer', role: 'member' },
  { full_name: 'Mohamed Ibrahim Ahmed Mousa', department: 'IS', track: 'Flutter Developer', role: 'member' },
  { full_name: 'Mohammed Wael Ahmed Abdel-Latif El-Sharkawy', department: 'IT', track: 'Pentester / Academic', role: 'member' },
];

let raw = null;
let driver = null;

function wrap(handle) {
  const num = (v) => (typeof v === 'bigint' ? Number(v) : v);
  return {
    exec(sql) {
      handle.exec(sql);
    },
    run(sql, params = []) {
      const stmt = handle.prepare(sql);
      const result = stmt.run(...params);
      return { changes: num(result.changes), lastInsertRowid: num(result.lastInsertRowid) };
    },
    get(sql, params = []) {
      return handle.prepare(sql).get(...params);
    },
    all(sql, params = []) {
      return handle.prepare(sql).all(...params);
    },
  };
}

function openHandle(file) {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const handle = new DatabaseSync(file);
    driver = 'node:sqlite';
    return wrap(handle);
  } catch (err) {
    try {
      const Database = require('better-sqlite3');
      const handle = new Database(file);
      driver = 'better-sqlite3';
      return wrap(handle);
    } catch (fallbackErr) {
      throw new Error(
        `No SQLite driver available (${err.message} / ${fallbackErr.message}). Node 22+ provides node:sqlite.`
      );
    }
  }
}

function init() {
  if (raw) return raw;
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  raw = openHandle(DB_FILE);
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  seed();
  return raw;
}

function tx(fn) {
  raw.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    raw.exec('COMMIT');
    return out;
  } catch (err) {
    try {
      raw.exec('ROLLBACK');
    } catch (_) {
      /* ignore */
    }
    throw err;
  }
}

function seed() {
  const existing = raw.get('SELECT COUNT(*) AS c FROM users');
  if (existing && existing.c > 0) return;

  tx(() => {
    SEED_MEMBERS.forEach((member) => {
      raw.run(
        `INSERT INTO users (full_name, email, department, track, role, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [member.full_name, member.email || null, member.department, member.track, member.role]
      );
    });
    const project = raw.run(
      `INSERT INTO projects (project_name, description, status) VALUES (?, ?, 'active')`,
      ['Graduation Project — CAPSTONE HUB', 'Final-year graduation project managed through CAPSTONE HUB.']
    );
    raw.run(
      `INSERT INTO chapters (project_id, chapter_number, chapter_title, description, status)
       VALUES (?, 2, ?, ?, 'planning')`,
      [
        project.lastInsertRowid,
        'Chapter 2',
        'Chapter 2 workspace. Upload the original chapter document to extract its real structure.',
      ]
    );
  });
}

module.exports = {
  init,
  tx,
  exec: (sql) => init().exec(sql),
  run: (sql, params) => init().run(sql, params),
  get: (sql, params) => init().get(sql, params),
  all: (sql, params) => init().all(sql, params),
  get driver() {
    init();
    return driver;
  },
  DATA_DIR,
  DB_FILE,
  STORAGE_DIR,
  ROOT,
  SEED_MEMBERS,
};
