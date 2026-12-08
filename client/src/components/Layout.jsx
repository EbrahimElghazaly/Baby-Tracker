import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { Icon, Button, Avatar } from './ui.jsx';

const managerNav = [
  { to: '/', icon: 'dashboard', key: 'dashboard', end: true },
  { to: '/team', icon: 'team', key: 'team' },
  { to: '/tasks', icon: 'tasks', key: 'tasks' },
  { to: '/chapters', icon: 'chapters', key: 'chapters' },
  { to: '/submissions', icon: 'submissions', key: 'submissions' },
  { to: '/final-chapter', icon: 'final', key: 'finalChapter' },
  { to: '/reports', icon: 'reports', key: 'reports' },
  { to: '/activity', icon: 'activity', key: 'activity' },
];

const memberNav = [
  { to: '/', icon: 'dashboard', key: 'dashboard', end: true },
  { to: '/tasks', icon: 'tasks', key: 'myTasks' },
  { to: '/submissions', icon: 'submissions', key: 'mySubmissions' },
  { to: '/chapters', icon: 'chapters', key: 'chapters' },
];

export default function Layout({ children }) {
  const { user, logout, isManager, unread } = useAuth();
  const { t, lang, setLang, theme, toggleTheme } = useI18n();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const items = isManager ? managerNav : memberNav;

  const onLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <div className={`sidebar-scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <div className="brand-mark">CH</div>
          <div className="brand-text">
            <strong>{t('appName')}</strong>
            <span>{t('appTagline')}</span>
          </div>
        </div>

        <nav className="nav">
          <div className="nav-label">{t('overview')}</div>
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon name={item.icon} />
              <span>{t(item.key)}</span>
            </NavLink>
          ))}
          <div className="nav-label">{t('account')}</div>
          <NavLink to="/notifications" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Icon name="bell" />
            <span>{t('notifications')}</span>
            {unread ? <span className="nav-badge">{unread}</span> : null}
          </NavLink>
          <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Icon name="settings" />
            <span>{t('settings')}</span>
          </NavLink>
        </nav>

        <div className="sidebar-foot">
          <div className="side-user">
            <Avatar name={user?.full_name} />
            <div style={{ minWidth: 0 }}>
              <div className="side-user-name">{user?.full_name}</div>
              <div className="side-user-role">{isManager ? t('manager') : user?.track || t('member')}</div>
            </div>
          </div>
          <Button variant="ghost" size="sm" icon="logout" onClick={onLogout} style={{ color: 'rgba(226,236,248,0.8)', justifyContent: 'flex-start' }}>
            {t('signOut')}
          </Button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <Button
            variant="ghost"
            size="sm"
            icon="menu"
            className="mobile-only"
            onClick={() => setOpen((v) => !v)}
            aria-label={t('mobileMenu')}
          />
          <span className="topbar-title">{isManager ? `${t('manager')} · ${t('appTagline')}` : `${t('member')} · ${user?.department || ''}`}</span>
          <div className="topbar-actions">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              aria-label={t('language')}
              title={t('language')}
            >
              {lang === 'ar' ? 'English' : 'العربية'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={theme === 'dark' ? 'sun' : 'moon'}
              onClick={toggleTheme}
              aria-label={t('theme')}
              title={theme === 'dark' ? t('light') : t('dark')}
            />
            <Button
              variant="ghost"
              size="sm"
              icon="bell"
              onClick={() => navigate('/notifications')}
              aria-label={t('notifications')}
              title={t('notifications')}
            >
              {unread ? <span className="nav-badge" style={{ marginInlineStart: 2 }}>{unread}</span> : null}
            </Button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
