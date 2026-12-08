import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Button, Card, Field, Loading, PasswordInput, useToast } from '../components/ui.jsx';

export default function Settings() {
  const { user, refresh } = useAuth();
  const { t, lang, setLang, theme, setTheme } = useI18n();
  const { success, error: toastError } = useToast();

  const [project, setProject] = useState(null);
  const [projectForm, setProjectForm] = useState({ project_name: '', description: '', status: 'active' });
  const [profileForm, setProfileForm] = useState({ full_name: '', department: '', track: '', avatar_url: '' });
  const [password, setPassword] = useState({ current_password: '', new_password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/project')
      .then((payload) => {
        setProject(payload.project);
        setProjectForm({
          project_name: payload.project.project_name || '',
          description: payload.project.description || '',
          status: payload.project.status || 'active',
        });
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (user) {
      setProfileForm({
        full_name: user.full_name || '',
        department: user.department || '',
        track: user.track || '',
        avatar_url: user.avatar_url || '',
      });
    }
  }, [user]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.patch('/auth/profile', {
        full_name: profileForm.full_name,
        department: profileForm.department || null,
        track: profileForm.track || null,
        avatar_url: profileForm.avatar_url || null,
      });
      success(t('saved'));
      await refresh();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveProject = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.patch('/project', projectForm);
      success(t('saved'));
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (password.new_password !== password.confirm) {
      toastError(t('passwordMismatch'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/change-password', {
        current_password: password.current_password,
        new_password: password.new_password,
      });
      success(t('passwordChanged'));
      setPassword({ current_password: '', new_password: '', confirm: '' });
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!project || !user) return <Loading />;

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('settings')}</h1>
          <p className="muted">{t('settingsHelp')}</p>
        </div>
      </header>

      <div className="grid two-col">
        <Card title={t('profile')} subtitle={`${user.role === 'manager' ? t('manager') : t('member')} · ${user.email || t('noEmailYet')}`}>
          <form onSubmit={saveProfile} className="stack">
            <Field label={t('fullName')} htmlFor="profile-name">
              <input
                id="profile-name"
                className="input"
                value={profileForm.full_name}
                onChange={(e) => setProfileForm((f) => ({ ...f, full_name: e.target.value }))}
                required
                minLength={3}
              />
            </Field>
            <div className="grid two-col">
              <Field label={t('department')} htmlFor="profile-department">
                <input
                  id="profile-department"
                  className="input"
                  value={profileForm.department}
                  onChange={(e) => setProfileForm((f) => ({ ...f, department: e.target.value }))}
                />
              </Field>
              <Field label={t('track')} htmlFor="profile-track">
                <input
                  id="profile-track"
                  className="input"
                  value={profileForm.track}
                  onChange={(e) => setProfileForm((f) => ({ ...f, track: e.target.value }))}
                />
              </Field>
            </div>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? t('saving') : t('save')}
            </Button>
          </form>
        </Card>

        <Card title={t('preferences')} subtitle={t('preferencesHelp')}>
          <div className="stack">
            <div>
              <div className="label">{t('language')}</div>
              <div className="segmented" role="group" aria-label={t('language')}>
                <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
                  {t('english')}
                </button>
                <button type="button" className={lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>
                  {t('arabic')}
                </button>
              </div>
            </div>
            <div>
              <div className="label">{t('theme')}</div>
              <div className="segmented" role="group" aria-label={t('theme')}>
                <button type="button" className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}>
                  {t('light')}
                </button>
                <button type="button" className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}>
                  {t('dark')}
                </button>
              </div>
            </div>
          </div>
        </Card>

        <Card title={t('changePassword')} subtitle={t('changePasswordHelp')}>
          <form onSubmit={changePassword} className="stack">
            <Field label={t('currentPassword')} htmlFor="current-password">
              <PasswordInput
                id="current-password"
                value={password.current_password}
                onChange={(e) => setPassword((p) => ({ ...p, current_password: e.target.value }))}
                required
              />
            </Field>
            <Field label={t('newPassword')} htmlFor="new-password">
              <PasswordInput
                id="new-password"
                value={password.new_password}
                onChange={(e) => setPassword((p) => ({ ...p, new_password: e.target.value }))}
                required
                minLength={10}
              />
            </Field>
            <Field label={t('confirmPassword')} htmlFor="confirm-password">
              <PasswordInput
                id="confirm-password"
                value={password.confirm}
                onChange={(e) => setPassword((p) => ({ ...p, confirm: e.target.value }))}
                required
                minLength={10}
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? t('saving') : t('changePassword')}
            </Button>
          </form>
        </Card>

        {user.role === 'manager' ? (
          <Card title={t('projectSettings')} subtitle={t('projectSettingsHelp')}>
            <form onSubmit={saveProject} className="stack">
              <Field label={t('projectName')} htmlFor="project-name">
                <input
                  id="project-name"
                  className="input"
                  value={projectForm.project_name}
                  onChange={(e) => setProjectForm((f) => ({ ...f, project_name: e.target.value }))}
                  required
                  minLength={2}
                />
              </Field>
              <Field label={t('description')} htmlFor="project-description">
                <textarea
                  id="project-description"
                  className="input"
                  rows={4}
                  value={projectForm.description}
                  onChange={(e) => setProjectForm((f) => ({ ...f, description: e.target.value }))}
                />
              </Field>
              <Field label={t('status')} htmlFor="project-status">
                <select
                  id="project-status"
                  className="input"
                  value={projectForm.status}
                  onChange={(e) => setProjectForm((f) => ({ ...f, status: e.target.value }))}
                >
                  <option value="active">active</option>
                  <option value="on_hold">on_hold</option>
                  <option value="completed">completed</option>
                  <option value="archived">archived</option>
                </select>
              </Field>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? t('saving') : t('save')}
              </Button>
            </form>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
