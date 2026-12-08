import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import {
  Alert,
  Button,
  Card,
  Empty,
  Field,
  Loading,
  Modal,
  PriorityBadge,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['not_started', 'in_progress', 'submitted', 'under_review', 'revision_required', 'approved', 'completed'];
const emptyForm = {
  title: '',
  description: '',
  assigned_to: '',
  chapter_id: '',
  section_id: '',
  track: '',
  priority: 'medium',
  status: 'not_started',
  start_date: '',
  due_date: '',
};

export default function Tasks() {
  const { user, isManager } = useAuth();
  const { t, formatDate, statusLabel, priorityLabel } = useI18n();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', assigned_to: '' });
  const [members, setMembers] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [sections, setSections] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = useCallback(() => {
    const query = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && query.set(key, value));
    return api
      .get(`/tasks?${query.toString()}`)
      .then((payload) => {
        setData(payload);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(load, 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    api.get('/project').then((payload) => {
      setMembers(payload.members || []);
      setChapters(payload.chapters || []);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.chapter_id) {
      setSections([]);
      return;
    }
    api
      .get(`/chapters/${form.chapter_id}`)
      .then((payload) => setSections(payload.sections || []))
      .catch(() => setSections([]));
  }, [form.chapter_id]);

  const openCreate = () => {
    setForm({ ...emptyForm, chapter_id: chapters[0]?.id ? String(chapters[0].id) : '' });
    setEditing('new');
  };

  const openEdit = (task) => {
    setForm({
      title: task.title || '',
      description: task.description || '',
      assigned_to: task.assigned_to ? String(task.assigned_to) : '',
      chapter_id: task.chapter_id ? String(task.chapter_id) : '',
      section_id: task.section_id ? String(task.section_id) : '',
      track: task.track || '',
      priority: task.priority || 'medium',
      status: task.status || 'not_started',
      start_date: task.start_date || '',
      due_date: task.due_date || '',
    });
    setEditing(task);
  };

  const save = async (event) => {
    event?.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        description: form.description || null,
        assigned_to: Number(form.assigned_to),
        chapter_id: form.chapter_id ? Number(form.chapter_id) : null,
        section_id: form.section_id ? Number(form.section_id) : null,
        track: form.track || null,
        priority: form.priority,
        status: form.status,
        start_date: form.start_date || null,
        due_date: form.due_date || null,
      };
      if (editing === 'new') {
        await api.post('/tasks', payload);
        success(t('created'));
      } else {
        await api.patch(`/tasks/${editing.id}`, payload);
        success(t('saved'));
      }
      setEditing(null);
      load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/tasks/${confirmDelete.id}`);
      success(t('deleted'));
      setConfirmDelete(null);
      load();
    } catch (err) {
      toastError(err.message);
    }
  };

  const setStatus = async (task, status) => {
    try {
      await api.patch(`/tasks/${task.id}`, { status });
      success(t('saved'));
      load();
    } catch (err) {
      toastError(err.message);
    }
  };

  const memberOptions = members.filter((member) => member.role === 'member');

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const tasks = data.tasks || [];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{isManager ? t('tasks') : t('myTasks')}</h1>
          <p className="muted">
            {tasks.length} {t('tasks')} · {tasks.filter((task) => task.status === 'approved' || task.status === 'completed').length}{' '}
            {t('completedTasks')}
          </p>
        </div>
        {isManager ? (
          <Button variant="primary" icon="plus" onClick={openCreate}>
            {t('newTask')}
          </Button>
        ) : null}
      </header>

      <Card>
        <div className="filters">
          <input
            className="input"
            placeholder={`${t('search')}…`}
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            aria-label={t('search')}
          />
          <select
            className="input"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            aria-label={t('status')}
          >
            <option value="">{t('status')}: {t('all')}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={filters.priority}
            onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}
            aria-label={t('priority')}
          >
            <option value="">{t('priority')}: {t('all')}</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priorityLabel(priority)}
              </option>
            ))}
          </select>
          {isManager ? (
            <select
              className="input"
              value={filters.assigned_to}
              onChange={(e) => setFilters((f) => ({ ...f, assigned_to: e.target.value }))}
              aria-label={t('assignee')}
            >
              <option value="">{t('assignee')}: {t('all')}</option>
              {memberOptions.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.full_name}
                </option>
              ))}
            </select>
          ) : null}
          <Button variant="ghost" onClick={() => setFilters({ search: '', status: '', priority: '', assigned_to: '' })}>
            {t('clear')}
          </Button>
        </div>

        {tasks.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('title')}</th>
                  {isManager ? <th>{t('assignee')}</th> : null}
                  <th>{t('section')}</th>
                  <th>{t('priority')}</th>
                  <th>{t('status')}</th>
                  <th>{t('due')}</th>
                  <th className="right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const overdue = task.due_date && task.due_date < new Date().toISOString().slice(0, 10) && !['approved', 'completed'].includes(task.status);
                  return (
                    <tr key={task.id}>
                      <td>
                        <Link to={`/tasks/${task.id}`} className="link break" style={{ fontWeight: 600 }}>
                          {task.title}
                        </Link>
                        {task.chapter_number ? <div className="small muted">Ch. {task.chapter_number}</div> : null}
                      </td>
                      {isManager ? <td className="small">{task.assignee_name || '—'}</td> : null}
                      <td className="small">{task.section_title || '—'}</td>
                      <td>
                        <PriorityBadge priority={task.priority} />
                      </td>
                      <td>
                        <StatusBadge status={task.status} />
                      </td>
                      <td className="small" style={overdue ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>
                        {formatDate(task.due_date)}
                      </td>
                      <td className="right">
                        <div className="row-end">
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/tasks/${task.id}`)}>
                            {t('viewProfile')}
                          </Button>
                          {isManager ? (
                            <>
                              <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(task)} aria-label={t('edit')} />
                              <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirmDelete(task)} aria-label={t('delete')} />
                            </>
                          ) : ['not_started', 'in_progress'].includes(task.status) ? (
                            <Button size="sm" onClick={() => setStatus(task, task.status === 'not_started' ? 'in_progress' : 'not_started')}>
                              {task.status === 'not_started' ? t('inProgress') : t('notStarted')}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={t('noTasks')}>
            {isManager ? (
              <Button variant="primary" icon="plus" onClick={openCreate} style={{ marginTop: 12 }}>
                {t('newTask')}
              </Button>
            ) : null}
          </Empty>
        )}
      </Card>

      {editing ? (
        <Modal
          title={editing === 'new' ? t('newTask') : t('editTask')}
          onClose={() => setEditing(null)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" onClick={save} disabled={saving}>
                {saving ? t('saving') : t('save')}
              </Button>
            </>
          }
        >
          <form onSubmit={save}>
            <Field label={t('title')} htmlFor="task-title">
              <input
                id="task-title"
                className="input"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                required
                minLength={3}
              />
            </Field>
            <Field label={t('description')} htmlFor="task-description">
              <textarea
                id="task-description"
                className="input"
                rows={4}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </Field>
            <div className="grid two-col">
              <Field label={t('assignee')} htmlFor="task-assignee">
                <select
                  id="task-assignee"
                  className="input"
                  value={form.assigned_to}
                  onChange={(e) => setForm((f) => ({ ...f, assigned_to: e.target.value }))}
                  required
                >
                  <option value="">—</option>
                  {memberOptions.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.full_name} · {member.track || '—'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('track')} htmlFor="task-track">
                <input
                  id="task-track"
                  className="input"
                  value={form.track}
                  onChange={(e) => setForm((f) => ({ ...f, track: e.target.value }))}
                />
              </Field>
              <Field label={t('chapter')} htmlFor="task-chapter">
                <select
                  id="task-chapter"
                  className="input"
                  value={form.chapter_id}
                  onChange={(e) => setForm((f) => ({ ...f, chapter_id: e.target.value, section_id: '' }))}
                >
                  <option value="">—</option>
                  {chapters.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      Ch. {chapter.chapter_number} · {chapter.chapter_title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('section')} htmlFor="task-section">
                <select
                  id="task-section"
                  className="input"
                  value={form.section_id}
                  onChange={(e) => setForm((f) => ({ ...f, section_id: e.target.value }))}
                  disabled={!sections.length}
                >
                  <option value="">—</option>
                  {sections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.section_number ? `${section.section_number} ` : ''}
                      {section.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('priority')} htmlFor="task-priority">
                <select
                  id="task-priority"
                  className="input"
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {priorityLabel(priority)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('status')} htmlFor="task-status">
                <select
                  id="task-status"
                  className="input"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {statusLabel(status)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('startDate')} htmlFor="task-start">
                <input
                  id="task-start"
                  className="input"
                  type="date"
                  value={form.start_date || ''}
                  onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
                />
              </Field>
              <Field label={t('deadline')} htmlFor="task-due">
                <input
                  id="task-due"
                  className="input"
                  type="date"
                  value={form.due_date || ''}
                  onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                />
              </Field>
            </div>
            {editing !== 'new' && user?.id === editing.assigned_to ? (
              <Alert tone="info">{t('memberCannotEdit')}</Alert>
            ) : null}
          </form>
        </Modal>
      ) : null}

      {confirmDelete ? (
        <Modal
          title={t('confirmDeleteTask')}
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
                {t('cancel')}
              </Button>
              <Button variant="danger" onClick={remove}>
                {t('delete')}
              </Button>
            </>
          }
        >
          <p>{confirmDelete.title}</p>
          <Alert tone="danger">{t('confirmDeleteTask')}</Alert>
        </Modal>
      ) : null}
    </div>
  );
}
