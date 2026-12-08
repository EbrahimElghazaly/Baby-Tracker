import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Avatar, Card, Empty, Icon, Loading, PriorityBadge, Progress, ProgressRow, Stat, StatusBadge } from '../components/ui.jsx';
import { BarList, Donut } from '../components/charts.jsx';

const STATUS_COLORS = {
  not_started: '#94a3b8',
  in_progress: '#2563eb',
  submitted: '#8b5cf6',
  under_review: '#0ea5e9',
  revision_required: '#d97706',
  approved: '#0f9d58',
  completed: '#15803d',
};

export default function Dashboard() {
  const { user, isManager } = useAuth();
  const { t, formatDate, formatDateTime, statusLabel } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/dashboard')
      .then((payload) => active && setData(payload))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const stats = data.stats || {};
  const chapters = data.chapters || [];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>
            {t('welcomeBack')}, {String(user?.full_name || '').split(' ')[0]}
          </h1>
          <p className="muted">
            {data.project?.project_name || t('appName')} · {isManager ? t('manager') : user?.track || t('member')}
          </p>
        </div>
        <div className="row">
          {isManager ? (
            <Link to="/tasks" className="btn btn-primary btn-sm">
              <Icon name="plus" /> {t('newTask')}
            </Link>
          ) : (
            <Link to="/tasks" className="btn btn-primary btn-sm">
              <Icon name="tasks" /> {t('myTasks')}
            </Link>
          )}
        </div>
      </header>

      <div className="grid stats-grid">
        {isManager ? (
          <>
            <Stat label={t('totalMembers')} value={stats.members ?? 0} hint={`${stats.activeMembers ?? 0} ${t('active')}`} />
            <Stat label={t('activeTasks')} value={stats.activeTasks ?? 0} hint={`${stats.tasks ?? 0} total`} tone="info" />
            <Stat label={t('completedTasks')} value={stats.completedTasks ?? 0} tone="success" />
            <Stat label={t('pendingSubmissions')} value={stats.pendingSubmissions ?? 0} tone="violet" />
            <Stat label={t('revisionsRequested')} value={stats.revisionsRequested ?? 0} tone="warning" />
            <Stat label={t('overdueTasks')} value={stats.overdueTasks ?? 0} tone="danger" />
          </>
        ) : (
          <>
            <Stat label={t('myTasks')} value={stats.tasks ?? 0} />
            <Stat label={t('activeTasks')} value={stats.activeTasks ?? 0} tone="info" />
            <Stat label={t('completedTasks')} value={stats.completedTasks ?? 0} tone="success" />
            <Stat label={t('pendingSubmissions')} value={stats.pendingSubmissions ?? 0} tone="violet" />
            <Stat label={t('revisionsRequested')} value={stats.revisionsRequested ?? 0} tone="warning" />
            <Stat label={t('overdueTasks')} value={stats.overdueTasks ?? 0} tone="danger" />
          </>
        )}
      </div>

      <div className="grid two-col">
        <Card title={t('chapterProgress')} subtitle={data.chapterProgress ? `${data.chapterProgress.approved ?? 0}/${data.chapterProgress.total ?? 0} ${t('tasks')}` : ''}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <span className="muted small">{isManager ? t('overall') || 'Overall' : t('myProgress')}</span>
            <strong>{isManager ? stats.progress ?? 0 : stats.progress ?? 0}%</strong>
          </div>
          <Progress value={isManager ? stats.progress : stats.progress} />
          <div className="stack" style={{ marginTop: 18 }}>
            {chapters.length ? (
              chapters.map((chapter) => (
                <div key={chapter.id}>
                  <div className="row between small">
                    <Link to={`/chapters/${chapter.id}`} className="link">
                      {chapter.chapter_number ? `Ch. ${chapter.chapter_number} · ` : ''}
                      {chapter.chapter_title}
                    </Link>
                    <StatusBadge status={chapter.status} />
                  </div>
                </div>
              ))
            ) : (
              <Empty title={t('noResults')}>{isManager ? <Link to="/chapters" className="link">{t('chapters')}</Link> : null}</Empty>
            )}
          </div>
        </Card>

        {isManager ? (
          <Card title={t('trackDistribution')}>
            <BarList
              data={(data.trackCounts || []).map((row) => ({ label: row.track || '—', value: row.count }))}
              emptyLabel={t('noMembers')}
            />
          </Card>
        ) : (
          <Card title={t('myProgress')} subtitle={user?.track}>
            <div className="row" style={{ gap: 18, alignItems: 'center' }}>
              <div style={{ width: 132 }}>
                <Donut
                  data={[
                    { label: t('completedTasks'), value: stats.completedTasks || 0, color: '#0f9d58' },
                    { label: t('activeTasks'), value: (stats.tasks || 0) - (stats.completedTasks || 0), color: '#2563eb' },
                  ]}
                  centerLabel={t('tasks')}
                />
              </div>
              <div className="stack grow">
                <div className="row between small">
                  <span className="muted">{t('myProgress')}</span>
                  <strong>{stats.progress || 0}%</strong>
                </div>
                <ProgressRow value={stats.progress || 0} />
                <div className="small muted">
                  {stats.completedTasks || 0} / {stats.tasks || 0} {t('completedTasks')}
                </div>
              </div>
            </div>
          </Card>
        )}
      </div>

      {isManager ? (
        <div className="grid two-col">
          <Card title={t('upcomingDeadlines')}>
            {(data.upcoming || []).length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('title')}</th>
                      <th>{t('assignee')}</th>
                      <th>{t('due')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.upcoming.map((task) => (
                      <tr key={task.id}>
                        <td>
                          <Link className="link" to={`/tasks/${task.id}`}>
                            {task.title}
                          </Link>
                        </td>
                        <td className="small">{task.assignee_name || '—'}</td>
                        <td className="small">{formatDate(task.due_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title={t('noTasks')} />
            )}
          </Card>

          <Card title={t('latestSubmissions')}>
            {(data.recentSubmissions || []).length ? (
              <div className="list">
                {data.recentSubmissions.map((submission) => (
                  <Link key={submission.id} to={`/submissions?focus=${submission.id}`} className="list-row">
                    <Avatar name={submission.submitter_name} />
                    <div className="grow">
                      <div className="break" style={{ fontWeight: 600 }}>
                        {submission.task_title}
                      </div>
                      <div className="small muted">
                        {submission.submitter_name} · v{submission.version_number} · {formatDateTime(submission.submitted_at)}
                      </div>
                    </div>
                    <StatusBadge status={submission.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <Empty title={t('noSubmissions')} />
            )}
          </Card>
        </div>
      ) : (
        <div className="grid two-col">
          <Card title={t('myTasks')}>
            {(data.myTasks || []).length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('title')}</th>
                      <th>{t('due')}</th>
                      <th>{t('status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.myTasks.slice(0, 8).map((task) => (
                      <tr key={task.id}>
                        <td>
                          <Link className="link" to={`/tasks/${task.id}`}>
                            {task.title}
                          </Link>
                        </td>
                        <td className="small">{formatDate(task.due_date)}</td>
                        <td>
                          <StatusBadge status={task.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title={t('noTasks')} />
            )}
          </Card>

          <Card title={t('feedback')}>
            {(data.feedback || []).length ? (
              <div className="list">
                {data.feedback.map((item) => (
                  <div className="list-row" key={item.id} style={{ alignItems: 'flex-start' }}>
                    <div className="grow">
                      <div className="row between">
                        <strong className="break">{item.task_title}</strong>
                        <StatusBadge status={item.decision} />
                      </div>
                      <p className="small" style={{ margin: '6px 0 4px' }}>
                        {item.feedback}
                      </p>
                      <div className="small muted">
                        {item.manager_name || t('manager')} · {formatDateTime(item.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty title={t('noResults')} />
            )}
          </Card>
        </div>
      )}

      {isManager ? (
        <Card title={t('recentActivity')} actions={<Link to="/activity" className="link small">{t('activity')}</Link>}>
          {(data.activity || []).length ? (
            <div className="list">
              {data.activity.map((item) => (
                <div className="list-row" key={item.id}>
                  <div className="dot" />
                  <div className="grow">
                    <div className="small">
                      <strong>{item.user_name || t('manager')}</strong> · {String(item.action || '').replace(/_/g, ' ')}
                    </div>
                    <div className="small muted">{formatDateTime(item.created_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty title={t('noResults')} />
          )}
        </Card>
      ) : (
        <Card title={t('upcomingDeadlines')}>
          {(data.upcoming || []).length ? (
            <div className="list">
              {data.upcoming.map((task) => (
                <Link className="list-row" to={`/tasks/${task.id}`} key={task.id}>
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>{task.title}</div>
                    <div className="small muted">
                      {t('due')}: {formatDate(task.due_date)}
                    </div>
                  </div>
                  <PriorityBadge priority={task.priority} />
                  <StatusBadge status={task.status} label={statusLabel(task.status)} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty title={t('noTasks')} />
          )}
        </Card>
      )}
    </div>
  );
}
