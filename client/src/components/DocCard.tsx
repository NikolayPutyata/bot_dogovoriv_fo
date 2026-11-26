import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ROLE_SHORT, STATUS_LABELS, docTitle, type DocDto, type HistoryEvent } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { Card, ErrorNote, Spinner, StatusBadge, cx } from './ui';

interface Props {
  d: DocDto;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  /** Показати, як документ пройшов СК (для ЮВ — обов'язково). */
  showSk?: boolean;
  children?: ReactNode;
}

export function DocCard({ d, selectable, selected, onToggle, showSk, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Card className={cx('space-y-2 transition', selected && 'ring-2 ring-accent', selectable && 'cursor-pointer')}>
      <div
        className="flex items-start gap-3"
        onClick={selectable ? onToggle : undefined}
        role={selectable ? 'checkbox' : undefined}
        aria-checked={selectable ? !!selected : undefined}
      >
        {selectable && (
          <span
            className={cx(
              'mt-1 flex size-6 shrink-0 items-center justify-center rounded-md border-2 text-sm',
              selected ? 'border-accent bg-accent text-accent-text' : 'border-hint',
            )}
            aria-hidden
          >
            {selected ? '✓' : ''}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 text-xs text-hint">
              №{d.seq} · здано {fmtDateTime(d.createdAt)}
              {d.createdBy && ` · ${d.createdBy.name}`}
            </div>
            <StatusBadge status={d.status} />
          </div>
          <div className="text-lg leading-snug font-bold break-words">{docTitle(d)}</div>
          <div className="text-sm leading-snug font-medium break-words">{d.counterparty}</div>
        </div>
      </div>

      <div className="space-y-1 text-xs">
        {d.pending && (
          <Line tone="amber">
            📤 {d.pending.fromName} → {d.pending.toName} · {fmtDateTime(d.pending.at)}
          </Line>
        )}
        {!d.pending && d.holder && d.status !== 'legal' && (
          <Line>
            У кого: {d.holder.name} ({ROLE_SHORT[d.holder.role]})
          </Line>
        )}
        {(showSk || d.status === 'legal' || d.status === 'to_legal') && (
          <div className="rounded-lg bg-bg px-2.5 py-1.5">
            <Line>{d.sk ? `СК прийняв: ${d.sk.name} · ${fmtDateTime(d.sk.acceptedAt)}` : 'СК ще не приймав'}</Line>
            <Line tone={d.processed ? 'good' : 'bad'}>
              {d.processed ? `✅ Оброблено в CRM: ${d.processed.name} · ${fmtDateTime(d.processed.at)}` : '⚠️ В CRM не оброблено'}
            </Line>
          </div>
        )}
        {d.legalBy && d.status === 'legal' && (
          <Line>
            ⚖️ Прийнято ЮВ: {d.legalBy.name} · {fmtDateTime(d.legalBy.acceptedAt)}
          </Line>
        )}
        {d.lastReturn && (d.status === 'returned' || d.status === 'rework_to_fo') && (
          <div className="rounded-lg bg-red-500/10 px-2.5 py-1.5 text-red-800 dark:text-red-200">
            <div className="font-medium">
              ↩️ {d.lastReturn.reason} ({d.lastReturn.by}, {ROLE_SHORT[d.lastReturn.role]})
            </div>
            {d.lastReturn.comment && <div>{d.lastReturn.comment}</div>}
          </div>
        )}
      </div>

      {children}

      <button type="button" className="text-xs text-accent" onClick={() => setOpen((v) => !v)}>
        {open ? '▴ Сховати історію' : '▾ Історія документа'}
      </button>
      {open && <History id={d.id} />}
    </Card>
  );
}

function Line({ children, tone }: { children: ReactNode; tone?: 'amber' | 'good' | 'bad' }) {
  return (
    <div
      className={cx(
        tone === 'amber' && 'font-medium text-amber-700 dark:text-amber-300',
        tone === 'good' && 'font-medium text-emerald-700 dark:text-emerald-300',
        tone === 'bad' && 'font-medium text-red-700 dark:text-red-300',
        !tone && 'text-hint',
      )}
    >
      {children}
    </div>
  );
}

const ACTION: Record<HistoryEvent['action'], string> = {
  created: '🆕 Здав',
  sent: '📤 Передав',
  accepted: '✅ Прийняв',
  rejected: '❌ Відхилив',
  cancelled: '🚫 Скасував передачу',
  processed: '🗂 Оброблено в CRM',
  rework: '↩️ Повернув на доопрацювання',
};

function History({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['history', id],
    queryFn: () => api<{ events: HistoryEvent[] }>(`/docs/${id}/history`),
  });
  if (q.isLoading) return <Spinner className="size-4" />;
  if (q.isError) return <ErrorNote>{errorMessage(q.error)}</ErrorNote>;
  return (
    <ol className="space-y-1.5 border-l-2 border-separator pl-3 text-xs">
      {q.data!.events.map((e, i) => (
        <li key={i}>
          <div>
            <b>{ACTION[e.action]}</b> · {e.by.name}
            {e.by.role !== 'admin' && ` (${ROLE_SHORT[e.by.role]})`}
            {e.to && ` → ${e.to.name}`}
          </div>
          <div className="text-hint">
            {fmtDateTime(e.at)}
            {e.status && e.action !== 'created' && ` · ${STATUS_LABELS[e.status]}`}
          </div>
          {e.reason && (
            <div className="text-red-700 dark:text-red-300">
              {e.reason}
              {e.comment && ` — ${e.comment}`}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
