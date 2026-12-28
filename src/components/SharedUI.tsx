import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { DailyTrendPoint } from '../types';

export function formatCurrencyINR(amount: number): string {
  if (!amount) return '₹0';
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} L`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysRemaining(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Smoothly animates numeric values (counts or INR currency) on mount or update.
 */
export function AnimatedValue({
  value,
  currency = false,
}: {
  value: number;
  currency?: boolean;
}) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(value);
      return;
    }

    const startVal = display;
    const diff = value - startVal;
    if (diff === 0) return;

    const duration = 520;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + diff * eased);
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (currency) return <>{formatCurrencyINR(display)}</>;
  return <>{Math.round(display).toLocaleString('en-IN')}</>;
}

/**
 * Unboxed semantic status label — zero pill enclosures, always paired with text label.
 */
export function StatusText({ value }: { value: string }) {
  const lower = value.toLowerCase();
  let cls = 'text-[#475569] font-medium';
  if (
    ['active', 'verified', 'resolved', 'converted', 'sold', 'booked', 'available', 'completed'].includes(
      lower
    )
  ) {
    cls = 'text-[#15803D] font-semibold';
  } else if (
    ['pending', 'under review', 'awaiting info', 'upcoming', 'reserved', 'cold lead', 'open'].includes(
      lower
    )
  ) {
    cls = 'text-[#B45309] font-semibold';
  } else if (['expired', 'rejected', 'disabled'].includes(lower)) {
    cls = 'text-[#B91C1C] font-semibold';
  } else if (['dead lead', 'inactive', 'on hold'].includes(lower)) {
    cls = 'text-[#64748B] font-medium';
  }
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{value}</span>;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px] overscroll-contain animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`flex w-full ${maxWidth} max-h-[88dvh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl animate-modal-enter`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            {subtitle && (
              <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Interactive 14-day Trend Chart supporting Bar and Area Line modes with live hover tooltips.
 */
export function TrendBarChart({
  data,
  mode = 'bar',
}: {
  data: DailyTrendPoint[];
  mode?: 'bar' | 'area';
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(false);
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [data, mode]);

  const totalCount = data.reduce((sum, d) => sum + d.count, 0);
  const maxVal = Math.max(1, ...data.map((d) => d.count));
  const chartHeight = 160;
  const topPad = 20;
  const leftPad = 24;
  const rightPad = 24;
  const colStep = 44;
  const totalWidth = Math.max(560, leftPad + rightPad + (data.length - 1) * colStep + 26);
  const usableWidth = totalWidth - leftPad - rightPad;
  const step = data.length > 1 ? usableWidth / (data.length - 1) : 0;

  const coords = data.map((pt, i) => {
    const x = data.length > 1 ? leftPad + i * step : totalWidth / 2;
    const norm = pt.count / maxVal;
    const y = topPad + (1 - norm) * (chartHeight - topPad);
    return { x, y, pt, i };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${chartHeight} L ${coords[0].x} ${chartHeight} Z`
      : '';

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      {/* Live floating tooltip */}
      {hovered && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white shadow-lg transition-all duration-150"
          style={{
            left: `${Math.min(88, Math.max(12, (hovered.x / totalWidth) * 100))}%`,
          }}
        >
          <p className="font-medium text-slate-300">{hovered.pt.label}</p>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
            {hovered.pt.count} {hovered.pt.count === 1 ? 'client' : 'clients'}
          </p>
          {totalCount > 0 && (
            <p className="font-mono text-[10px] tabular-nums text-teal-300">
              {Math.round((hovered.pt.count / totalCount) * 100)}% of 14-day total
            </p>
          )}
        </div>
      )}

      <div className="w-full overflow-x-auto pt-3">
        <svg
          viewBox={`0 0 ${totalWidth} ${chartHeight + 34}`}
          className="h-52 w-full min-w-[460px] select-none"
          role="img"
          aria-label="14-day registration trend chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Flat solid area styling (zero gradients) */}

          {/* Gridlines */}
          {[0, 0.5, 1].map((frac) => {
            const y = topPad + (1 - frac) * (chartHeight - topPad);
            return (
              <g key={frac}>
                <line
                  x1={leftPad - 8}
                  y1={y}
                  x2={totalWidth - rightPad + 8}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                  strokeDasharray={frac === 0 ? undefined : '3 3'}
                />
                {(frac === 1 || (frac > 0 && maxVal > 1)) && (
                  <text
                    x={leftPad - 12}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[9px]"
                  >
                    {Math.round(maxVal * frac)}
                  </text>
                )}
              </g>
            );
          })}

          {mode === 'area' && (
            <>
              <path
                d={areaPath}
                fill="#0F5C4D"
                fillOpacity={0.12}
                style={{
                  opacity: mounted ? 1 : 0,
                  transition: 'opacity 360ms ease-out',
                }}
              />
              <path
                d={linePath}
                fill="none"
                stroke="#0F5C4D"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                style={{
                  opacity: mounted ? 1 : 0,
                  transition: 'opacity 320ms ease-out',
                }}
              />
            </>
          )}

          {/* Crosshair guide */}
          {hovered && (
            <line
              x1={hovered.x}
              y1={topPad - 4}
              x2={hovered.x}
              y2={chartHeight}
              stroke="#0F766E"
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.45}
            />
          )}

          {coords.map(({ x, y, pt, i }) => {
            const isHovered = hoveredIdx === i;
            const dimmed = hoveredIdx !== null && !isHovered;
            const barW = 22;
            const h = pt.count === 0 ? 4 : Math.max(10, chartHeight - y);
            const barY = chartHeight - h;

            return (
              <g
                key={pt.date}
                onMouseEnter={() => setHoveredIdx(i)}
                className="cursor-pointer"
              >
                {/* Invisible wide hit zone */}
                <rect
                  x={x - Math.max(16, step / 2)}
                  y={topPad - 8}
                  width={Math.max(32, step)}
                  height={chartHeight - topPad + 36}
                  fill="transparent"
                />

                {mode === 'bar' ? (
                  <>
                    <rect
                      x={x - barW / 2}
                      y={barY}
                      width={barW}
                      height={h}
                      rx={4}
                      fill={
                        isHovered
                          ? pt.count > 0
                            ? '#0284C7'
                            : '#94A3B8'
                          : pt.count > 0
                          ? '#0F766E'
                          : '#CBD5E1'
                      }
                      style={{
                        transformBox: 'fill-box',
                        transformOrigin: 'center bottom',
                        transform: mounted ? 'scaleY(1)' : 'scaleY(0.05)',
                        opacity: dimmed ? 0.45 : 1,
                        transition: `transform 420ms cubic-bezier(0.16, 1, 0.3, 1) ${i * 18}ms, opacity 150ms ease, fill 150ms ease`,
                      }}
                    />
                    {(pt.count > 0 || isHovered) && (
                      <text
                        x={x}
                        y={barY - 6}
                        textAnchor="middle"
                        className={`font-mono text-[10px] transition-opacity duration-150 ${
                          isHovered ? 'fill-[#0F766E] font-semibold' : 'fill-slate-600'
                        }`}
                        style={{ opacity: dimmed ? 0.35 : 1 }}
                      >
                        {pt.count}
                      </text>
                    )}
                  </>
                ) : (
                  <>
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 6 : pt.count > 0 ? 3.5 : 2.5}
                      fill={isHovered ? '#0284C7' : pt.count > 0 ? '#0F766E' : '#CBD5E1'}
                      stroke="#FFFFFF"
                      strokeWidth={isHovered ? 2.5 : 1.5}
                      style={{
                        transition: 'r 160ms ease, fill 160ms ease',
                        opacity: dimmed ? 0.55 : 1,
                      }}
                    />
                  </>
                )}

                {(i % 2 === 0 || i === data.length - 1 || isHovered) && (
                  <text
                    x={x}
                    y={chartHeight + 22}
                    textAnchor="middle"
                    className={`text-[10px] transition-colors duration-150 ${
                      isHovered ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                    }`}
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Interactive Horizontal Distribution Bars with animated grow-in, hover highlights, and click callback.
 */
export function HorizontalDistribution({
  items,
  onItemClick,
}: {
  items: Array<{ label: string; count: number; secondary?: string; color?: string }>;
  onItemClick?: (label: string) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  useEffect(() => {
    setMounted(false);
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [items]);

  const total = items.reduce((s, i) => s + i.count, 0);
  const max = Math.max(1, ...items.map((i) => i.count));

  const defaultPalette = ['#0F766E', '#1E3A5F', '#0284C7', '#15803D', '#334155', '#64748B'];

  return (
    <div className="space-y-2.5" onMouseLeave={() => setHoveredLabel(null)}>
      {items.map((item, idx) => {
        const widthPct = item.count === 0 ? 0 : Math.max(5, Math.round((item.count / max) * 100));
        const sharePct = total > 0 ? Math.round((item.count / total) * 100) : 0;
        const isHovered = hoveredLabel === item.label;
        const dimmed = hoveredLabel !== null && !isHovered;
        const barColor = item.color || defaultPalette[idx % defaultPalette.length];

        return (
          <div
            key={item.label}
            onMouseEnter={() => setHoveredLabel(item.label)}
            onClick={() => onItemClick?.(item.label)}
            className={`rounded-md px-2.5 py-2 transition-all duration-150 ${
              onItemClick ? 'cursor-pointer' : ''
            } ${isHovered ? 'bg-slate-50' : ''} ${dimmed ? 'opacity-65' : 'opacity-100'}`}
          >
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className={`font-medium transition-colors ${isHovered ? 'text-[#0F766E]' : 'text-slate-800'}`}>
                {item.label}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                <span className={isHovered ? 'font-semibold text-slate-900' : ''}>
                  {item.count}
                </span>
                <span className="text-slate-400"> ({sharePct}%)</span>
                {item.secondary ? ` · ${item.secondary}` : ''}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: mounted ? `${widthPct}%` : '0%',
                  backgroundColor: barColor,
                  filter: isHovered ? 'brightness(1.1)' : 'none',
                  transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                  transitionDelay: `${idx * 35}ms`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Interactive SVG Donut Chart for source splits and outcome ratios.
 */
export function DonutBreakdown({
  segments,
  centerLabel,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  const radius = 56;
  const stroke = 16;
  const circ = 2 * Math.PI * radius;

  let accum = 0;
  const computed = segments.map((seg) => {
    const frac = total > 0 ? seg.value / total : 0;
    const len = frac * circ;
    const offset = -accum * circ;
    accum += frac;
    return { ...seg, frac, len, offset };
  });

  const activeSeg = hoveredIdx !== null ? computed[hoveredIdx] : null;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 148 148" className="h-full w-full -rotate-90" onMouseLeave={() => setHoveredIdx(null)}>
          <circle
            cx={74}
            cy={74}
            r={radius}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth={stroke}
          />
          {total > 0 &&
            computed.map((seg, idx) => {
              const isHovered = hoveredIdx === idx;
              const dimmed = hoveredIdx !== null && !isHovered;
              return (
                <circle
                  key={seg.label}
                  cx={74}
                  cy={74}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHovered ? stroke + 4 : stroke}
                  strokeDasharray={`${Math.max(0, seg.len)} ${circ}`}
                  strokeDashoffset={seg.offset}
                  className="cursor-pointer transition-all duration-200"
                  style={{ opacity: dimmed ? 0.35 : 1 }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {activeSeg ? activeSeg.value : total}
          </p>
          <p className="max-w-[90px] truncate text-[11px] text-slate-500">
            {activeSeg ? `${activeSeg.label} (${Math.round(activeSeg.frac * 100)}%)` : centerLabel}
          </p>
        </div>
      </div>

      <div className="w-full space-y-2">
        {computed.map((seg, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                isHovered ? 'bg-slate-50' : ''
              }`}
            >
              <span className="flex items-center gap-2 font-medium text-slate-800">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                {seg.label}
              </span>
              <span className="font-mono tabular-nums text-slate-600">
                {seg.value} · {Math.round(seg.frac * 100)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <h4 className="text-base font-semibold text-slate-900">{title}</h4>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-all duration-150 hover:bg-[#115E59] hover:shadow-sm"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
