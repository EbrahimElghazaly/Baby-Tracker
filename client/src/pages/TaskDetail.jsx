import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadViaBlob } from '../api.js';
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
  ProgressRow,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

export default function TaskDetail() {
  const { id } = useParams();
  const { user, isManager, refreshNotifications } = useAuth();
  const { t, formatDate, formatDateTime } = useI18n();
  const { success, error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [attachment, setAttachment] = useState(null);

  const load = useCallback(() => {
    return api
      .get(`/tasks/${id}`)
      .then((payload) => {
        setData(payload);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    if (!file) {
      toastError(t('fileRequired'));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      if (notes) form.append('submission_notes', notes);
      await api.upload(`/tasks/${id}/submissions`, form);
      success(t('uploaded'));
      setFile(null);
      setNotes('');
      event.target.reset();
      await load();
      refreshNotifications();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const decide = async (decision) => {
    if (!review) return;
    if (feedbackText.trim().length < 3) {
      toastError(t('feedbackRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.post(`/submissions/${review.id}/review`, { decision, feedback: feedbackText.trim() });
      success(t('saved'));
      setReview(null);
      setFeedbackText('');
      await load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadAttachment = async (event) => {
    event.preventDefault();
    if (!attachment) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', attachment);
      await api.upload(`/tasks/${id}/attachments`, form);
      success(t('uploaded'));
      setAttachment(null);
      event.target.reset();
      await load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const { task, submissions = [], feedback = [], attachments = [] } = data;
  const canSubmit = !isManager && Number(task.assigned_to) === Number(user?.id) && !['approved', 'completed'].includes(task.status);
  const latest = submissions[0];
  const feedbackFor = (submissionId) => feedback.filter((item) => item.submission_id === submissionId);

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <Link to="/tasks" className="small link">
            ← {t('tasks')}
          </Link>
          <h1 className="break">{task.title}</h1>
          <div className="row wrap small muted">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            {task.chapter_number ? <span>Ch. {task.chapter_number}</span> : null}
            {task.section_title ? <span>· {task.section_title}</span> : null}
            <span>
              · {t('due')}: {formatDate(task.due_date)}
            </span>
            {isManager ? <span>· {task.assignee_name || '—'}</span> : null}
          </div>
        </div>
      </header>

      <div className="grid two-col wide-left">
        <div className="stack">
          <Card title={t('description')}>
            {task.description ? (
              <p className="pre-wrap">{task.description}</p>
            ) : (
              <p className="muted small">{t('noDescription')}</p>
            )}
            <div className="grid three-col small" style={{ marginTop: 14 }}>
              <div>
                <div className="muted">{t('startDate')}</div>
                <div>{formatDate(task.start_date)}</div>
              </div>
              <div>
                <div className="muted">{t('deadline')}</div>
                <div>{formatDate(task.due_date)}</div>
              </div>
              <div>
                <div className="muted">{t('track')}</div>
                <div>{task.track || '—'}</div>
              </div>
            </div>
          </Card>

          {canSubmit ? (
            <Card title={t('uploadDeliverable')} subtitle={t('fileTypes')}>
              <form onSubmit={submit} className="stack">
                <Field label={t('file')} htmlFor="deliverable">
                  <input
                    id="deliverable"
                    className="input"
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.png,.jpg,.jpeg,.txt"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </Field>
                <Field label={t('notes')} htmlFor="notes">
                  <textarea
                    id="notes"
                    className="input"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={4000}
                  />
                </Field>
                <Button type="submit" variant="primary" icon="upload" disabled={busy}>
                  {busy ? t('uploading') : t('submitWork')}
                </Button>
              </form>
            </Card>
          ) : null}

          <Card
            title={t('submissionHistory')}
            subtitle={`${submissions.length} ${t('versions')}`}
          >
            {submissions.length ? (
              <div className="stack">
                {submissions.map((submission) => (
                  <div className="version-card" key={submission.id}>
                    <div className="row between wrap">
                      <div>
                        <strong className="break">
                          v{submission.version_number} · {submission.file_name}
                        </strong>
                        <div className="small muted">
                          {submission.submitter_name || '—'} · {formatDateTime(submission.submitted_at)}
                        </div>
                      </div>
                      <div className="row">
                        <StatusBadge status={submission.status} />
                      </div>
                    </div>
                    {submission.submission_notes ? <p className="small pre-wrap">{submission.submission_notes}</p> : null}
                    <div className="row wrap">
                      <Button size="sm" icon="download" onClick={() => downloadViaBlob(`/submissions/${submission.id}/download`, submission.file_name)}>
                        {t('download')}
                      </Button>
                      {['application/pdf', 'image/png', 'image/jpeg', 'text/plain'].includes(submission.mime_type) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => window.open(`/api/submissions/${submission.id}/preview`, '_blank', 'noopener')}
                        >
                          {t('preview')}
                        </Button>
                      ) : null}
                      {isManager ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setReview(submission);
                            setFeedbackText(feedbackFor(submission.id)[0]?.feedback || '');
                          }}
                        >
                          {t('review')}
                        </Button>
                      ) : null}
                    </div>
                    {feedbackFor(submission.id).length ? (
                      <div className="feedback-list">
                        {feedbackFor(submission.id).map((item) => (
                          <div className="feedback" key={item.id}>
                            <div className="small">
                              <strong>{item.manager_name || t('manager')}</strong> ·{' '}
                              <span className="muted">{formatDateTime(item.created_at)}</span> · <StatusBadge status={item.decision} />
                            </div>
                            <p className="small pre-wrap">{item.feedback}</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <Empty title={t('noSubmissions')} />
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title={t('taskProgress')}>
            <ProgressRow value={['approved', 'completed'].includes(task.status) ? 100 : latest ? 60 : task.status === 'not_started' ? 0 : 30} />
            <p className="small muted">
              {latest ? `${t('latestVersion')}: v${latest.version_number}` : t('noSubmissions')}
            </p>
          </Card>

          <Card title={t('attachments')} subtitle={`${attachments.length}`}>
            {isManager ? (
              <form onSubmit={uploadAttachment} className="stack">
                <input
                  className="input"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.png,.jpg,.jpeg,.txt"
                  onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                  aria-label={t('attachments')}
                />
                <Button type="submit" size="sm" icon="upload" disabled={busy || !attachment}>
                  {t('upload')}
                </Button>
              </form>
            ) : null}
            {attachments.length ? (
              <div className="list compact">
                {attachments.map((item) => (
                  <div className="list-row" key={item.id}>
                    <div className="grow">
                      <div className="small break">{item.file_name}</div>
                      <div className="small muted">{formatDateTime(item.uploaded_at)}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="download"
                      onClick={() => downloadViaBlob(`/tasks/attachments/${item.id}/download`, item.file_name)}
                      aria-label={t('download')}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">{t('noAttachments')}</p>
            )}
          </Card>
        </div>
      </div>

      {review ? (
        <Modal
          title={`${t('review')} · v${review.version_number}`}
          onClose={() => setReview(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReview(null)}>
                {t('cancel')}
              </Button>
              <Button variant="secondary" onClick={() => decide('comment')} disabled={busy}>
                {t('sendFeedback')}
              </Button>
              <Button variant="danger" onClick={() => decide('revision_required')} disabled={busy}>
                {t('requestRevision')}
              </Button>
              <Button variant="primary" onClick={() => decide('approved')} disabled={busy}>
                {t('approve')}
              </Button>
            </>
          }
        >
          <p className="small muted break">{review.file_name}</p>
          <Field label={t('feedback')} htmlFor="review-feedback">
            <textarea
              id="review-feedback"
              className="input"
              rows={5}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              maxLength={4000}
              required
            />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}
