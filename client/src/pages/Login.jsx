import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Button, Field, Icon, PasswordInput } from '../components/ui.jsx';

export default function Login() {
  const { login, needsManagerSetup, refresh } = useAuth();
  const { t, lang, setLang, theme, toggleTheme } = useI18n();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('ch_email');
      if (saved) {
        setEmail(saved);
        setRemember(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (needsManagerSetup) setMode('setup');
  }, [needsManagerSetup]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'setup') {
        if (password !== confirm) throw new ApiError(t('passwordMismatch'), 400);
        await api.post('/auth/manager-setup', { email: email.trim(), password });
        await refresh();
        navigate('/', { replace: true });
        return;
      }
      if (mode === 'forgot') {
        const result = await api.post('/auth/forgot', { email: email.trim() });
        setNotice(result.message || t('resetRequested'));
        setBusy(false);
        return;
      }
      await login(email.trim(), password);
      try {
        if (remember) window.localStorage.setItem('ch_email', email.trim());
        else window.localStorage.removeItem('ch_email');
      } catch {
        /* ignore */
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setBusy(false);
    }
  };

  const isSetup = mode === 'setup';
  const isForgot = mode === 'forgot';

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <div className="auth-aside-inner">
          <div className="brand" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)', paddingInline: 0 }}>
            <div className="brand-mark">CH</div>
            <div className="brand-text">
              <strong>{t('appName')}</strong>
              <span>{t('appTagline')}</span>
            </div>
          </div>
          <h1>{t('loginTitle')}</h1>
          <p>{t('loginSubtitle')}</p>
          <ul className="auth-points">
            <li>
              <Icon name="check" /> Chapter planning, sections and task assignment
            </li>
            <li>
              <Icon name="check" /> Versioned submissions with manager review
            </li>
            <li>
              <Icon name="check" /> Final chapter assembly and PDF reports
            </li>
          </ul>
          <div className="small" style={{ color: 'rgba(226,236,248,0.55)' }}>
            Email and password only · No public registration · Arabic & English
          </div>
        </div>
      </aside>

      <main className="auth-main" style={{ position: 'relative' }}>
        <div className="auth-top-tools">
          <Button variant="ghost" size="sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
            {lang === 'ar' ? 'English' : 'العربية'}
          </Button>
          <Button variant="ghost" size="sm" icon={theme === 'dark' ? 'sun' : 'moon'} onClick={toggleTheme} aria-label={t('theme')} />
        </div>

        <div className="auth-card">
          <h2>{isSetup ? t('setPassword') : isForgot ? t('resetPassword') : t('signIn')}</h2>
          <p className="sub">
            {isSetup ? t('setPasswordHelp') : isForgot ? t('resetRequested') : t('loginSubtitle')}
          </p>

          {error ? <Alert tone="danger">{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}
          {isSetup ? <Alert tone="info">{t('managerSetupNeeded')} — {t('setPasswordHelp')}</Alert> : null}

          <form onSubmit={submit}>
            <Field label={t('email')} htmlFor="email">
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@university.edu"
              />
            </Field>

            {!isForgot ? (
              <Field label={isSetup ? t('newPassword') : t('password')} htmlFor="password">
                <PasswordInput
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  required
                  placeholder="••••••••••"
                />
              </Field>
            ) : null}

            {isSetup ? (
              <Field label={t('confirmPassword')} htmlFor="confirm">
                <PasswordInput
                  id="confirm"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                  placeholder="••••••••••"
                />
              </Field>
            ) : null}

            {mode === 'login' ? (
              <div className="row between" style={{ marginBottom: 16 }}>
                <label className="checkbox">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  {t('rememberMe')}
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setMode('forgot');
                    setError('');
                    setNotice('');
                  }}
                >
                  {t('forgotPassword')}
                </button>
              </div>
            ) : null}

            <Button variant="primary" type="submit" disabled={busy} style={{ width: '100%' }}>
              {busy ? t('signingIn') : isSetup ? t('acceptInvitation') : isForgot ? t('requestReset') : t('signIn')}
            </Button>

            {isForgot ? (
              <Button variant="ghost" type="button" style={{ width: '100%', marginTop: 8 }} onClick={() => setMode('login')}>
                {t('backToLogin')}
              </Button>
            ) : null}
          </form>

          <p className="auth-foot">
            {t('noPublicSignup')}
            <br />
            Manager: ebraelghazaly@gmail.com
          </p>
        </div>
      </main>
    </div>
  );
}
