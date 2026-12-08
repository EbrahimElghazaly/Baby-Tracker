import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Loading,
  Modal,
  ProgressRow,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

const emptyForm = { full_name: '', email: '', department: '', track: '', is_active: true };

export default function Team() {
  const { isManager } = useAuth();
  const { t, formatDateTime } = useI18n();
  const { success, error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ search: '', department: '', track: '' });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [invite, setInvite] = useState(null);
  const [detail, setDetail] = useState(null);
  const [requests, setRequests] = useState([]);

  const load = useCallback(() => {
    const query = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && query.set(key, value));
    return api
      .get(`/team?${query.toString()}`)
      .then((payload) => {
        setData(payload);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(load, 220);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!isManager) return;
    api.get('/team/reset-requests').then((payload) => setRequests(payload.requests || [])).catch(() => {});
  }, [isManager]);

  const openCreate = () => {
    setForm(emptyForm);
    setEditing('new');
  };

  const openEdit = (member) => {
    setForm({
      full_name: member.full_name || '',
      email: member.email || '',
      department: member.department || '',
      track: member.track || '',
      is_active: !!member.is_active,
    });
    setEditing(member);
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, email: form.email.trim() || null };
      if (editing === 'new') {
        await api.post('/team', payload);
        success(t('created'));
      } else {
        await api.patch(`/team/${editing.id}`, payload);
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

  const sendInvite = async (member, kind = 'invite') => {
    try {
      const result = await api.post(`/team/${member.id}/${kind}`, kind === 'invite' ? {} : {});
      const absolute = `${window.location.origin}${result.link}`;
      setInvite({ member, link: absolute, expires_at: result.expires_at, kind });
      load();
    } catch (err) {
      toastError(err.message);
    }
  };

  const toggleActive = async (member) => {
    try {
      await api.patch(`/team/${member.id}`, { is_active: !member.is_active });
      success(t('saved'));
      load();
    } catch (err) {
      toastError(err.message);
    }
  };

  const openDetail = async (member) => {
    try {
      const payload = await api.get(`/team/${member.id}`);
      setDetail(payload);
    } catch (err) {
      toastError(err.message);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.link);
      success(t('saved'));
    } catch {
      toastError('Copy failed — select the link manually.');
    }
  };

  const tracks = data?.tracks || [];
  const departments = data?.departments || [];
  const members = useMemo(() => data?.members || [], [data]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('team')}</h1>
          <p className="muted">
            {members.length} {t('totalMembers')} · {members.filter((m) => m.is_active).length} {t('active')}
          </p>
        </div>
        <Button variant="primary" icon="plus" onClick={openCreate}>
          {t('create')}
        </Button>
      </header>

      {requests.length ? (
        <Card title={t('resetRequests')} subtitle={`${requests.length}`}>
          <div className="list">
            {requests.map((request) => (
              <div className="list-row" key={request.id}>
                <div className="grow">
                  <strong>{request.full_name}</strong>
                  <div className="small muted">
                    {request.email} · {formatDateTime(request.created_at)}
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => sendInvite({ id: request.user_id, full_name: request.full_name }, 'reset-link')}
                >
                  {t('resetLink')}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="filters">
          <div className="input-icon">
            <input
              className="input"
              placeholder={`${t('search')}…`}
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </div>
          <select
            className="input"
            value={filters.department}
            onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
            aria-label={t('department')}
          >
            <option value="">{t('department')}: {t('all')}</option>
            {departments.map((department) => (
              <option key={department} value={department}>
                {department}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={filters.track}
            onChange={(e) => setFilters((f) => ({ ...f, track: e.target.value }))}
            aria-label={t('track')}
          >
            <option value="">{t('track')}: {t('all')}</option>
            {tracks.map((track) => (
              <option key={track} value={track}>
                {track}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            onClick={() => setFilters({ search: '', department: '', track: '' })}
            disabled={!filters.search && !filters.department && !filters.track}
          >
            {t('clear')}
          </Button>
        </div>

        {members.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('fullName')}</th>
                  <th>{t('department')}</th>
                  <th>{t('track')}</th>
                  <th>{t('email')}</th>
                  <th>{t('progress')}</th>
                  <th>{t('status')}</th>
                  <th className="right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <button type="button" className="row member-cell" onClick={() => openDetail(member)}>
                        <Avatar name={member.full_name} />
                        <span>
                          <strong className="break">{member.full_name}</strong>
                          <span className="small muted block">{member.role === 'manager' ? t('manager') : t('member')}</span>
                        </span>
                      </button>
                    </td>
                    <td className="small">{member.department || '—'}</td>
                    <td className="small">{member.track || '—'}</td>
                    <td className="small break">{member.email || <span className="muted">{t('assignEmail')}</span>}</td>
                    <td style={{ minWidth: 130 }}>
                      <ProgressRow value={member.task_count ? (member.completed_count / member.task_count) * 100 : 0} />
                      <div className="small muted">
                        {member.completed_count}/{member.task_count} {t('tasks')}
                        {member.overdue_count ? ` · ${member.overdue_count} ${t('overdueTasks')}` : ''}
                      </div>
                    </td>
                    <td>
                      <Badge status={member.is_active ? 'is_active' : 'inactive'}>{member.is_active ? t('active') : t('inactive')}</Badge>
                    </td>
                    <td className="right">
                      <div className="row-end">
                        <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(member)} aria-label={t('edit')} />
                        {member.email ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="bell"
                            onClick={() => sendInvite(member, member.password_set ? 'reset-link' : 'invite')}
                            title={member.password_set ? t('resetLink') : t('sendInvitation')}
                            aria-label={member.password_set ? t('resetLink') : t('sendInvitation')}
                          />
                        ) : null}
                        {member.role !== 'manager' ? (
                          <Button size="sm" variant="ghost" icon="check" onClick={() => toggleActive(member)} title={member.is_active ? t('deactivate') : t('activate')} aria-label={member.is_active ? t('deactivate') : t('activate')} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={t('noMembers')} />
        )}
      </Card>

      {editing ? (
        <Modal
          title={editing === 'new' ? t('create') : t('edit')}
          onClose={() => setEditing(null)}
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
            <Field label={t('fullName')} htmlFor="full_name">
              <input
                id="full_name"
                className="input"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                required
                minLength={3}
              />
            </Field>
            <Field label={t('email')} htmlFor="email" hint={t('invitationHelp')}>
              <input
                id="email"
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </Field>
            <div className="grid two-col">
              <Field label={t('department')} htmlFor="department">
                <input
                  id="department"
                  className="input"
                  value={form.department}
                  onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                  placeholder="IT / IS"
                />
              </Field>
              <Field label={t('track')} htmlFor="track">
                <input
                  id="track"
                  className="input"
                  value={form.track}
                  onChange={(e) => setForm((f) => ({ ...f, track: e.target.value }))}
                  placeholder="Backend Developer"
                />
              </Field>
            </div>
            {editing !== 'new' && editing.role !== 'manager' ? (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                />
                {t('active')}
              </label>
            ) : null}
          </form>
        </Modal>
      ) : null}

      {invite ? (
        <Modal
          title={invite.kind === 'invite' ? t('sendInvitation') : t('resetLink')}
          onClose={() => setInvite(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setInvite(null)}>
                {t('close')}
              </Button>
              <Button variant="primary" icon="file" onClick={copy}>
                {t('save')}
              </Button>
            </>
          }
        >
          <Alert tone="info">{t('invitationHelp')}</Alert>
          <p className="small">
            {invite.member.full_name} · {t('deadline')}: {formatDateTime(invite.expires_at)}
          </p>
          <div className="link-box break">{invite.link}</div>
        </Modal>
      ) : null}

      {detail ? (
        <Modal title={detail.member.full_name} onClose={() => setDetail(null)} wide>
          <div className="grid two-col">
            <div className="stack">
              <div className="row">
                <Avatar name={detail.member.full_name} size="lg" />
                <div>
                  <strong>{detail.member.full_name}</strong>
                  <div className="small muted">
                    {detail.member.department || '—'} · {detail.member.track || '—'}
                  </div>
                  <div className="small muted">{detail.member.email || t('assignEmail')}</div>
                </div>
              </div>
              <div>
                <div className="row between small">
                  <span className="muted">{t('progress')}</span>
                  <strong>
                    {detail.member.task_count ? Math.round((detail.member.completed_count / detail.member.task_count) * 100) : 0}%
                  </strong>
                </div>
                <ProgressRow value={detail.member.task_count ? (detail.member.completed_count / detail.member.task_count) * 100 : 0} />
              </div>
              <div className="small muted">
                {detail.member.task_count} {t('tasks')} · {detail.member.completed_count} {t('completedTasks')} ·{' '}
                {detail.member.submission_count} {t('submissions')}
              </div>
            </div>
            <div className="stack">
              <h3 className="sub-title">{t('tasksAssigned')}</h3>
              {(detail.tasks || []).length ? (
                <div className="list compact">
                  {detail.tasks.map((task) => (
                    <Link to={`/tasks/${task.id}`} key={task.id} className="list-row">
                      <div className="grow">
                        <div className="break small" style={{ fontWeight: 600 }}>
                          {task.title}
                        </div>
                        <div className="small muted">{task.section_title || '—'}</div>
                      </div>
                      <StatusBadge status={task.status} />
                    </Link>
                  ))}
                </div>
              ) : (
                <Empty title={t('noTasks')} />
              )}
            </div>
          </div>
          <h3 className="sub-title" style={{ marginTop: 18 }}>
            {t('submissions')}
          </h3>
          {(detail.submissions || []).length ? (
            <div className="list compact">
              {detail.submissions.map((submission) => (
                <div className="list-row" key={submission.id}>
                  <div className="grow">
                    <div className="small break" style={{ fontWeight: 600 }}>
                      {submission.file_name}
                    </div>
                    <div className="small muted">
                      {submission.task_title} · v{submission.version_number} · {formatDateTime(submission.submitted_at)}
                    </div>
                  </div>
                  <StatusBadge status={submission.status} />
                </div>
              ))}
            </div>
          ) : (
            <Empty title={t('noSubmissions')} />
          )}
        </Modal>
      ) : null}
    </div>
  );
}
