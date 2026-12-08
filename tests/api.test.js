'use strict';
/**
 * CAPSTONE HUB — end-to-end API tests.
 * Runs the real Express app against a throw-away SQLite database and storage
 * directory, then exercises the actual acceptance workflows over HTTP.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'capstone-hub-test-'));
process.env.DATA_DIR = DATA_DIR;
process.env.NODE_ENV = 'test';

const app = require('../server/index.js');
const db = require('../server/db.js');

const MANAGER_EMAIL = 'ebraelghazaly@gmail.com';
const MANAGER_PASSWORD = 'ManagerPass!2026';
const MEMBER_PASSWORD = 'MemberPass!2026';

let server;
let base;

test.before(async () => {
  server = app.listen(0, '0.0.0.0');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server?.close();
});

/** Minimal cookie-aware HTTP client. */
function client() {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    async request(pathname, { method = 'GET', body, form } = {}) {
      const headers = {};
      if (cookie) headers.cookie = cookie;
      let payload;
      if (form) {
        payload = form;
      } else if (body !== undefined) {
        headers['content-type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const res = await fetch(`${base}${pathname}`, { method, headers, body: payload, redirect: 'manual' });
      const setCookie = res.headers.getSetCookie?.() || [];
      setCookie.forEach((raw) => {
        const pair = raw.split(';')[0];
        if (pair && pair.includes('=')) cookie = pair;
      });
      return res;
    },
    async json(pathname, options) {
      const res = await this.request(pathname, options);
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (_) {
        data = { raw: text };
      }
      return { res, data };
    },
  };
}

function fileForm(field, name, content, type = 'application/pdf') {
  const form = new FormData();
  form.append(field, new Blob([content], { type }), name);
  return form;
}

const manager = client();
const member = client();
const otherMember = client();

let memberId;
let otherMemberId;
let chapterId;
let sectionId;
let taskId;

test('unauthenticated requests are rejected and public sign-up does not exist', async () => {
  const anon = client();
  const dash = await anon.json('/api/dashboard');
  assert.equal(dash.res.status, 401, 'dashboard must require authentication');

  const tasks = await anon.json('/api/tasks');
  assert.equal(tasks.res.status, 401);

  const register = await anon.json('/api/auth/register', {
    method: 'POST',
    body: { email: 'intruder@example.com', password: 'IntruderPass!2026' },
  });
  assert.ok(register.res.status >= 400, 'there must be no public registration endpoint');
  assert.equal(
    db.get("SELECT id FROM users WHERE lower(email) = 'intruder@example.com'"),
    undefined,
    'a registration attempt must never create an account'
  );
  const intruderLogin = await anon.json('/api/auth/login', {
    method: 'POST',
    body: { email: 'intruder@example.com', password: 'IntruderPass!2026' },
  });
  assert.equal(intruderLogin.res.status, 401);
});

test('first-run bootstrap is available exactly once and matches the manager email', async () => {
  const session = await client().json('/api/auth/session');
  assert.equal(session.res.status, 200);
  assert.equal(session.data.needsManagerSetup, true);

  const wrongEmail = await manager.json('/api/auth/manager-setup', {
    method: 'POST',
    body: { email: 'someone-else@example.com', password: MANAGER_PASSWORD },
  });
  assert.equal(wrongEmail.res.status, 400, 'bootstrap must reject a different email');

  const weak = await manager.json('/api/auth/manager-setup', {
    method: 'POST',
    body: { email: MANAGER_EMAIL, password: 'short' },
  });
  assert.equal(weak.res.status, 400, 'weak passwords must be rejected');

  const ok = await manager.json('/api/auth/manager-setup', {
    method: 'POST',
    body: { email: MANAGER_EMAIL, password: MANAGER_PASSWORD },
  });
  assert.equal(ok.res.status, 200);
  assert.equal(ok.data.user.role, 'manager');
  assert.ok(!('password_hash' in ok.data.user), 'password hashes must never be returned');

  const again = await client().json('/api/auth/manager-setup', {
    method: 'POST',
    body: { email: MANAGER_EMAIL, password: MANAGER_PASSWORD },
  });
  assert.equal(again.res.status, 409, 'bootstrap must close after the first use');
});

test('seed data contains the nine real team members and exactly one manager', async () => {
  const { res, data } = await manager.json('/api/team');
  assert.equal(res.status, 200);
  assert.equal(data.members.length, 9);
  const managers = data.members.filter((row) => row.role === 'manager');
  assert.equal(managers.length, 1);
  assert.equal(managers[0].full_name, 'Ibrahim Mohamed Ibrahim El-Bayoumi El-Ghazaly');
  assert.equal(managers[0].email, MANAGER_EMAIL);
  assert.ok(data.members.every((row) => row.email === null || row.role === 'manager'), 'members start without invented emails');
});

test('manager assigns emails and issues invitations; members set their own password', async () => {
  const { data } = await manager.json('/api/team');
  const ahmed = data.members.find((row) => row.full_name === 'Ahmed Hussein Kamal Harbi');
  const salma = data.members.find((row) => row.full_name === 'Salma Ahmed Khidr Rashad Abdullah');
  memberId = ahmed.id;
  otherMemberId = salma.id;

  const invited = await manager.json(`/api/team/${memberId}/invite`, { method: 'POST', body: {} });
  assert.equal(invited.res.status, 400, 'an invitation requires an assigned email first');

  for (const [id, email] of [
    [memberId, 'ahmed.harbi@example.edu'],
    [otherMemberId, 'salma.abdullah@example.edu'],
  ]) {
    const patched = await manager.json(`/api/team/${id}`, { method: 'PATCH', body: { email } });
    assert.equal(patched.res.status, 200, `assigning ${email} must succeed`);
    assert.equal(patched.data.member.email, email);
  }

  for (const [id, c, expectedName] of [
    [memberId, member, 'Ahmed Hussein Kamal Harbi'],
    [otherMemberId, otherMember, 'Salma Ahmed Khidr Rashad Abdullah'],
  ]) {
    const invite = await manager.json(`/api/team/${id}/invite`, { method: 'POST', body: {} });
    assert.equal(invite.res.status, 200);
    assert.match(invite.data.link, /^\/accept-invite\?token=/);

    const token = new URL(invite.data.link, base).searchParams.get('token');
    const preview = await client().json(`/api/auth/invite/${token}`);
    assert.equal(preview.data.valid, true);
    assert.equal(preview.data.full_name, expectedName);
    assert.equal(preview.data.role, 'member', 'invitations can never grant the manager role');

    const accepted = await c.json('/api/auth/accept', {
      method: 'POST',
      body: { token, password: MEMBER_PASSWORD },
    });
    assert.equal(accepted.res.status, 200);
    assert.equal(accepted.data.user.role, 'member');
  }
});

test('email and password login works and rejects a wrong password', async () => {
  const fresh = client();
  const bad = await fresh.json('/api/auth/login', {
    method: 'POST',
    body: { email: 'ahmed.harbi@example.edu', password: 'WrongPass!2026' },
  });
  assert.equal(bad.res.status, 401);

  const ok = await fresh.json('/api/auth/login', {
    method: 'POST',
    body: { email: 'ahmed.harbi@example.edu', password: MEMBER_PASSWORD },
  });
  assert.equal(ok.res.status, 200);
  assert.equal(ok.data.user.role, 'member');

  const me = await fresh.json('/api/auth/me');
  assert.equal(me.res.status, 200);
  assert.equal(me.data.user.id, memberId);
});

test('manager creates chapter, section and task, and assigns it to the right member', async () => {
  const chapter = await manager.json('/api/chapters', {
    method: 'POST',
    body: { chapter_number: 3, chapter_title: 'Implementation', description: 'Build phase' },
  });
  assert.equal(chapter.res.status, 201);
  chapterId = chapter.data.chapter.id;

  const section = await manager.json(`/api/chapters/${chapterId}/sections`, {
    method: 'POST',
    body: { title: 'Authentication module', section_number: '3.1', page_reference: '12' },
  });
  assert.equal(section.res.status, 201);
  sectionId = section.data.section.id;

  const task = await manager.json('/api/tasks', {
    method: 'POST',
    body: {
      title: 'Implement authentication module',
      description: 'Hash passwords, session handling, rate limiting.',
      assigned_to: memberId,
      chapter_id: chapterId,
      section_id: sectionId,
      track: 'Backend Developer',
      priority: 'high',
      status: 'not_started',
      due_date: '2026-12-31',
    },
  });
  assert.equal(task.res.status, 201);
  taskId = task.data.task.id;
  assert.equal(task.data.task.assigned_to, memberId);
});

test('members see only their own tasks and cannot reach manager endpoints', async () => {
  const mine = await member.json('/api/tasks');
  assert.equal(mine.res.status, 200);
  assert.equal(mine.data.tasks.length, 1);
  assert.equal(mine.data.tasks[0].id, taskId);

  const others = await otherMember.json('/api/tasks');
  assert.equal(others.res.status, 200);
  assert.equal(others.data.tasks.length, 0, 'another member must not see this task');

  const teamWrite = await member.json(`/api/team/${memberId}`, { method: 'PATCH', body: { role: 'manager' } });
  assert.equal(teamWrite.res.status, 403, 'members cannot modify team records or roles');

  const teamRead = await member.json('/api/team');
  assert.equal(teamRead.res.status, 403);

  const createTask = await member.json('/api/tasks', { method: 'POST', body: { title: 'Self assigned task', assigned_to: memberId } });
  assert.equal(createTask.res.status, 403);

  const activity = await member.json('/api/activity');
  assert.equal(activity.res.status, 403);

  const ownProfile = await member.json('/api/auth/me');
  assert.equal(ownProfile.data.user.role, 'member', 'role cannot be escalated from the client');
});

test('submission, revision request and re-submission keep the full version history', async () => {
  const first = await member.request(`/api/tasks/${taskId}/submissions`, {
    method: 'POST',
    form: fileForm('file', 'v1.pdf', 'first version body'),
  });
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.submission.version_number, 1);

  const notMine = await otherMember.request(`/api/tasks/${taskId}/submissions`, {
    method: 'POST',
    form: fileForm('file', 'sneaky.pdf', 'not allowed'),
  });
  assert.equal(notMine.status, 403, 'members cannot submit work for another member task');

  const queue = await manager.json('/api/submissions?pending=1');
  assert.equal(queue.res.status, 200);
  assert.equal(queue.data.submissions.length, 1);

  const review = await manager.json(`/api/submissions/${firstBody.submission.id}/review`, {
    method: 'POST',
    body: { decision: 'revision_required', feedback: 'Add the session diagram, then resubmit.' },
  });
  assert.equal(review.res.status, 201);
  assert.equal(review.data.submission.status, 'revision_required');

  const memberTask = await member.json(`/api/tasks/${taskId}`);
  assert.equal(memberTask.data.task.status, 'revision_required');
  assert.equal(memberTask.data.feedback.length, 1, 'the member must receive the manager feedback');

  const second = await member.request(`/api/tasks/${taskId}/submissions`, {
    method: 'POST',
    form: fileForm('file', 'v2.pdf', 'second version body'),
  });
  assert.equal(second.status, 201);
  const secondBody = await second.json();
  assert.equal(secondBody.submission.version_number, 2);

  const approve = await manager.json(`/api/submissions/${secondBody.submission.id}/review`, {
    method: 'POST',
    body: { decision: 'approved', feedback: 'Approved for the final chapter.' },
  });
  assert.equal(approve.res.status, 201);

  const history = await member.json(`/api/tasks/${taskId}`);
  assert.equal(history.data.task.status, 'approved');
  assert.equal(history.data.submissions.length, 2, 'both versions stay available');

  const memberCannotApprove = await member.json(`/api/submissions/${firstBody.submission.id}/review`, {
    method: 'POST',
    body: { decision: 'approved', feedback: 'self approval attempt' },
  });
  assert.equal(memberCannotApprove.res.status, 403);
});

test('private files are downloadable by their owner and manager only, and persist on disk', async () => {
  const list = await member.json('/api/submissions');
  assert.equal(list.res.status, 200);
  assert.equal(list.data.submissions.length, 2);

  const submissionId = list.data.submissions[0].id;

  const ownerDownload = await member.request(`/api/submissions/${submissionId}/download`);
  assert.equal(ownerDownload.status, 200);
  const ownerBody = await ownerDownload.text();
  assert.match(ownerBody, /second version body/);

  const managerDownload = await manager.request(`/api/submissions/${submissionId}/download`);
  assert.equal(managerDownload.status, 200);

  const intruder = await otherMember.request(`/api/submissions/${submissionId}/download`);
  assert.equal(intruder.status, 403, 'another member must not download a private submission');

  const otherList = await otherMember.json('/api/submissions');
  assert.equal(otherList.data.submissions.length, 0, 'members cannot list other members submissions');

  const storedFiles = fs.readdirSync(path.join(DATA_DIR, 'storage', 'submissions'), { recursive: true });
  assert.ok(storedFiles.length >= 2, 'uploaded files are stored on disk');
});

test('PDF reports are generated for the manager and blocked for members', async () => {
  const team = await manager.request('/api/reports/team.pdf');
  assert.equal(team.status, 200);
  assert.match(team.headers.get('content-type') || '', /application\/pdf/);
  const pdf = Buffer.from(await team.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1000, 'report must contain real content');

  const memberReport = await manager.request(`/api/reports/member/${memberId}.pdf`);
  assert.equal(memberReport.status, 200);
  assert.equal(Buffer.from(await memberReport.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');

  const ownReport = await member.request('/api/reports/member/me.pdf');
  assert.equal(ownReport.status, 200, 'a member may download their own report');

  const forbidden = await member.request('/api/reports/team.pdf');
  assert.equal(forbidden.status, 403, 'team reports are manager only');
});

test('Arabic report text is shaped and the PDF embeds the Amiri font', async () => {
  const { shapeRtl, hasArabic } = require('../server/lib/pdf.js');

  assert.equal(hasArabic('الفصل الثاني'), true);
  assert.equal(hasArabic('Chapter 2'), false);
  const shaped = shapeRtl('الفصل الثاني');
  assert.match(
    shaped,
    /[\uFB50-\uFDFF\uFE70-\uFEFF]/,
    'Arabic text must be converted to presentation forms so letters join'
  );
  const mixed = shapeRtl('تقرير team');
  assert.ok(mixed.includes('team'), 'Latin tokens inside Arabic text are not reversed character by character');
  assert.match(mixed, /[\uFB50-\uFDFF\uFE70-\uFEFF]/, 'the Arabic part of a mixed line is still shaped');
  assert.ok(
    mixed.indexOf('team') < mixed.search(/[\uFB50-\uFDFF\uFE70-\uFEFF]/),
    'in visual RTL order the Latin run is drawn before the Arabic run'
  );

  const arabicName = 'مشروع التخرج — إدارة الفريق';
  const patched = await manager.request('/api/project', { method: 'PATCH', body: { project_name: arabicName } });
  assert.equal(patched.status, 200);

  const res = await manager.request('/api/reports/team.pdf');
  assert.equal(res.status, 200);
  const pdf = Buffer.from(await res.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(
    pdf.includes(Buffer.from('Amiri')),
    'an Arabic report must embed the Amiri font instead of falling back to a Latin font'
  );

  const restored = await manager.request('/api/project', { method: 'PATCH', body: { project_name: 'Capstone Hub Project' } });
  assert.equal(restored.status, 200);
});

test('chapter analysis extracts only real headings and never auto-creates tasks', async () => {
  const corrupt = await manager.request(`/api/chapters/${chapterId}/analyze`, {
    method: 'POST',
    form: fileForm('file', 'broken.docx', Buffer.from('PK\u0003\u0004 not a real docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  });
  assert.equal(corrupt.status, 400, 'an unreadable document must produce a clear validation error');

  const document = [
    'Chapter 2: Literature Review',
    '',
    '2.1 Existing Project Management Systems',
    'This section reviews current academic project platforms.',
    '',
    '2.2 Authentication and Access Control',
    'Role based access control is described here.',
  ].join('\n');

  const res = await manager.request(`/api/chapters/${chapterId}/analyze`, {
    method: 'POST',
    form: fileForm('file', 'chapter2.txt', document, 'text/plain'),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.sections));
  assert.ok(body.sections.length >= 2, 'numbered headings must be extracted from the real document');
  assert.ok(
    body.sections.some((section) => /Authentication/i.test(section.title)),
    'extracted sections must come from the uploaded text'
  );
  assert.ok(body.suggestions.length > 0, 'task suggestions are offered for manager approval');
  assert.ok(
    body.suggestions.every((suggestion) => suggestion.generated === true),
    'generated suggestions are labelled as generated, never as extracted fact'
  );

  const taskCount = db.get('SELECT COUNT(*) AS c FROM tasks').c;
  assert.equal(taskCount, 1, 'analysis never creates tasks without manager approval');
  assert.ok(typeof body.note === 'string' && body.note.length > 0);
});

test('final chapter versions are additive and only one can be current', async () => {
  const v1 = await manager.request(`/api/chapters/${chapterId}/final-versions`, {
    method: 'POST',
    form: (() => {
      const form = fileForm('file', 'final-v1.pdf', 'final chapter v1');
      form.append('version_notes', 'First assembled draft');
      return form;
    })(),
  });
  assert.equal(v1.status, 201);
  const v1Body = await v1.json();
  assert.equal(v1Body.version.version_number, 1);
  assert.equal(v1Body.version.is_current, 1);

  const v2 = await manager.request(`/api/chapters/${chapterId}/final-versions`, {
    method: 'POST',
    form: (() => {
      const form = fileForm('file', 'final-v2.pdf', 'final chapter v2');
      form.append('version_notes', 'Adds reviewer comments');
      return form;
    })(),
  });
  assert.equal(v2.status, 201);
  const v2Body = await v2.json();
  assert.equal(v2Body.version.version_number, 2);

  const detail = await manager.json(`/api/chapters/${chapterId}`);
  assert.equal(detail.data.versions.length, 2, 'old versions are never overwritten');
  assert.equal(detail.data.versions.filter((row) => row.is_current).length, 1);

  const memberUpload = await member.request(`/api/chapters/${chapterId}/final-versions`, {
    method: 'POST',
    form: fileForm('file', 'fake.pdf', 'nope'),
  });
  assert.equal(memberUpload.status, 403, 'only the manager assembles the final chapter');
});

test('dashboard statistics come from the database for each role', async () => {
  const managerDash = await manager.json('/api/dashboard');
  assert.equal(managerDash.res.status, 200);
  assert.equal(managerDash.data.stats.members, 8);
  assert.equal(managerDash.data.stats.completedTasks, 1);
  assert.equal(managerDash.data.stats.pendingSubmissions, 0);
  assert.ok(Array.isArray(managerDash.data.recent_activity) || Array.isArray(managerDash.data.activity));
  assert.ok((managerDash.data.activity || []).length > 0, 'recent activity is read from the audit log');

  const memberDash = await member.json('/api/dashboard');
  assert.equal(memberDash.res.status, 200);
  assert.equal(memberDash.data.myTasks.length, 1);
  assert.equal(memberDash.data.myTasks[0].assigned_to, memberId);
});

test('notifications are delivered to the affected user only', async () => {
  const mine = await member.json('/api/notifications');
  assert.equal(mine.res.status, 200);
  assert.ok(mine.data.notifications.length >= 2, 'the member received review and approval notifications');

  const unread = mine.data.notifications.filter((row) => !row.is_read);
  assert.ok(unread.length >= 1);

  const read = await member.json(`/api/notifications/${unread[0].id}/read`, { method: 'POST', body: {} });
  assert.equal(read.res.status, 200);

  const others = await otherMember.json('/api/notifications');
  assert.equal(others.res.status, 200);
  assert.equal(
    others.data.notifications.filter((row) => String(row.link || '').includes(`/tasks/${taskId}`)).length,
    0,
    'notifications about another member task never leak across accounts'
  );
  assert.equal(
    others.data.notifications.filter((row) => /approved|Revision requested/i.test(row.title)).length,
    0,
    'review decisions are delivered only to the submitter'
  );
});

test('audit log records the important manager actions', async () => {
  const { res, data } = await manager.json('/api/activity?limit=200');
  assert.equal(res.status, 200);
  const actions = new Set(data.activity.map((row) => row.action));
  for (const expected of ['manager_account_setup', 'invitation_created', 'task_created', 'submission_approved', 'final_version_uploaded']) {
    assert.ok(actions.has(expected), `activity log should contain ${expected}`);
  }
});

test('sessions are revoked on logout', async () => {
  const temp = client();
  const login = await temp.json('/api/auth/login', {
    method: 'POST',
    body: { email: 'salma.abdullah@example.edu', password: MEMBER_PASSWORD },
  });
  assert.equal(login.res.status, 200);
  assert.equal((await temp.json('/api/auth/me')).res.status, 200);

  await temp.json('/api/auth/logout', { method: 'POST', body: {} });
  const afterLogout = await temp.json('/api/auth/me');
  assert.equal(afterLogout.res.status, 401, 'the session must be destroyed server-side');
});

test('database keeps relational integrity for submissions', () => {
  const rows = db.all('SELECT task_id, version_number FROM submissions ORDER BY version_number');
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.version_number),
    [1, 2]
  );
  const task = db.get('SELECT status FROM tasks WHERE id = ?', [taskId]);
  assert.equal(task.status, 'approved');
});
