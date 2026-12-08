import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { useI18n } from './i18n.jsx';
import { Loading, Alert } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Invite from './pages/Invite.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Team from './pages/Team.jsx';
import Tasks from './pages/Tasks.jsx';
import TaskDetail from './pages/TaskDetail.jsx';
import Chapters from './pages/Chapters.jsx';
import ChapterDetail from './pages/ChapterDetail.jsx';
import Submissions from './pages/Submissions.jsx';
import FinalChapter from './pages/FinalChapter.jsx';
import Reports from './pages/Reports.jsx';
import ActivityLog from './pages/ActivityLog.jsx';
import Settings from './pages/Settings.jsx';
import Notifications from './pages/Notifications.jsx';

function Protected({ children, managerOnly }) {
  const { user, loading, isManager } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (managerOnly && !isManager) {
    return (
      <Layout>
        <Alert tone="danger">{t('managerOnly')}</Alert>
      </Layout>
    );
  }
  return <Layout>{children}</Layout>;
}

export default function App() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={loading ? <Loading /> : user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/invite/:token" element={<Invite />} />
      <Route path="/accept-invite" element={<Invite />} />
      <Route path="/reset-password" element={<Invite />} />
      <Route
        path="/"
        element={
          <Protected>
            <Dashboard />
          </Protected>
        }
      />
      <Route
        path="/team"
        element={
          <Protected managerOnly>
            <Team />
          </Protected>
        }
      />
      <Route
        path="/tasks"
        element={
          <Protected>
            <Tasks />
          </Protected>
        }
      />
      <Route
        path="/tasks/:id"
        element={
          <Protected>
            <TaskDetail />
          </Protected>
        }
      />
      <Route
        path="/chapters"
        element={
          <Protected>
            <Chapters />
          </Protected>
        }
      />
      <Route
        path="/chapters/:id"
        element={
          <Protected>
            <ChapterDetail />
          </Protected>
        }
      />
      <Route
        path="/submissions"
        element={
          <Protected>
            <Submissions />
          </Protected>
        }
      />
      <Route
        path="/final-chapter"
        element={
          <Protected managerOnly>
            <FinalChapter />
          </Protected>
        }
      />
      <Route
        path="/reports"
        element={
          <Protected>
            <Reports />
          </Protected>
        }
      />
      <Route
        path="/activity"
        element={
          <Protected managerOnly>
            <ActivityLog />
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <Settings />
          </Protected>
        }
      />
      <Route
        path="/notifications"
        element={
          <Protected>
            <Notifications />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
