import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Button, Field, PasswordInput } from '../components/ui.jsx';

export default function Invite() {
  const { token: routeToken } = useParams();
  const [params] = useSearchParams();
  const token = routeToken || params.get('token') || '';
  const { refresh } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [state, setState] = useState({ loading: true, valid: false, reason: '', info: null });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/auth/invite/${encodeURIComponent(token)}`)
      .then((data) => {
        if (!active) return;
        setState({ loading: false, valid: !!data.valid, reason: data.reason || '', info: data });
      })
      .catch((err) => {
        if (!active) return;
        setState({ loading: false, valid: false, reason: err.message, info: null });
      });
    return () => {
      active = false;
    };
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (password !== confirm) {
      setError(t('passwordMismatch'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/accept', { token, password });
      await refresh();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell" style={{ gridTemplateColumns: '1fr' }}>
      <main className="auth-main">
        <div className="auth-card">
          <div className="row" style={{ marginBottom: 18 }}>
            <div className="brand-mark">CH</div>
            <strong>{t('appName')}</strong>
          </div>

          {state.loading ? (
            <Alert tone="info">{t('loading')}</Alert>
          ) : !state.valid ? (
            <>
              <h2>{t('invitationInvalid')}</h2>
              <p className="sub">{state.reason}</p>
              <Button variant="primary" onClick={() => navigate('/login')}>
                {t('backToLogin')}
              </Button>
            </>
          ) : (
            <>
              <h2>{state.info?.kind === 'reset' ? t('resetPassword') : t('setPassword')}</h2>
              <p className="sub">
                {state.info?.full_name} · {state.info?.email}
              </p>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Alert tone="info">{t('setPasswordHelp')}</Alert>
              <form onSubmit={submit}>
                <Field label={t('newPassword')} htmlFor="new-password">
                  <PasswordInput
                    id="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    placeholder="••••••••••"
                  />
                </Field>
                <Field label={t('confirmPassword')} htmlFor="confirm-password">
                  <PasswordInput
                    id="confirm-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                    placeholder="••••••••••"
                  />
                </Field>
                <Button variant="primary" type="submit" disabled={busy} style={{ width: '100%' }}>
                  {busy ? t('saving') : t('acceptInvitation')}
                </Button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
