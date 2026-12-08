import React, { useEffect, useState } from 'react';
import { api, downloadViaBlob } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Alert, Button, Card, Icon, Loading, useToast } from '../components/ui.jsx';

export default function Reports() {
  const { isManager } = useAuth();
  const { t } = useI18n();
  const { error: toastError } = useToast();

  const [data, setData] = useState(null);
  const [members, setMembers] = useState([]);
  const [memberId, setMemberId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/project'), api.get('/team').catch(() => ({ members: [] }))])
      .then(([project, team]) => {
        setData(project);
        const list = (team.members || []).filter((member) => member.role === 'member');
        setMembers(list);
        if (list.length) setMemberId(String(list[0].id));
      })
      .catch((err) => setError(err.message));
  }, []);

  const download = async (path, filename) => {
    try {
      await downloadViaBlob(path, filename);
    } catch (err) {
      toastError(err.message);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loading />;

  const chapters = data.chapters || [];
  const selectedMember = members.find((member) => String(member.id) === String(memberId));

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t('reports')}</h1>
          <p className="muted">{t('reportsHelp')}</p>
        </div>
      </header>

      <div className="grid two-col">
        <Card title={t('teamReport')} subtitle={t('teamReportHelp')}>
          <Button
            variant="primary"
            icon="download"
            onClick={() => download('/reports/team.pdf', 'capstone-hub-team-report.pdf')}
          >
            {t('downloadPdf')}
          </Button>
        </Card>

        {isManager ? (
          <Card title={t('tasksReport')} subtitle={t('tasksReportHelp')}>
            <Button icon="download" onClick={() => download('/reports/tasks.pdf', 'capstone-hub-tasks-report.pdf')}>
              {t('downloadPdf')}
            </Button>
          </Card>
        ) : null}

        {isManager ? (
          <Card title={t('submissionsReport')} subtitle={t('submissionsReportHelp')}>
            <Button icon="download" onClick={() => download('/reports/submissions.pdf', 'capstone-hub-submissions-report.pdf')}>
              {t('downloadPdf')}
            </Button>
          </Card>
        ) : null}

        <Card title={t('memberReport')} subtitle={t('memberReportHelp')}>
          {isManager ? (
            <select className="input" value={memberId} onChange={(e) => setMemberId(e.target.value)} aria-label={t('member')}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.full_name}
                </option>
              ))}
            </select>
          ) : null}
          <Button
            icon="download"
            disabled={isManager && !memberId}
            onClick={() =>
              download(
                `/reports/member/${isManager ? memberId : 'me'}.pdf`,
                `capstone-hub-${selectedMember?.full_name || 'member'}-report.pdf`
              )
            }
            style={{ marginTop: 10 }}
          >
            {t('downloadPdf')}
          </Button>
        </Card>

        {isManager ? (
          <Card title={t('chapterReport')} subtitle={t('chapterReportHelp')}>
            <div className="stack">
              {chapters.length ? (
                chapters.map((chapter) => (
                  <div className="list-row" key={chapter.id}>
                    <div className="grow small">
                      Ch. {chapter.chapter_number} · {chapter.chapter_title}
                    </div>
                    <Button
                      size="sm"
                      icon="download"
                      onClick={() =>
                        download(`/reports/chapter/${chapter.id}.pdf`, `capstone-hub-chapter-${chapter.chapter_number}.pdf`)
                      }
                    >
                      {t('downloadPdf')}
                    </Button>
                  </div>
                ))
              ) : (
                <p className="small muted">{t('noChapters')}</p>
              )}
            </div>
          </Card>
        ) : null}
      </div>

      <Alert tone="info">{t('reportsArabicHelp')}</Alert>
    </div>
  );
}
