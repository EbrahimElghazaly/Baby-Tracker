import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

const DECISIONS = ['approved', 'rejected', 'revision_required'];

export default function Submissions() {
  const { isManager } = useAuth();
  const { t, formatDateTime } = useI18n();
  const { success, error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', search: '' });
  const [review, setReview] = useState(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const query = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && query.set(key, value));
    return api
      .get(`/submissions?${query.toString()}`)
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

  const startReview = async (submission) => {
    try {
      await api.post(`/submissions/${submission.id}/start-review`, {});
      await load();
      setReview(submission);
      setFeedbackText('');
    } catch (err) {
      toastError(err.message);
    }
  };

  const decide = async (decision) => {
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

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const submissions = data.submissions || [];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('submissions')}</h1>
          <p className="muted">
            {submissions.length} {t('submissions')} · {submissions.filter((item) => item.status === 'submitted').length}{' '}
            {t('pendingReview')}
          </p>
        </div>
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
            <option value="submitted">{t('submitted')}</option>
            <option value="under_review">{t('underReview')}</option>
            <option value="revision_required">{t('revisionRequired')}</option>
            <option value="approved">{t('approved')}</option>
            <option value="rejected">{t('rejected')}</option>
          </select>
          <Button variant="ghost" onClick={() => setFilters({ status: '', search: '' })}>
            {t('clear')}
          </Button>
        </div>

        {submissions.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('file')}</th>
                  {isManager ? <th>{t('submitter')}</th> : null}
                  <th>{t('task')}</th>
                  <th>{t('version')}</th>
                  <th>{t('submittedAt')}</th>
                  <th>{t('status')}</th>
                  <th className="right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((submission) => (
                  <tr key={submission.id}>
                    <td className="break small" style={{ fontWeight: 600 }}>
                      {submission.file_name}
                    </td>
                    {isManager ? <td className="small">{submission.submitter_name || '—'}</td> : null}
                    <td className="small">
                      <Link to={`/tasks/${submission.task_id}`} className="link break">
                        {submission.task_title}
                      </Link>
                      {submission.section_title ? <div className="small muted">{submission.section_title}</div> : null}
                    </td>
                    <td className="small">v{submission.version_number}</td>
                    <td className="small">{formatDateTime(submission.submitted_at)}</td>
                    <td>
                      <StatusBadge status={submission.status} />
                    </td>
                    <td className="right">
                      <div className="row-end">
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="download"
                          onClick={() => downloadViaBlob(`/submissions/${submission.id}/download`, submission.file_name)}
                          aria-label={t('download')}
                        />
                        {isManager ? (
                          <Button size="sm" variant="secondary" onClick={() => startReview(submission)}>
                            {t('review')}
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={t('noSubmissions')} />
        )}
      </Card>

      {review ? (
        <Modal
          title={`${t('review')} · ${review.file_name}`}
          onClose={() => setReview(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReview(null)}>
                {t('cancel')}
              </Button>
              <Button variant="secondary" onClick={() => decide('comment')} disabled={busy}>
                {t('sendFeedback')}
              </Button>
              <Button variant="danger" onClick={() => decide('rejected')} disabled={busy}>
                {t('reject')}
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
          <div className="small muted">
            {review.submitter_name} · v{review.version_number} · {formatDateTime(review.submitted_at)}
          </div>
          {review.submission_notes ? <p className="small pre-wrap">{review.submission_notes}</p> : null}
          <div className="row" style={{ margin: '10px 0' }}>
            <Button
              size="sm"
              icon="download"
              onClick={() => downloadViaBlob(`/submissions/${review.id}/download`, review.file_name)}
            >
              {t('download')}
            </Button>
            {['application/pdf', 'image/png', 'image/jpeg', 'text/plain'].includes(review.mime_type) ? (
              <Button size="sm" variant="ghost" onClick={() => window.open(`/api/submissions/${review.id}/preview`, '_blank', 'noopener')}>
                {t('preview')}
              </Button>
            ) : null}
          </div>
          <Field label={t('feedback')} htmlFor="submission-feedback">
            <textarea
              id="submission-feedback"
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
