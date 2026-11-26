import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { DOC_STATUSES, ROLE_SHORT, STATUS_LABELS, type DocListResponse, type DocStatus, type SummaryRow } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { plural } from '../lib/format';
import { haptic } from '../lib/telegram';
import { DocCard } from '../components/DocCard';
import { Button, ErrorNote, Spinner, cx } from '../components/ui';

const docsWord = (n: number) => `${n} ${plural(n, 'документ', 'документи', 'документів')}`;

/** Адмін: у кого скільки документів зараз. Клік — відкрити його документи. */
export function OverviewPage({ onPick }: { onPick: (holder: { tgUserId: number; name: string }) => void }) {
  const q = useQuery({ queryKey: ['summary'], queryFn: () => api<SummaryRow[]>('/docs/summary'), refetchInterval: 30_000 });
  const counts = useQuery({ queryKey: ['docs', ''], queryFn: () => api<DocListResponse>('/docs') });
  if (q.isLoading)
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  if (q.isError) return <ErrorNote>{errorMessage(q.error)}</ErrorNote>;
  const c = counts.data?.counts ?? {};
  const inWork = DOC_STATUSES.filter((s) => s !== 'legal').reduce((n, s) => n + (c[s] ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="У роботі" value={inWork} />
        <Stat label="Прийнято ЮВ (3 міс.)" value={c.legal ?? 0} />
        <Stat label="На доопрацюванні" value={(c.returned ?? 0) + (c.rework_to_fo ?? 0)} tone={(c.returned ?? 0) + (c.rework_to_fo ?? 0) > 0 ? 'bad' : undefined} />
        <Stat label="Чекають підтвердження" value={(c.to_sk ?? 0) + (c.to_fo ?? 0) + (c.to_legal ?? 0) + (c.rework_to_fo ?? 0)} />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-hint">У кого документи зараз</h2>
        {q.data!.length === 0 && <p className="rounded-2xl bg-card p-4 text-center text-hint shadow-sm">Документів ще немає</p>}
        {q.data!.length > 0 && (
          <div className="overflow-hidden rounded-2xl bg-card shadow-sm">
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 border-b border-separator px-4 py-2 text-xs text-hint">
              <span>Працівник</span>
              <span className="text-right">У руках</span>
              <span className="text-right">Чекають його</span>
            </div>
            {q.data!.map((p) => (
              <button
                key={p.tgUserId}
                type="button"
                onClick={() => onPick({ tgUserId: p.tgUserId, name: p.name })}
                className="grid w-full grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-separator px-4 py-2.5 text-left last:border-b-0"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-hint">
                    {p.role ? ROLE_SHORT[p.role] : ''}
                    {Object.entries(p.byStatus)
                      .map(([s, n]) => ` · ${STATUS_LABELS[s as DocStatus]}: ${n}`)
                      .join('')}
                  </span>
                </span>
                <span className="text-right font-semibold">{p.holding}</span>
                <span className={cx('text-right font-semibold', p.incoming > 0 && 'text-amber-700 dark:text-amber-300')}>{p.incoming}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'bad' }) {
  return (
    <div className="rounded-2xl bg-card p-3 shadow-sm">
      <div className="text-xs text-hint">{label}</div>
      <div className={cx('text-2xl font-bold', tone === 'bad' && 'text-red-700 dark:text-red-300')}>{value}</div>
    </div>
  );
}

/** Адмін: усі документи — фільтр статусу, пошук, працівник, CSV у Telegram. */
export function DocsPage({ holder, onClearHolder }: { holder: { tgUserId: number; name: string } | null; onClearHolder: () => void }) {
  const [status, setStatus] = useState<DocStatus | ''>('');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search.trim()) params.set('q', search.trim());
  if (holder) params.set('holder', String(holder.tgUserId));
  const q = useQuery({
    queryKey: ['docs', params.toString()],
    queryFn: () => api<DocListResponse>(`/docs?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const exportCsv = useMutation({
    mutationFn: () => api<{ count: number }>('/docs/export', { method: 'POST', body: Object.fromEntries(params) }),
    onSuccess: (r) => {
      haptic.success();
      setToast(`Файл (${docsWord(r.count)}) надіслано вам у чат з ботом`);
      setTimeout(() => setToast(null), 4000);
    },
    onError: (e) => setToast(errorMessage(e)),
  });
  const counts = q.data?.counts ?? {};

  return (
    <div className="space-y-3">
      {holder && (
        <div className="flex items-center justify-between rounded-xl bg-accent/10 px-3 py-2 text-sm text-accent">
          <span>Працівник: {holder.name}</span>
          <button type="button" onClick={onClearHolder}>
            ✕
          </button>
        </div>
      )}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 Пошук за номером або контрагентом"
        className="h-11 w-full rounded-xl border border-separator bg-card px-4 outline-none focus:border-accent"
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip active={status === ''} onClick={() => setStatus('')}>
          Усі
        </Chip>
        {DOC_STATUSES.map((s) => (
          <Chip key={s} active={status === s} onClick={() => setStatus(s)}>
            {STATUS_LABELS[s]} {counts[s] ?? 0}
          </Chip>
        ))}
      </div>
      <div className="flex items-center justify-between text-sm text-hint">
        <span>{q.data ? docsWord(q.data.items.length) : ''}</span>
        <Button size="sm" variant="ghost" onClick={() => exportCsv.mutate()} loading={exportCsv.isPending} disabled={!q.data?.items.length}>
          📤 Звіт у Telegram
        </Button>
      </div>
      {toast && <p className="rounded-xl bg-accent/10 px-3 py-2 text-sm text-accent">{toast}</p>}
      {q.isLoading && (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      )}
      {q.isError && <ErrorNote>{errorMessage(q.error)}</ErrorNote>}
      {q.data && !q.data.items.length && <p className="py-12 text-center text-hint">Документів не знайдено</p>}
      <div className={cx('space-y-3', q.isFetching && q.isPlaceholderData && 'opacity-60')}>
        {q.data?.items.map((d) => (
          <DocCard key={d.id} d={d} showSk />
        ))}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('h-8 shrink-0 rounded-full px-3 text-sm font-medium whitespace-nowrap', active ? 'bg-accent text-accent-text' : 'bg-card text-text shadow-sm')}
    >
      {children}
    </button>
  );
}
