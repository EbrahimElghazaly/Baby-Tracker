import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n.jsx';

/* ---------------- icons (inline, no external assets) ---------------- */
const paths = {
  dashboard: 'M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z',
  team: 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 2c-2.7 0-6 1.3-6 4v3h9v-3c0-1 .4-1.9 1.1-2.6A11 11 0 0 0 8 13Zm8 0c-.9 0-1.9.1-2.8.4.9.7 1.8 1.7 1.8 3.1V20h7v-3c0-2.7-3.3-4-6-4Z',
  tasks: 'M9 3h6a2 2 0 0 1 2 2v1h2a1 1 0 0 1 1 1v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1h2V5a2 2 0 0 1 2-2Zm0 2v1h6V5H9Zm-.3 8.7-2.2-2.2 1.4-1.4 1.8 1.8 3.8-3.8 1.4 1.4-5.2 5.2Z',
  chapters: 'M4 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H4V4Zm16 0h-4a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h4V4Z',
  submissions: 'M12 3l9 5v8l-9 5-9-5V8l9-5Zm0 2.3L6.2 8.5 12 11.7l5.8-3.2L12 5.3ZM5 10v4.7l6 3.4V14l-6-4Zm14 0-6 4v4.1l6-3.4V10Z',
  final: 'M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.2 3.4L12 11.1 5.8 7.7 12 4.3ZM5 9.5l6 3.3v6.2l-6-3.3V9.5Zm8 9.5v-6.2l6-3.3v6.2l-6 3.3Z',
  reports: 'M6 2h9l5 5v15H6V2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Zm0-8h4v2H8V8Z',
  activity: 'M3 12h3l2.5-6 3 12 2.5-6H21v2h-5l-3.5 8-3-12L8.5 14H3v-2Z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm9.4 4.6.1-.6-.1-.6 1.7-1.3-1.7-3-2 .8a7 7 0 0 0-1-.6l-.3-2.1h-3.4l-.3 2.1c-.4.1-.7.3-1 .6l-2-.8-1.7 3L8.4 11l-.1.6.1.6-1.7 1.3 1.7 3 2-.8c.3.3.6.5 1 .6l.3 2.1h3.4l.3-2.1c.4-.1.7-.3 1-.6l2 .8 1.7-3-1.7-1.3Z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.4-2H9.6A2.5 2.5 0 0 0 12 22Zm7-6-1.6-2v-4a5.4 5.4 0 0 0-4.4-5.3V3a1 1 0 0 0-2 0v1.7A5.4 5.4 0 0 0 6.6 10v4L5 16v1h14v-1Z',
  logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5v-2H5V5h5V3Zm5.6 4.6L14.2 9l2 2H9v2h7.2l-2 2 1.4 1.4L20 12l-4.4-4.4Z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z',
  search: 'M10 4a6 6 0 1 0 3.5 10.9l4.3 4.3 1.4-1.4-4.3-4.3A6 6 0 0 0 10 4Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  download: 'M11 3h2v9l3.5-3.5 1.4 1.4L12 16 6.1 10l1.4-1.4L11 12V3ZM5 19h14v2H5v-2Z',
  upload: 'M12 3 6.1 9l1.4 1.4L11 7v9h2V7l3.5 3.4L17.9 9 12 3ZM5 19h14v2H5v-2Z',
  check: 'M9.6 17.6 4 12l1.4-1.4 4.2 4.2L18.6 5.8 20 7.2 9.6 17.6Z',
  x: 'M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3 1.4 1.4Z',
  edit: 'M4 16.5V20h3.5L19 8.5 15.5 5 4 16.5Zm17.7-11.2-1.9-1.9a1 1 0 0 0-1.4 0l-1.6 1.6 3.3 3.3 1.6-1.6a1 1 0 0 0 0-1.4Z',
  trash: 'M9 3h6l1 2h4v2H4V5h4l1-2ZM6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8Z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm-1 3v6l5 3 1-1.7-4-2.3V7h-2Z',
  menu: 'M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z',
  moon: 'M12 3a9 9 0 1 0 9 9c0-.5 0-1-.1-1.4A7 7 0 0 1 12 3Z',
  sun: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0-4h1v3h-2V2h1Zm0 17h1v3h-2v-3h1ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM4.2 5.6 6.4 7.8 5 9.2 2.8 7 4.2 5.6Zm12.4 12.4 2.2 2.2-1.4 1.4-2.2-2.2 1.4-1.4ZM5 16.8l1.4 1.4-2.2 2.2-1.4-1.4L5 16.8ZM19 4.2l1.4 1.4-2.2 2.2-1.4-1.4L19 4.2Z',
  eye: 'M12 5c5 0 9 4.5 9 7s-4 7-9 7-9-4.5-9-7 4-7 9-7Zm0 2c-3.4 0-6.4 2.8-7 5 .6 2.2 3.6 5 7 5s6.4-2.8 7-5c-.6-2.2-3.6-5-7-5Zm0 1.5A3.5 3.5 0 1 1 8.5 12 3.5 3.5 0 0 1 12 8.5Z',
  file: 'M6 2h8l5 5v15H6V2Zm7 1.5V8h4.5L13 3.5Z',
  arrow: 'M9 6l6 6-6 6-1.4-1.4L12.2 12 7.6 7.4 9 6Z',
  spark: 'M12 2l2 5.5L19.5 9 14 11l-2 5.5L10 11 4.5 9 10 7.5 12 2Z',
};

export function Icon({ name, size = 16, className }) {
  const d = paths[name] || paths.file;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

/* ---------------- toasts ---------------- */
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const push = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setItems((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4200);
  }, []);

  const value = useMemo(
    () => ({
      toast: push,
      success: (m) => push(m, 'success'),
      error: (m) => push(m, 'error'),
      info: (m) => push(m, 'info'),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            <Icon name={item.tone === 'error' ? 'x' : item.tone === 'info' ? 'bell' : 'check'} size={15} />
            <span className="grow">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

/* ---------------- primitives ---------------- */
export function Button({ variant = 'default', size, icon, children, className = '', ...rest }) {
  const cls = ['btn', variant !== 'default' ? `btn-${variant}` : '', size === 'sm' ? 'btn-sm' : '', !children ? 'btn-icon' : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

export function Card({ title, subtitle, actions, children, bodyClass = '', className = '', noBody }) {
  return (
    <section className={`card ${className}`}>
      {title || actions ? (
        <header className="card-head">
          <div>
            {title ? <h2>{title}</h2> : null}
            {subtitle ? <div className="card-sub">{subtitle}</div> : null}
          </div>
          {actions ? <div className="card-head-actions">{actions}</div> : null}
        </header>
      ) : null}
      {noBody ? children : <div className={`card-body ${bodyClass}`}>{children}</div>}
    </section>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? `tone-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

const STATUS_TONES = {
  not_started: 'neutral',
  in_progress: 'info',
  submitted: 'violet',
  under_review: 'violet',
  revision_required: 'warning',
  approved: 'success',
  completed: 'success',
  rejected: 'danger',
  planning: 'neutral',
  review: 'warning',
  active: 'success',
  on_hold: 'warning',
  archived: 'neutral',
  pending: 'warning',
  is_active: 'success',
  inactive: 'neutral',
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

export function Badge({ children, tone, status }) {
  const resolved = tone || STATUS_TONES[status] || 'neutral';
  return <span className={`badge badge-${resolved}`}>{children}</span>;
}

export function StatusBadge({ status, label }) {
  const { statusLabel } = useI18n();
  return <Badge status={status}>{label || statusLabel(status)}</Badge>;
}

export function PriorityBadge({ priority }) {
  const { priorityLabel } = useI18n();
  return <Badge status={priority}>{priorityLabel(priority)}</Badge>;
}

export function Progress({ value, tone }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`progress ${tone || ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ProgressRow({ value, tone }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  return (
    <div className="progress-row">
      <Progress value={pct} tone={tone} />
      <span className="progress-value">{pct}%</span>
    </div>
  );
}

export function Avatar({ name, size }) {
  const initials = String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return <div className={`avatar ${size === 'lg' ? 'lg' : ''}`}>{initials || '?'}</div>;
}

export function Field({ label, hint, children, htmlFor }) {
  return (
    <div className="field">
      {label ? <label htmlFor={htmlFor}>{label}</label> : null}
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Alert({ tone = 'info', children }) {
  return (
    <div className={`alert alert-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <span>{children}</span>
    </div>
  );
}

export function Loading({ label }) {
  const { t } = useI18n();
  return (
    <div className="loading-block">
      <div className="spinner" />
      <span>{label || t('loading')}</span>
    </div>
  );
}

export function Empty({ title, children }) {
  const { t } = useI18n();
  return (
    <div className="empty">
      <strong>{title || t('noResults')}</strong>
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h2>{title}</h2>
          <div className="card-head-actions">
            <Button variant="ghost" size="sm" onClick={onClose} icon="x" aria-label="Close" />
          </div>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function PasswordInput({ value, onChange, id, placeholder, autoComplete, required, name }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <div className="pw-wrap">
      <input
        id={id}
        name={name}
        className="input"
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
      />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t('hidePassword') : t('showPassword')}
        title={visible ? t('hidePassword') : t('showPassword')}
      >
        <Icon name="eye" />
      </button>
    </div>
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={`tab ${value === option.value ? 'active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? ` (${option.count})` : ''}
        </button>
      ))}
    </div>
  );
}

export function FileLink({ file, onDownload, extra }) {
  const ext = String(file.file_name || '').split('.').pop().slice(0, 4).toUpperCase();
  return (
    <div className="file-item">
      <div className="file-icon">{ext}</div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="break" style={{ fontWeight: 600 }}>
          {file.file_name}
        </div>
        <div className="small muted">{extra}</div>
      </div>
      <Button size="sm" icon="download" onClick={onDownload}>
        Download
      </Button>
    </div>
  );
}
