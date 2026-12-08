import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadViaBlob } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import {
  Alert,
  Badge,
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

const emptySection = { section_number: '', title: '', page_reference: '', content_notes: '' };

export default function ChapterDetail() {
  const { id } = useParams();
  const { isManager } = useAuth();
  const { t, formatDateTime, statusLabel } = useI18n();
  const { success, error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [suggestions, setSuggestions] = useState(null);
  const [draft, setDraft] = useState([]);

  const [sectionModal, setSectionModal] = useState(null);
  const [sectionForm, setSectionForm] = useState(emptySection);

  const load = useCallback(() => {
    return api
      .get(`/chapters/${id}`)
      .then((payload) => {
        setData(payload);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const analyze = async (event) => {
    event.preventDefault();
    const file = event.target.elements.source?.files?.[0];
    if (!file) {
      toastError(t('fileRequired'));
      return;
    }
    setAnalyzing(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await api.upload(`/chapters/${id}/analyze`, form);
      setAnalysis(result);
      setDraft((result.sections || []).map((section) => ({ ...section, include: true })));
      setSuggestions(result.suggestions || null);
    } catch (err) {
      toastError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const importSections = async () => {
    const rows = draft
      .filter((row) => row.include && row.title && row.title.trim().length >= 2)
      .map((row) => ({
        title: row.title.trim(),
        section_number: row.section_number || null,
        description: row.description || null,
        page_reference: row.page_reference || null,
        content_notes: row.content_notes || null,
      }));
    if (!rows.length) {
      toastError(t('noSectionsDetected'));
      return;
    }
    setBusy(true);
    try {
      await api.post(`/chapters/${id}/sections/import`, { sections: rows });
      success(t('sectionsImported'));
      setAnalysis(null);
      setDraft([]);
      await load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const loadSuggestions = async () => {
    try {
      const result = await api.post(`/chapters/${id}/suggestions`, {});
      setSuggestions(result.suggestions || []);
    } catch (err) {
      toastError(err.message);
    }
  };

  const saveSection = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (sectionModal === 'new') {
        await api.post(`/chapters/${id}/sections`, {
          title: sectionForm.title,
          section_number: sectionForm.section_number || null,
          page_reference: sectionForm.page_reference || null,
          content_notes: sectionForm.content_notes || null,
        });
      } else {
        await api.patch(`/sections/${sectionModal.id}`, {
          title: sectionForm.title,
          section_number: sectionForm.section_number || null,
          page_reference: sectionForm.page_reference || null,
          content_notes: sectionForm.content_notes || null,
        });
      }
      success(t('saved'));
      setSectionModal(null);
      setSectionForm(emptySection);
      await load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadDocument = async (event) => {
    event.preventDefault();
    const file = event.target.elements.doc?.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await api.upload(`/chapters/${id}/files`, form);
      success(t('uploaded'));
      event.target.reset();
      await load();
    } catch (err) {
      toastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const removeFile = async (file) => {
    try {
      await api.del(`/chapter-files/${file.id}`);
      success(t('deleted'));
      await load();
    } catch (err) {
      toastError(err.message);
    }
  };

  const createTaskFromSuggestion = async (suggestion) => {
    try {
      const project = await api.get('/project');
      const members = project.members?.filter((member) => member.role === 'member') || [];
      const preferred = members.find((member) => member.track === suggestion.track) || members[0];
      if (!preferred) {
        toastError(t('noMembers'));
        return;
      }
      await api.post('/tasks', {
        title: suggestion.title,
        description: suggestion.description,
        assigned_to: preferred.id,
        chapter_id: Number(id),
        section_id: suggestion.section_id || null,
        track: suggestion.track,
        priority: suggestion.priority,
        status: 'not_started',
      });
      success(t('taskCreated'));
      setSuggestions((current) => (current || []).filter((item) => item.title !== suggestion.title));
    } catch (err) {
      toastError(err.message);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const { chapter, sections = [], files = [], versions = [], tasks = [], progress } = data;

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <Link to="/chapters" className="small link">
            ← {t('chapters')}
          </Link>
          <h1 className="break">
            Ch. {chapter.chapter_number} · {chapter.chapter_title}
          </h1>
          <div className="row small muted">
            <StatusBadge status={chapter.status} />
            <span>
              {progress?.percent || 0}% · {sections.length} {t('sections')} · {tasks.length} {t('tasks')}
            </span>
          </div>
        </div>
      </header>

      <Card title={t('chapterProgress')}>
        <ProgressRow value={progress?.percent || 0} />
        <div className="grid four-col small" style={{ marginTop: 12 }}>
          <div>
            <div className="muted">{t('tasks')}</div>
            <strong>{progress?.total ?? 0}</strong>
          </div>
          <div>
            <div className="muted">{t('approved')}</div>
            <strong>{progress?.approved ?? 0}</strong>
          </div>
          <div>
            <div className="muted">{t('sections')}</div>
            <strong>{sections.length}</strong>
          </div>
          <div>
            <div className="muted">{t('versions')}</div>
            <strong>{versions.length}</strong>
          </div>
        </div>
      </Card>

      <div className="grid two-col">
        <Card
          title={t('sections')}
          actions={
            isManager ? (
              <Button
                size="sm"
                icon="plus"
                onClick={() => {
                  setSectionForm(emptySection);
                  setSectionModal('new');
                }}
              >
                {t('create')}
              </Button>
            ) : null
          }
        >
          {sections.length ? (
            <div className="list compact">
              {sections.map((section) => {
                const percent = section.task_count ? Math.round((section.approved_tasks / section.task_count) * 100) : 0;
                return (
                  <div className="list-row" key={section.id}>
                    <div className="grow">
                      <div className="small break" style={{ fontWeight: 600 }}>
                        {section.section_number ? `${section.section_number} · ` : ''}
                        {section.title}
                      </div>
                      <div className="small muted">
                        {section.page_reference ? `${t('page')} ${section.page_reference} · ` : ''}
                        {section.task_count} {t('tasks')} · {percent}%
                      </div>
                    </div>
                    <div className="row">
                      {isManager ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="edit"
                          onClick={() => {
                            setSectionForm({
                              section_number: section.section_number || '',
                              title: section.title,
                              page_reference: section.page_reference || '',
                              content_notes: section.content_notes || '',
                            });
                            setSectionModal(section);
                          }}
                          aria-label={t('edit')}
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty title={t('noSections')} />
          )}
        </Card>

        <div className="stack">
          {isManager ? (
            <Card title={t('analyzeChapter')} subtitle={t('analyzeHelp')}>
              <form onSubmit={analyze} className="stack">
                <input
                  className="input"
                  type="file"
                  name="source"
                  accept=".pdf,.docx,.txt"
                  aria-label={t('analyzeChapter')}
                />
                <Button type="submit" variant="secondary" icon="upload" disabled={analyzing}>
                  {analyzing ? t('analyzing') : t('analyze')}
                </Button>
              </form>
              {analysis ? (
                <div className="stack" style={{ marginTop: 12 }}>
                  <Alert tone="info">{analysis.note}</Alert>
                  <div className="small muted">
                    {analysis.file_name} · {analysis.page_count} {t('pages')} · {analysis.sections.length} {t('sections')}
                  </div>
                  {draft.length ? (
                    <div className="list compact">
                      {draft.map((row, index) => (
                        <div className="list-row" key={`${row.title}-${index}`}>
                          <input
                            type="checkbox"
                            checked={row.include}
                            onChange={(e) =>
                              setDraft((current) =>
                                current.map((item, i) => (i === index ? { ...item, include: e.target.checked } : item))
                              )
                            }
                            aria-label={row.title}
                          />
                          <div className="grow">
                            <input
                              className="input input-sm"
                              value={row.title}
                              onChange={(e) =>
                                setDraft((current) =>
                                  current.map((item, i) => (i === index ? { ...item, title: e.target.value } : item))
                                )
                              }
                              aria-label={t('title')}
                            />
                            <div className="small muted">
                              {row.section_number || '—'} · {row.page_reference ? `${t('page')} ${row.page_reference}` : t('noPage')}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty title={t('noSectionsDetected')} />
                  )}
                  <Button variant="primary" onClick={importSections} disabled={busy || !draft.length}>
                    {t('importSections')}
                  </Button>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card
            title={t('chapterFiles')}
            actions={isManager ? <Button size="sm" variant="ghost" onClick={() => downloadViaBlob(`/reports/chapter/${id}.pdf`, `chapter-${chapter.chapter_number}.pdf`)}>{t('report')}</Button> : null}
          >
            {isManager ? (
              <form onSubmit={uploadDocument} className="stack">
                <input className="input" type="file" name="doc" accept=".pdf,.doc,.docx" aria-label={t('chapterFiles')} />
                <Button type="submit" size="sm" icon="upload" disabled={busy}>
                  {t('upload')}
                </Button>
              </form>
            ) : null}
            {files.length ? (
              <div className="list compact">
                {files.map((file) => (
                  <div className="list-row" key={file.id}>
                    <div className="grow">
                      <div className="small break">{file.file_name}</div>
                      <div className="small muted">{formatDateTime(file.created_at)}</div>
                    </div>
                    <div className="row">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="download"
                        onClick={() => downloadViaBlob(`/chapter-files/${file.id}/download`, file.file_name)}
                        aria-label={t('download')}
                      />
                      {isManager ? (
                        <Button size="sm" variant="ghost" icon="trash" onClick={() => removeFile(file)} aria-label={t('delete')} />
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">{t('noFiles')}</p>
            )}
          </Card>
        </div>
      </div>

      {isManager ? (
        <Card
          title={t('taskSuggestions')}
          subtitle={t('suggestionsHelp')}
          actions={
            <Button size="sm" variant="ghost" onClick={loadSuggestions}>
              {t('generateSuggestions')}
            </Button>
          }
        >
          {suggestions?.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('title')}</th>
                    <th>{t('track')}</th>
                    <th>{t('priority')}</th>
                    <th>{t('section')}</th>
                    <th className="right">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {suggestions.map((suggestion) => (
                    <tr key={suggestion.title}>
                      <td className="small break">
                        {suggestion.title}
                        <div className="small muted">
                          <Badge status="generated">{t('generated')}</Badge>
                        </div>
                      </td>
                      <td className="small">{suggestion.track}</td>
                      <td className="small">{suggestion.priority}</td>
                      <td className="small">{suggestion.section_title}</td>
                      <td className="right">
                        <Button size="sm" onClick={() => createTaskFromSuggestion(suggestion)}>
                          {t('approve')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title={t('noSuggestions')}>
              <p className="small muted">{t('suggestionsHelp')}</p>
            </Empty>
          )}
        </Card>
      ) : null}

      <Card title={t('tasks')} subtitle={`${tasks.length}`}>
        {tasks.length ? (
          <div className="list compact">
            {tasks.map((task) => (
              <Link to={`/tasks/${task.id}`} className="list-row" key={task.id}>
                <div className="grow">
                  <div className="small break" style={{ fontWeight: 600 }}>
                    {task.title}
                  </div>
                  <div className="small muted">
                    {task.assignee_name || '—'} · {statusLabel(task.status)}
                  </div>
                </div>
                <StatusBadge status={task.status} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty title={t('noTasks')} />
        )}
      </Card>

      {sectionModal ? (
        <Modal
          title={sectionModal === 'new' ? t('create') : t('edit')}
          onClose={() => setSectionModal(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setSectionModal(null)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" onClick={saveSection} disabled={busy}>
                {t('save')}
              </Button>
            </>
          }
        >
          <form onSubmit={saveSection}>
            <div className="grid two-col">
              <Field label={t('sectionNumber')} htmlFor="section-number">
                <input
                  id="section-number"
                  className="input"
                  value={sectionForm.section_number}
                  onChange={(e) => setSectionForm((f) => ({ ...f, section_number: e.target.value }))}
                />
              </Field>
              <Field label={t('page')} htmlFor="section-page">
                <input
                  id="section-page"
                  className="input"
                  value={sectionForm.page_reference}
                  onChange={(e) => setSectionForm((f) => ({ ...f, page_reference: e.target.value }))}
                />
              </Field>
            </div>
            <Field label={t('title')} htmlFor="section-title">
              <input
                id="section-title"
                className="input"
                value={sectionForm.title}
                onChange={(e) => setSectionForm((f) => ({ ...f, title: e.target.value }))}
                required
                minLength={2}
              />
            </Field>
            <Field label={t('notes')} htmlFor="section-notes">
              <textarea
                id="section-notes"
                className="input"
                rows={4}
                value={sectionForm.content_notes}
                onChange={(e) => setSectionForm((f) => ({ ...f, content_notes: e.target.value }))}
              />
            </Field>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
