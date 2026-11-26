import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, fullNameSchema, type AccessDto, type MeResponse, type Role } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { confirmAsync, haptic } from '../lib/telegram';
import { Button, Card, ErrorNote, Spinner, cx } from '../components/ui';

export const accessQuery = {
  queryKey: ['access'],
  queryFn: () => api<AccessDto[]>('/access'),
  refetchInterval: 20_000,
};

/** СК: реєстрації ФО і ЮВ. Адмін: усі, зокрема СК. */
export function AccessPage({ me }: { me: MeResponse }) {
  const q = useQuery(accessQuery);
  if (q.isLoading)
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  if (q.isError) return <ErrorNote>{errorMessage(q.error)}</ErrorNote>;
  const items = q.data!;
  const pending = items.filter((a) => a.status === 'pending').sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const approved = (role: Role) => items.filter((a) => a.status === 'approved' && a.role === role);
  const rejected = items.filter((a) => a.status === 'rejected');
  const editableRoles: Role[] = me.isAdmin ? [...ROLES] : ['fo', 'legal'];

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-hint">Очікують підтвердження · {pending.length}</h2>
        {pending.length === 0 && <p className="rounded-2xl bg-card p-4 text-center text-hint shadow-sm">Нових реєстрацій немає</p>}
        {pending.map((a) => (
          <PendingCard key={a.id} a={a} roles={editableRoles} />
        ))}
      </section>
      {ROLES.map((r) => (
        <Group key={r} title={ROLE_LABELS[r]} items={approved(r)} action="rejected" roles={editableRoles} />
      ))}
      <Group title="Відхилені" items={rejected} action="approved" roles={editableRoles} />
    </div>
  );
}

function Group({ title, items, action, roles }: { title: string; items: AccessDto[]; action: 'approved' | 'rejected'; roles: Role[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-hint">
        {title} · {items.length}
      </h2>
      <div className="overflow-hidden rounded-2xl bg-card shadow-sm">
        {items.map((a) => (
          <Row key={a.id} a={a} action={action} roles={roles} />
        ))}
      </div>
    </section>
  );
}

function useAccessMutations(a: AccessDto) {
  const qc = useQueryClient();
  const done = () => {
    haptic.success();
    qc.invalidateQueries({ queryKey: ['access'] });
  };
  const decide = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') => api<AccessDto>(`/access/${a.id}/decision`, { method: 'POST', body: { decision } }),
    onSuccess: done,
    onError: () => qc.invalidateQueries({ queryKey: ['access'] }),
  });
  const update = useMutation({
    mutationFn: (body: { fullName?: string; role?: Role }) => api<AccessDto>(`/access/${a.id}`, { method: 'PATCH', body }),
    onSuccess: done,
  });
  return { decide, update };
}
type UpdateMutation = ReturnType<typeof useAccessMutations>['update'];

function Who({ a }: { a: AccessDto }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="font-semibold break-words">{a.fullName}</div>
      <div className="flex flex-wrap items-center gap-x-2 text-sm text-hint">
        <a href={`tel:${a.phone}`} className="font-medium text-accent">
          📞 {a.phone}
        </a>
        <span>· {ROLE_LABELS[a.role]}</span>
      </div>
      <div className="truncate text-xs text-hint">
        Telegram: {a.tgName}
        {a.tgUsername && ` (@${a.tgUsername})`}
        {a.decidedBy && ` · рішення: ${a.decidedBy}`}
      </div>
    </div>
  );
}

function EditForm({ a, roles, update, onClose }: { a: AccessDto; roles: Role[]; update: UpdateMutation; onClose: () => void }) {
  const [fullName, setFullName] = useState(a.fullName);
  const [role, setRole] = useState<Role>(a.role);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-2 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        const name = fullNameSchema.safeParse(fullName);
        if (!name.success) return setError(name.error.issues[0]!.message);
        setError(null);
        update.mutate({ fullName: name.data, role }, { onSuccess: onClose });
      }}
    >
      <input
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        aria-label="ПІБ"
        className="h-10 w-full rounded-lg border border-separator bg-card px-3 outline-none focus:border-accent"
      />
      <div className="grid grid-cols-3 gap-1.5">
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={cx('h-9 rounded-lg border text-xs font-medium', role === r ? 'border-accent bg-accent text-accent-text' : 'border-separator')}
          >
            {ROLE_LABELS[r].replace('Працівник ', '')}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={update.isPending}>
          Зберегти
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Скасувати
        </Button>
      </div>
      <ErrorNote>{error ?? (update.isError ? errorMessage(update.error) : null)}</ErrorNote>
    </form>
  );
}

function PendingCard({ a, roles }: { a: AccessDto; roles: Role[] }) {
  const { decide, update } = useAccessMutations(a);
  const [editing, setEditing] = useState(false);
  const canDecide = roles.includes(a.role);
  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <Who a={a} />
        <span className="shrink-0 text-xs text-hint">{fmtDateTime(a.requestedAt)}</span>
      </div>
      <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
        Перевірте, що номер {a.phone} належить цьому працівнику (можна подзвонити), і лише тоді підтверджуйте.
      </p>
      {canDecide ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="success" loading={decide.isPending && decide.variables === 'approved'} onClick={() => decide.mutate('approved')}>
              ✅ Підтвердити
            </Button>
            <Button variant="danger" loading={decide.isPending && decide.variables === 'rejected'} onClick={() => decide.mutate('rejected')}>
              ❌ Відхилити
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
            ✏️ Виправити ПІБ або посаду
          </Button>
        </>
      ) : (
        <p className="text-sm text-hint">Працівників СК підтверджує адміністратор.</p>
      )}
      {editing && <EditForm a={a} roles={roles} update={update} onClose={() => setEditing(false)} />}
      {decide.isError && <ErrorNote>{errorMessage(decide.error)}</ErrorNote>}
    </Card>
  );
}

function Row({ a, action, roles }: { a: AccessDto; action: 'approved' | 'rejected'; roles: Role[] }) {
  const { decide, update } = useAccessMutations(a);
  const [editing, setEditing] = useState(false);
  const canDecide = roles.includes(a.role);
  return (
    <div className="border-b border-separator px-4 py-2.5 last:border-b-0">
      <Who a={a} />
      {canDecide && (
        <div className="mt-1.5 flex items-center justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)} aria-label="Змінити ПІБ або посаду">
            ✏️
          </Button>
          <Button
            size="sm"
            variant={action === 'rejected' ? 'danger' : 'secondary'}
            loading={decide.isPending}
            onClick={async () => {
              if (action === 'rejected' && !(await confirmAsync(`Закрити доступ для «${a.fullName}»?`))) return;
              decide.mutate(action);
            }}
          >
            {action === 'rejected' ? 'Закрити доступ' : 'Підтвердити'}
          </Button>
        </div>
      )}
      {editing && <EditForm a={a} roles={roles} update={update} onClose={() => setEditing(false)} />}
      {decide.isError && <ErrorNote>{errorMessage(decide.error)}</ErrorNote>}
    </div>
  );
}
