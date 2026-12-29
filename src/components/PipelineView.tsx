import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, GripVertical } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import { PIPELINE_STAGES, type ClientRecord, type PipelineStage } from '../types';
import { formatCurrencyINR, Modal, StatusText } from './SharedUI';

interface PipelineViewProps {
  onOpenClient: (id: string) => void;
  onDataChanged: () => void;
  refreshSignal: number;
}

const QUICK_REASONS: Record<PipelineStage, string[]> = {
  Lead: ['Re-opened as fresh lead', 'Pending initial qualification'],
  Interested: ['Buyer expressed interest', 'Brochure & pricing requested'],
  'Site Visit': ['Gallery / site visit completed', 'Site visit scheduled'],
  Offer: ['Formal quote shared', 'Price negotiation underway'],
  Booked: ['Booking token received', 'Unit allotment confirmed'],
  Sold: ['Registry / sale completed', 'Final payment settled'],
};

const STAGE_THEME: Record<
  PipelineStage,
  { borderTop: string; headerBg: string; dot: string; countColor: string }
> = {
  Lead: {
    borderTop: 'border-t-[#1E3A5F]',
    headerBg: 'bg-[#F3F6FA]',
    dot: 'bg-[#1E3A5F]',
    countColor: 'text-[#1E3A5F]',
  },
  Interested: {
    borderTop: 'border-t-[#3B4C73]',
    headerBg: 'bg-[#F4F5F9]',
    dot: 'bg-[#3B4C73]',
    countColor: 'text-[#3B4C73]',
  },
  'Site Visit': {
    borderTop: 'border-t-[#0E6B74]',
    headerBg: 'bg-[#F1F7F8]',
    dot: 'bg-[#0E6B74]',
    countColor: 'text-[#0E6B74]',
  },
  Offer: {
    borderTop: 'border-t-[#0284C7]',
    headerBg: 'bg-sky-50/60',
    dot: 'bg-[#0284C7]',
    countColor: 'text-[#0369A1]',
  },
  Booked: {
    borderTop: 'border-t-[#15803D]',
    headerBg: 'bg-[#F1F8F3]',
    dot: 'bg-[#15803D]',
    countColor: 'text-[#15803D]',
  },
  Sold: {
    borderTop: 'border-t-[#0F5C4D]',
    headerBg: 'bg-[#EFF6F4]',
    dot: 'bg-[#0F5C4D]',
    countColor: 'text-[#0F5C4D]',
  },
};

export function PipelineView({
  onOpenClient,
  onDataChanged,
  refreshSignal,
}: PipelineViewProps) {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [moveTarget, setMoveTarget] = useState<ClientRecord | null>(null);
  const [nextStage, setNextStage] = useState<PipelineStage>('Interested');
  const [reason, setReason] = useState('');
  const [bookingVal, setBookingVal] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Drag & drop state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<PipelineStage | null>(null);
  const dragClientRef = useRef<ClientRecord | null>(null);
  const boardScrollRef = useRef<HTMLDivElement | null>(null);

  async function load() {
    try {
      const res = await api.listClients();
      setClients(res.clients);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load pipeline.');
    }
  }

  useEffect(() => {
    load();
  }, [refreshSignal]);

  function openMoveModal(client: ClientRecord, targetStage: PipelineStage) {
    setMoveTarget(client);
    setNextStage(targetStage);
    setBookingVal(String(client.bookingValue || 0));
    setReason('');
  }

  function clearDragState() {
    setDraggingId(null);
    setDragOverStage(null);
    dragClientRef.current = null;
  }

  function handleBoardDragOver(e: React.DragEvent<HTMLDivElement>) {
    if (!draggingId || !boardScrollRef.current) return;
    const container = boardScrollRef.current;
    const rect = container.getBoundingClientRect();
    const edgeThreshold = 72;
    if (e.clientX < rect.left + edgeThreshold) {
      container.scrollLeft -= 14;
    } else if (e.clientX > rect.right - edgeThreshold) {
      container.scrollLeft += 14;
    }
  }

  function handleCardDragStart(e: React.DragEvent<HTMLDivElement>, client: ClientRecord) {
    dragClientRef.current = client;
    setDraggingId(client.id);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', client.id);
    } catch {
      // fallback uses dragClientRef
    }
  }

  function handleColumnDragOver(e: React.DragEvent<HTMLDivElement>, stage: PipelineStage) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const current = dragClientRef.current;
    if (current && current.pipelineStage === stage) {
      if (dragOverStage !== null) setDragOverStage(null);
      return;
    }
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  }

  function handleColumnDragLeave(e: React.DragEvent<HTMLDivElement>, stage: PipelineStage) {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    if (dragOverStage === stage) {
      setDragOverStage(null);
    }
  }

  function handleColumnDrop(e: React.DragEvent<HTMLDivElement>, targetStage: PipelineStage) {
    e.preventDefault();
    const transferredId = e.dataTransfer.getData('text/plain');
    const client =
      dragClientRef.current || clients.find((c) => c.id === transferredId) || null;
    clearDragState();

    if (!client || client.pipelineStage === targetStage) return;
    openMoveModal(client, targetStage);
  }

  async function handleMove(e: React.FormEvent) {
    e.preventDefault();
    if (!moveTarget) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) return;

    setSaving(true);
    const fromStage = moveTarget.pipelineStage;
    const movedLabel = `${moveTarget.recordNumber} (${moveTarget.name})`;
    try {
      await api.changeClientStage(
        moveTarget.id,
        nextStage,
        trimmedReason,
        Number(bookingVal) || 0
      );
      setMoveTarget(null);
      setReason('');
      toast.success(`Moved ${movedLabel} from ${fromStage} to ${nextStage}.`);
      await load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to move stage.');
    } finally {
      setSaving(false);
    }
  }

  const totalPipelineValue = clients.reduce((sum, c) => sum + (c.bookingValue || 0), 0);
  const draggingClient = draggingId
    ? clients.find((c) => c.id === draggingId) || dragClientRef.current
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">Sales Pipeline</h2>
          <p className="mt-1 text-sm text-slate-600">
            Drag and drop client cards across stages to progress deals. Every stage move logs an administrative reason.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
          <span>
            <strong className="font-mono text-slate-900 tabular-nums">{clients.length}</strong> deals
          </span>
          <span>·</span>
          <span>
            Pipeline value:{' '}
            <strong className="font-mono text-[#15803D] tabular-nums">
              {formatCurrencyINR(totalPipelineValue)}
            </strong>
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}


      <div
        ref={boardScrollRef}
        onDragOver={handleBoardDragOver}
        className="overflow-x-auto pb-4 overscroll-x-contain"
      >
        <div className="grid min-w-[1140px] grid-cols-6 items-start gap-4">
          {PIPELINE_STAGES.map((stage) => {
            const items = clients.filter((c) => c.pipelineStage === stage);
            const totalValue = items.reduce((s, c) => s + (c.bookingValue || 0), 0);
            const isDropTarget = dragOverStage === stage;
            const isSameAsSource = Boolean(draggingClient && draggingClient.pipelineStage === stage);

            return (
              <div
                key={stage}
                onDragOver={(e) => handleColumnDragOver(e, stage)}
                onDragLeave={(e) => handleColumnDragLeave(e, stage)}
                onDrop={(e) => handleColumnDrop(e, stage)}
                className={`flex flex-col rounded-xl border transition-all duration-150 ${
                  isDropTarget
                    ? 'border-[#0F766E] bg-teal-50/55 ring-2 ring-[#0F766E]/20 shadow-md'
                    : draggingClient && !isSameAsSource
                    ? 'border-dashed border-slate-300 bg-slate-50/80'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div
                  className={`flex min-h-[64px] shrink-0 flex-col justify-center rounded-t-xl border-b border-t-[3px] ${STAGE_THEME[stage].borderTop} px-4 py-3 transition-colors ${
                    isDropTarget
                      ? 'border-b-teal-200 bg-teal-50/90'
                      : `border-b-slate-200 ${STAGE_THEME[stage].headerBg}`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${STAGE_THEME[stage].dot}`} />
                      <h3 className="text-sm font-semibold text-slate-900">{stage}</h3>
                    </div>
                    <span className={`font-mono text-xs font-semibold tabular-nums ${STAGE_THEME[stage].countColor}`}>
                      {items.length}
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                      totalValue > 0 ? 'text-[#15803D]' : 'text-slate-400'
                    }`}
                  >
                    {totalValue > 0 ? formatCurrencyINR(totalValue) : '—'}
                  </p>
                </div>

                <div className="max-h-[calc(100dvh-280px)] min-h-[200px] flex-1 space-y-2.5 overflow-y-auto overscroll-x-contain p-2.5">
                  {isDropTarget && (
                    <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-[#0F766E]/60 bg-white/80 px-3 py-2.5 text-xs font-medium text-[#0F766E] animate-fade-in">
                      Drop to move to {stage}
                    </div>
                  )}

                  {items.length === 0 ? (
                    <div
                      className={`flex h-28 items-center justify-center rounded-lg border border-dashed px-2 text-center text-xs transition-colors ${
                        isDropTarget
                          ? 'border-transparent text-transparent hidden'
                          : 'border-slate-200 text-slate-400'
                      }`}
                    >
                      {draggingClient ? 'Drop card here' : 'No deals in stage'}
                    </div>
                  ) : (
                    items.map((c) => {
                      const isDraggingThis = draggingId === c.id;
                      return (
                        <div
                          key={c.id}
                          draggable
                          onDragStart={(e) => handleCardDragStart(e, c)}
                          onDragEnd={clearDragState}
                          className={`group cursor-grab rounded-lg border bg-white p-3 space-y-1.5 select-none transition-all duration-150 active:cursor-grabbing ${
                            isDraggingThis
                              ? 'scale-[0.98] border-dashed border-[#0F766E]/60 opacity-45 shadow-none ring-2 ring-[#0F766E]/25'
                              : 'border-slate-200 hover:-translate-y-0.5 hover:border-[#0F766E]/45 hover:shadow-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <div className="flex items-center gap-1 min-w-0">
                              <GripVertical
                                className="h-3.5 w-3.5 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500"
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenClient(c.id);
                                }}
                                className="font-mono text-slate-500 hover:text-[#0F766E] hover:underline"
                              >
                                {c.recordNumber}
                              </button>
                            </div>
                            <StatusText value={c.status} />
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenClient(c.id)}
                            className="block w-full truncate text-left text-sm font-medium text-slate-900 hover:text-[#0F766E]"
                          >
                            {c.name}
                          </button>

                          <p className="truncate text-xs text-slate-500">
                            {c.projectName || c.city}
                          </p>

                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate">
                              {c.ownerName} · {c.source}
                            </span>
                            {c.bookingValue > 0 && (
                              <span className="shrink-0 font-mono text-[10px] font-medium text-[#15803D] tabular-nums">
                                {formatCurrencyINR(c.bookingValue)}
                              </span>
                            )}
                          </div>

                          <div className="pt-0.5">
                            <button
                              type="button"
                              onClick={() => openMoveModal(c, stage)}
                              className="text-xs font-medium text-[#0F766E] hover:underline"
                            >
                              Move Stage
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={Boolean(moveTarget)}
        title="Confirm Stage Move"
        subtitle={
          moveTarget
            ? `${moveTarget.recordNumber} · ${moveTarget.name}`
            : undefined
        }
        onClose={() => {
          if (!saving) setMoveTarget(null);
        }}
      >
        <form onSubmit={handleMove} className="space-y-4">
          {moveTarget && (
            <div className="flex items-center justify-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">{moveTarget.pipelineStage}</span>
              <ArrowRight className="h-4 w-4 text-[#0F766E]" />
              <span className="font-semibold text-[#0F766E]">{nextStage}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">New Stage</label>
            <select
              value={nextStage}
              onChange={(e) => setNextStage(e.target.value as PipelineStage)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            >
              {PIPELINE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Booking Value (INR, optional)
            </label>
            <input
              type="number"
              min={0}
              value={bookingVal}
              onChange={(e) => setBookingVal(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Reason for Stage Move (required for audit log)
            </label>
            <input
              type="text"
              required
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Token received on unit T1-1201"
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(QUICK_REASONS[nextStage] || []).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-[#0F766E]/40 hover:bg-teal-50 hover:text-[#0F766E]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setMoveTarget(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !reason.trim()}
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Update Stage'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

