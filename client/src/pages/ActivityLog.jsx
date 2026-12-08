import React, { useCallback, useEffect, useState } from 'react';
import { api, downloadViaBlob } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { Alert, Badge, Button, Card, Empty, Icon, Loading } from '../components/ui.jsx';

const LABELS = {
  login: 'login',
  logout: 'signOut',
  task_created: 'taskCreated',
  task_updated: 'taskUpdated',
  task_deleted: 'taskDeleted',
  submission_uploaded: 'submitted',
  submission_reviewed: 'reviewed',
  final_version_uploaded: 'uploaded',
  member_invited: 'invited',
  member_updated: 'saved',
  password_changed: 'passwordChanged',
};

export default function ActivityLog() {
  const { t, formatDateTime } = useI18n();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(100);

  const load = useCallback(() => {
    api
      .get(`/activity?limit=${limit}`)
      .then((payload) => {
        setRows(payload.activity || []);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [limit]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!rows) return <Loading />;

  const filtered = rows.filter((row) => {
    if (!query) return true;
    const haystack = `${row.user_name || ''} ${row.action} ${row.entity_type} ${JSON.stringify(row.details || '')}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  });

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('activity')}</h1>
          <p className="muted">{t('activityHelp')}</p>
        </div>
        <div className="row">
          <input
            className="input"
            placeholder={t('search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('search')}
          />
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label={t('show')}>
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={300}>300</option>
          </select>
        </div>
      </header>

      <Card>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('when')}</th>
                  <th>{t('member')}</th>
                  <th>{t('action')}</th>
                  <th>{t('entity')}</th>
                  <th>{t('details')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td className="small nowrap">{formatDateTime(row.created_at)}</td>
                    <td className="small">{row.user_name || '—'}</td>
                    <td className="small">
                      <Badge status="info">{LABELS[row.action] ? t(LABELS[row.action]) : row.action}</Badge>
                    </td>
                    <td className="small">
                      {row.entity_type}
                      {row.entity_id ? ` #${row.entity_id}` : ''}
                    </td>
                    <td className="small muted break">
                      {row.details ? <code className="code">{String(row.details).slice(0, 160)}</code> : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={t('noActivity')} />
        )}
      </Card>
    </div>
  );
}
