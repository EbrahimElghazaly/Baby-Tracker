import React, { useCallback, useEffect, useState } from 'react';
import { api, downloadViaBlob } from '../api.js';
import { useI18n } from '../i18n.jsx';
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Loading,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

export default function FinalChapter() {
  const { t, formatDateTime } = useI18n();
  const { success, error: toastError } = useToast();

  const [project, setProject] = useState(null);
  const [chapterId, setChapterId] = useState('');
  const [detail, setDetail] = useState(null);
  const [approved, setApproved] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState(null);

  useEffect(() => {
    api
      .get('/project')
      .then((payload) => {
        setProject(payload);
        if (payload.chapters?.length) setChapterId(String(payload.chapters[0].id));
      })
      .catch((err) => setError(err.message));
  }, []);

  const loadChapter = useCallback(() => {
    if (!chapterId) return Promise.resolve();
    return Promise.all([
      api.get(`/chapters/${chapterId}`),
      api.get('/submissions?status=approved'),
    ])
      .then(([chapterData, submissionsData]) => {
        setDetail(chapterData);
        setApproved((submissionsData.submissions || []).filter((item) => String(item.chapter_id) === String(chapterId)));
      })
      .catch((err) => setError(err.message));
  }, [chapterId]);

  useEffect(() => {
    loadChapter();
  }, [loadChapter]);

  const upload = async (event) => {
    event.preventDefault();
    if (!file) {
      toastError(t('fileRequired'));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      if (notes) form.append('version_notes', notes);
      form.append('make_current', 'true');
      await api.upload(`/chapters/${chapterId}/final-versions`, form);
      success(t('uploaded'));
      setFile(null);
      setNotes('');
      event.target.reset();
      await loadChapter();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const markCurrent = async (version) => {
    try {
      await api.post(`/final-versions/${version.id}/current`, {});
      success(t('saved'));
      await loadChapter();
    } catch (err) {
      toastError(err.message);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!project) return <Loading />;

  const chapters = project.chapters || [];
  const versions = detail?.versions || [];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('finalChapter')}</h1>
          <p className="muted">{t('finalChapterHelp')}</p>
        </div>
        <select className="input" value={chapterId} onChange={(e) => setChapterId(e.target.value)} aria-label={t('chapter')}>
          {chapters.map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              Ch. {chapter.chapter_number} · {chapter.chapter_title}
            </option>
          ))}
        </select>
      </header>

      {!chapters.length ? (
        <Card>
          <Empty title={t('noChapters')} />
        </Card>
      ) : (
        <div className="grid two-col">
          <div className="stack">
            <Card title={t('uploadFinalVersion')} subtitle={t('fileTypes')}>
              <form onSubmit={upload} className="stack">
                <Field label={t('file')} htmlFor="final-file">
                  <input
                    id="final-file"
                    className="input"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </Field>
                <Field label={t('versionNotes')} htmlFor="final-notes">
                  <textarea
                    id="final-notes"
                    className="input"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={4000}
                  />
                </Field>
                <Button type="submit" variant="primary" icon="upload" disabled={busy}>
                  {busy ? t('uploading') : t('upload')}
                </Button>
              </form>
            </Card>

            <Card title={t('versionHistory')} subtitle={`${versions.length} ${t('versions')}`}>
              {versions.length ? (
                <div className="stack">
                  {versions.map((version) => (
                    <div className="version-card" key={version.id}>
                      <div className="row between wrap">
                        <div>
                          <strong className="break">
                            v{version.version_number} · {version.file_name}
                          </strong>
                          <div className="small muted">
                            {version.uploaded_by_name || '—'} · {formatDateTime(version.created_at)}
                          </div>
                        </div>
                        {version.is_current ? <Badge status="approved">{t('current')}</Badge> : null}
                      </div>
                      {version.version_notes ? <p className="small pre-wrap">{version.version_notes}</p> : null}
                      <div className="row wrap">
                        <Button
                          size="sm"
                          icon="download"
                          onClick={() => downloadViaBlob(`/final-versions/${version.id}/download`, version.file_name)}
                        >
                          {t('download')}
                        </Button>
                        {!version.is_current ? (
                          <Button size="sm" variant="ghost" onClick={() => markCurrent(version)}>
                            {t('markCurrent')}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title={t('noVersions')} />
              )}
            </Card>
          </div>

          <Card title={t('approvedSubmissions')} subtitle={`${approved.length}`}>
            {approved.length ? (
              <div className="list compact">
                {approved.map((submission) => (
                  <div className="list-row" key={submission.id}>
                    <div className="grow">
                      <div className="small break" style={{ fontWeight: 600 }}>
                        {submission.file_name}
                      </div>
                      <div className="small muted">
                        {submission.submitter_name} · {submission.task_title} · v{submission.version_number}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="download"
                      onClick={() => downloadViaBlob(`/submissions/${submission.id}/download`, submission.file_name)}
                      aria-label={t('download')}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <Empty title={t('noSubmissions')}>
                <p className="small muted">{t('approvedSubmissionsHelp')}</p>
              </Empty>
            )}
            {detail?.tasks?.length ? (
              <div className="small muted" style={{ marginTop: 12 }}>
                {detail.tasks.filter((task) => ['approved', 'completed'].includes(task.status)).length} / {detail.tasks.length}{' '}
                {t('tasks')} {t('approved')}
                <StatusBadge status={detail.chapter.status} />
              </div>
            ) : null}
          </Card>
        </div>
      )}
    </div>
  );
}
