import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Button, Card, Empty, Icon, Loading, useToast } from '../components/ui.jsx';

const TYPE_ICON = {
  task_assigned: 'tasks',
  deadline: 'clock',
  overdue: 'clock',
  submission_new: 'submissions',
  submission_approved: 'check',
  revision_requested: 'edit',
  feedback: 'bell',
  final_chapter: 'final',
};

export default function Notifications() {
  const { refreshUnread } = useAuth();
  const { t, formatDateTime } = useI18n();
  const { success } = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    api
      .get('/notifications')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(load, []);

  const markAll = async () => {
    try {
      await api.post('/notifications/read-all');
      success(t('saved'));
      load();
      refreshUnread();
    } catch (err) {
      setError(err.message);
    }
  };

  const open = async (item) => {
    try {
      if (!item.is_read) {
        await api.post(`/notifications/${item.id}/read`);
        refreshUnread();
      }
      if (item.link) navigate(item.link);
      else load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('notifications')}</h1>
          <p className="muted">{data.unread ? `${data.unread} ${t('unread')}` : t('noNotifications')}</p>
        </div>
        <Button icon="check" onClick={markAll} disabled={!data.unread}>
          {t('markAllRead')}
        </Button>
      </header>

      <Card>
        {(data.notifications || []).length ? (
          <div className="list">
            {data.notifications.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`list-row notif-row ${item.is_read ? '' : 'unread'}`}
                onClick={() => open(item)}
              >
                <span className="notif-icon">
                  <Icon name={TYPE_ICON[item.notification_type] || 'bell'} />
                </span>
                <span className="grow" style={{ textAlign: 'start' }}>
                  <span className="notif-title">{item.title}</span>
                  <span className="small muted block">{item.message}</span>
                  <span className="small muted">{formatDateTime(item.created_at)}</span>
                </span>
                {!item.is_read ? <span className="unread-dot" /> : null}
              </button>
            ))}
          </div>
        ) : (
          <Empty title={t('noNotifications')} />
        )}
      </Card>
    </div>
  );
}
