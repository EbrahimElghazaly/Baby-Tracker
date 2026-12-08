import React from 'react';

const PALETTE = ['#2563eb', '#38bdf8', '#0f9d58', '#d97706', '#8b5cf6', '#ef4444', '#14b8a6', '#64748b'];

export function BarList({ data, emptyLabel = '—' }) {
  const items = (data || []).filter((item) => Number(item.value) > 0);
  const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
  if (!items.length) return <div className="empty">{emptyLabel}</div>;
  return (
    <div className="bar-list">
      {items.map((item, index) => (
        <div className="bar-item" key={item.label}>
          <div className="bar-top">
            <span>{item.label}</span>
            <span>{item.value}</span>
          </div>
          <div className="progress">
            <span style={{ width: `${(Number(item.value) / max) * 100}%`, background: item.color || PALETTE[index % PALETTE.length] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Donut({ data, total, centerLabel, emptyLabel = '—' }) {
  const items = (data || []).filter((item) => Number(item.value) > 0);
  const sum = Number(total ?? items.reduce((acc, item) => acc + Number(item.value || 0), 0));
  if (!items.length || !sum) return <div className="empty">{emptyLabel}</div>;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={centerLabel || 'Distribution'}>
        <circle cx="66" cy="66" r={radius} fill="none" stroke="var(--border)" strokeWidth="16" />
        {items.map((item, index) => {
          const fraction = Number(item.value) / sum;
          const dash = fraction * circumference;
          const circle = (
            <circle
              key={item.label}
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke={item.color || PALETTE[index % PALETTE.length]}
              strokeWidth="16"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 66 66)"
              strokeLinecap="butt"
            />
          );
          offset += dash;
          return circle;
        })}
        <text x="66" y="62" textAnchor="middle" fontSize="21" fontWeight="700" fill="var(--text)">
          {sum}
        </text>
        <text x="66" y="80" textAnchor="middle" fontSize="9.5" fill="var(--muted)">
          {centerLabel || ''}
        </text>
      </svg>
      <div className="legend">
        {items.map((item, index) => (
          <div className="legend-item" key={item.label}>
            <span className="legend-swatch" style={{ background: item.color || PALETTE[index % PALETTE.length] }} />
            <span>{item.label}</span>
            <span className="val">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AreaChart({ data, height = 168, label }) {
  const points = data || [];
  if (!points.length) return <div className="empty">{label || '—'}</div>;
  const width = 560;
  const padX = 30;
  const padY = 18;
  const max = Math.max(1, ...points.map((p) => Number(p.value) || 0));
  const stepX = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;
  const y = (value) => height - padY - (Number(value) / max) * (height - padY * 2);
  const coords = points.map((p, index) => [padX + index * stepX, y(p.value)]);
  const line = coords.map(([x, yy], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${yy.toFixed(1)}`).join(' ');
  const area = `${line} L${coords[coords.length - 1][0].toFixed(1)},${height - padY} L${coords[0][0].toFixed(1)},${height - padY} Z`;

  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={label || 'Trend'}>
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <g className="chart-grid">
        {[0, 0.5, 1].map((ratio) => (
          <line key={ratio} x1={padX} x2={width - padX} y1={padY + ratio * (height - padY * 2)} y2={padY + ratio * (height - padY * 2)} />
        ))}
      </g>
      <path d={area} fill="url(#areaFill)" />
      <path d={line} fill="none" stroke="#2563eb" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      {coords.map(([x, yy], index) => (
        <g key={index}>
          <circle cx={x} cy={yy} r="3.4" fill="#fff" stroke="#2563eb" strokeWidth="2" />
          <text className="chart-label" x={x} y={height - 4} textAnchor="middle">
            {points[index].label}
          </text>
        </g>
      ))}
    </svg>
  );
}
