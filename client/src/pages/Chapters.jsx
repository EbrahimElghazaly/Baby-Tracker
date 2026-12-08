import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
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
  ProgressRow,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

export default function Chapters() {
  const { isManager } = useAuth();
  const { t } = useI18n();
  const { success, error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ chapter_number: '', chapter_title: '', description: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    return api
      .get('/project')
      .then((payload) => {
        setData(payload);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post('/chapters', {
        chapter_number: Number(form.chapter_number),
        chapter_title: form.chapter_title,
        description: form.description || null,
      });
      success(t('created'));
      setCreating(false);
      setForm({ chapter_number: '', chapter_title: '', description: '' });
      load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const chapters = data.chapters || [];

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('chapters')}</h1>
          <p className="muted">
            {data.project.project_name} · {chapters.length} {t('chapters')}
          </p>
        </div>
        {isManager ? (
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            {t('create')}
          </Button>
        ) : null}
      </header>

      {chapters.length ? (
        <div className="grid three-col cards-grid">
          {chapters.map((chapter) => (
            <Card key={chapter.id} className="chapter-card">
              <div className="row between">
                <span className="chapter-number">Ch. {chapter.chapter_number}</span>
                <StatusBadge status={chapter.status} />
              </div>
              <h3 className="break">
                <Link to={`/chapters/${chapter.id}`} className="link">
                  {chapter.chapter_title}
                </Link>
              </h3>
              {chapter.description ? <p className="small muted clamp-3">{chapter.description}</p> : null}
              <ProgressRow value={chapter.progress?.percent || 0} />
              <div className="row between small muted">
                <span>
                  {chapter.section_count} {t('sections')} · {chapter.task_count} {t('tasks')}
                </span>
                <strong>{chapter.progress?.percent || 0}%</strong>
              </div>
              <div className="small muted">
                {chapter.file_count} {t('files')} · {chapter.version_count} {t('versions')}
              </div>
              <Link to={`/chapters/${chapter.id}`} className="btn btn-ghost btn-sm" style={{ justifyContent: 'center' }}>
                {t('viewChapter')}
              </Link>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <Empty title={t('noChapters')}>
            {isManager ? (
              <Button variant="primary" icon="plus" onClick={() => setCreating(true)} style={{ marginTop: 12 }}>
                {t('create')}
              </Button>
            ) : null}
          </Empty>
        </Card>
      )}

      {creating ? (
        <Modal
          title={t('create')}
          onClose={() => setCreating(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCreating(false)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" onClick={create} disabled={busy}>
                {busy ? t('saving') : t('save')}
              </Button>
            </>
          }
        >
          <form onSubmit={create}>
            <Field label={t('chapterNumber')} htmlFor="chapter-number">
              <input
                id="chapter-number"
                className="input"
                type="number"
                min={1}
                max={99}
                value={form.chapter_number}
                onChange={(e) => setForm((f) => ({ ...f, chapter_number: e.target.value }))}
                required
              />
            </Field>
            <Field label={t('chapterTitle')} htmlFor="chapter-title">
              <input
                id="chapter-title"
                className="input"
                value={form.chapter_title}
                onChange={(e) => setForm((f) => ({ ...f, chapter_title: e.target.value }))}
                required
                minLength={2}
              />
            </Field>
            <Field label={t('description')} htmlFor="chapter-description">
              <textarea
                id="chapter-description"
                className="input"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </Field>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
