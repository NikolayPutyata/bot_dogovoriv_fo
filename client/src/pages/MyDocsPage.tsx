import { useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LEGAL_REASONS, SK_REASONS, docTitle, type DocDto, type MeResponse, type MyDocsResponse, type ReasonMap, type Role } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { plural } from '../lib/format';
import { confirmAsync, haptic } from '../lib/telegram';
import { ActionSheet, type ActionValue } from '../components/ActionSheet';
import { DocCard } from '../components/DocCard';
import { SelectionBar } from '../components/SelectionBar';
import { Button, ErrorNote, Spinner, cx } from '../components/ui';

const docsWord = (n: number) => `${n} ${plural(n, 'документ', 'документи', 'документів')}`;

type Source = 'incoming' | 'holding' | 'outgoing';
type ActionKind = 'accept' | 'reject' | 'notReceived' | 'processed' | 'transfer' | 'rework' | 'cancel';

interface Action {
  kind: ActionKind;
  label: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  /** Вікно: кому передати / причина. */
  pickRole?: Role;
  reasons?: ReasonMap;
  sheetTitle?: string;
}

interface Group {
  key: string;
  source: Source;
  status?: DocDto['status'];
  title: string;
  hint?: string;
  showSk?: boolean;
  actions: Action[];
}

const accept: Action = { kind: 'accept', label: '✅ Прийняти', variant: 'success' };
const GROUPS: Record<Role, Group[]> = {
  fo: [
    {
      key: 'in-to_fo',
      source: 'incoming',
      status: 'to_fo',
      title: '📥 СК передає вам — підтвердіть',
      hint: 'Отримали папери — «Отримав». Не отримали — «Не отримав», документ повернеться в СК.',
      actions: [
        { kind: 'accept', label: '✅ Отримав', variant: 'success' },
        { kind: 'notReceived', label: '❌ Не отримав', variant: 'danger' },
      ],
    },
    {
      key: 'in-rework',
      source: 'incoming',
      status: 'rework_to_fo',
      title: '↩️ ЮВ повертає на доопрацювання — заберіть',
      actions: [
        { kind: 'accept', label: '✅ Забрав', variant: 'success' },
        { kind: 'notReceived', label: '❌ Не отримав', variant: 'danger' },
      ],
    },
    {
      key: 'returned',
      source: 'holding',
      status: 'returned',
      title: '🔁 На доопрацюванні — поверніть у СК',
      actions: [{ kind: 'transfer', label: '🔁 Повернути в СК', pickRole: 'sk', sheetTitle: 'Повернути в СК' }],
    },
    {
      key: 'at_fo',
      source: 'holding',
      status: 'at_fo',
      title: '🧾 У вас — передайте в ЮВ',
      showSk: true,
      actions: [{ kind: 'transfer', label: '📤 Передати в ЮВ', pickRole: 'legal', sheetTitle: 'Передати в ЮВ' }],
    },
    { key: 'out', source: 'outgoing', title: '📤 Передані вами — чекають підтвердження', actions: [{ kind: 'cancel', label: '🚫 Скасувати передачу', variant: 'secondary' }] },
  ],
  sk: [
    {
      key: 'in-to_sk',
      source: 'incoming',
      status: 'to_sk',
      title: '📥 Вам здають — звірте оригінали',
      actions: [accept, { kind: 'reject', label: '❌ Відхилити', variant: 'danger', reasons: SK_REASONS, sheetTitle: 'Відхилити прийом' }],
    },
    {
      key: 'at_sk',
      source: 'holding',
      status: 'at_sk',
      title: '🗂 Прийняті — внесіть дані в CRM',
      hint: 'Коли внесли дані — позначте «Оброблено в CRM».',
      actions: [{ kind: 'processed', label: '🗂 Оброблено в CRM' }],
    },
    {
      key: 'sk_done',
      source: 'holding',
      status: 'sk_done',
      title: '✅ Оброблено — передайте працівнику ФО',
      actions: [{ kind: 'transfer', label: '📤 Передати ФО', pickRole: 'fo', sheetTitle: 'Передати працівнику ФО' }],
    },
    { key: 'out', source: 'outgoing', title: '📤 Передані вами — чекають підтвердження', actions: [{ kind: 'cancel', label: '🚫 Скасувати передачу', variant: 'secondary' }] },
  ],
  legal: [
    {
      key: 'in-to_legal',
      source: 'incoming',
      status: 'to_legal',
      title: '📥 Документи для ЮВ — звірте оригінали й CRM',
      showSk: true,
      actions: [accept, { kind: 'reject', label: '❌ Відхилити', variant: 'danger', reasons: LEGAL_REASONS, sheetTitle: 'Відхилити отримання' }],
    },
    {
      key: 'legal',
      source: 'holding',
      status: 'legal',
      title: '⚖️ Прийняті ЮВ',
      hint: 'Знайшли проблему в CRM — поверніть на доопрацювання (усі або вибрані). Зберігаються 3 місяці.',
      showSk: true,
      actions: [
        { kind: 'rework', label: '↩️ На доопрацювання', variant: 'danger', pickRole: 'fo', reasons: LEGAL_REASONS, sheetTitle: 'Повернути на доопрацювання' },
      ],
    },
    { key: 'out', source: 'outgoing', title: '📤 Повернуті вами — чекають підтвердження ФО', actions: [{ kind: 'cancel', label: '🚫 Скасувати повернення', variant: 'secondary' }] },
  ],
};

/** Хто підставляється в «Кому» за замовчуванням. */
const defaultRecipient = (d: DocDto, action: Action) => {
  if (action.pickRole === 'sk') return d.sk?.tgUserId; // той, хто обробляв
  if (action.pickRole === 'fo') return d.lastFo?.tgUserId ?? d.createdBy?.tgUserId;
  return undefined;
};

export function MyDocsPage({ me }: { me: MeResponse }) {
  const qc = useQueryClient();
  const role = me.role as Role;
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<{ group: string; ids: Set<string> }>({ group: '', ids: new Set() });
  const [sheet, setSheet] = useState<Action | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['my'],
    queryFn: () => api<MyDocsResponse>('/docs/my'),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });

  const needle = search.trim().toLocaleLowerCase('uk-UA');
  const match = (d: DocDto) =>
    !needle || `${docTitle(d)} ${d.counterparty}`.toLocaleLowerCase('uk-UA').includes(needle);

  const groups = useMemo(() => {
    if (!q.data) return [];
    return GROUPS[role]
      .map((g) => ({ g, docs: q.data[g.source].filter((d) => (!g.status || d.status === g.status) && match(d)) }))
      .filter((x) => x.docs.length);
  }, [q.data, role, needle]); // match залежить лише від needle

  const active = groups.find((x) => x.g.key === sel.group);
  const ids = active ? [...sel.ids].filter((id) => active.docs.some((d) => d.id === id)) : [];
  const selectedDocs = active ? active.docs.filter((d) => ids.includes(d.id)) : [];
  const clear = () => setSel({ group: '', ids: new Set() });
  const toggle = (group: string, id: string) =>
    setSel((prev) => {
      const next = new Set(prev.group === group ? prev.ids : []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { group, ids: next };
    });
  const selectAll = (group: string, docs: DocDto[]) => setSel({ group, ids: new Set(docs.map((d) => d.id)) });

  const run = useMutation({
    mutationFn: async ({ action, value }: { action: Action; value?: ActionValue }) => {
      const body = { ids, ...value };
      const path = {
        accept: '/docs/accept',
        reject: '/docs/reject',
        notReceived: '/docs/reject',
        processed: '/docs/processed',
        transfer: '/docs/transfer',
        rework: '/docs/transfer',
        cancel: '/docs/cancel',
      }[action.kind];
      return api<Record<string, number>>(path, { method: 'POST', body });
    },
    onSuccess: (_r, { action }) => {
      haptic.success();
      const done: Record<ActionKind, string> = {
        accept: 'Прийнято',
        reject: 'Відхилено',
        notReceived: 'Позначено «не отримав»',
        processed: 'Позначено «Оброблено в CRM»',
        transfer: 'Передано, чекає підтвердження',
        rework: 'Повернуто на доопрацювання',
        cancel: 'Передачу скасовано',
      };
      setToast(`${done[action.kind]}: ${docsWord(ids.length)}`);
      setTimeout(() => setToast(null), 5000);
      setSheet(null);
      clear();
    },
    onError: () => haptic.error(),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['my'] });
      qc.invalidateQueries({ queryKey: ['history'] });
    },
  });

  async function start(action: Action) {
    if (action.pickRole || action.reasons) return setSheet(action);
    if (action.kind === 'cancel' && !(await confirmAsync(`Скасувати передачу: ${docsWord(ids.length)}?`))) return;
    if (action.kind === 'notReceived' && !(await confirmAsync(`Позначити «не отримав»: ${docsWord(ids.length)}?`))) return;
    run.mutate({ action });
  }

  if (q.isLoading)
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  if (q.isError) return <ErrorNote>{errorMessage(q.error)}</ErrorNote>;
  const total = q.data!.incoming.length + q.data!.holding.length + q.data!.outgoing.length;

  return (
    <div className={cx('space-y-4', ids.length > 0 && 'pb-32')}>
      {total > 5 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 Пошук за номером або контрагентом"
          className="h-11 w-full rounded-xl border border-separator bg-card px-4 outline-none focus:border-accent"
        />
      )}
      {toast && <p className="rounded-xl bg-accent/10 px-3 py-2 text-sm text-accent">{toast}</p>}
      {run.isError && !sheet && <ErrorNote>{errorMessage(run.error)}</ErrorNote>}
      {total === 0 && <p className="rounded-2xl bg-card p-6 text-center text-hint shadow-sm">Зараз у вас немає документів</p>}

      {groups.map(({ g, docs }) => (
        <section key={g.key} className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-hint">
              {g.title} · {docs.length}
            </h2>
            <button
              type="button"
              className="shrink-0 text-sm text-accent"
              onClick={() => (sel.group === g.key && ids.length === docs.length ? clear() : selectAll(g.key, docs))}
            >
              {sel.group === g.key && ids.length === docs.length ? 'Зняти всі' : 'Вибрати всі'}
            </button>
          </div>
          {g.hint && <p className="text-xs text-hint">{g.hint}</p>}
          {docs.map((d) => (
            <DocCard
              key={d.id}
              d={d}
              showSk={g.showSk}
              selectable
              selected={sel.group === g.key && sel.ids.has(d.id)}
              onToggle={() => toggle(g.key, d.id)}
            />
          ))}
        </section>
      ))}

      {active && (
        <SelectionBar count={ids.length} onClear={clear}>
          {active.g.actions.map((a) => (
            <Button key={a.kind} className="flex-1" variant={a.variant ?? 'primary'} loading={run.isPending && run.variables?.action === a} onClick={() => start(a)}>
              {a.label}
            </Button>
          ))}
        </SelectionBar>
      )}

      {sheet && (
        <ActionSheet
          title={sheet.sheetTitle ?? sheet.label}
          subtitle={`${docsWord(ids.length)}: ${selectedDocs.slice(0, 3).map(docTitle).join(', ')}${selectedDocs.length > 3 ? '…' : ''}`}
          pickRole={sheet.pickRole}
          defaultTgId={selectedDocs[0] ? defaultRecipient(selectedDocs[0], sheet) : undefined}
          reasons={sheet.reasons}
          confirmLabel={sheet.label.replace(/^\S+\s/, '')}
          danger={sheet.variant === 'danger'}
          loading={run.isPending}
          error={run.error}
          onClose={() => {
            setSheet(null);
            run.reset();
          }}
          onConfirm={(value) => run.mutate({ action: sheet, value })}
        />
      )}
    </div>
  );
}
