import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, fullNameSchema, type AccessDto, type MeResponse, type Role } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { haptic, requestPhone } from '../lib/telegram';
import { Button, Card, ErrorNote, cx } from '../components/ui';

/** Реєстрація: 1) номер телефону кнопкою Telegram; 2) ПІБ і посада; 3) чекати підтвердження. */
export function AccessGate({ me, onRefresh, refreshing }: { me: MeResponse; onRefresh: () => void; refreshing: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4 py-8">
      {me.access === 'none' && !me.phone && <PhoneStep onRefresh={onRefresh} refreshing={refreshing} />}
      {me.access === 'none' && me.phone && <RequestForm me={me} />}
      {me.access === 'pending' && (
        <Card className="space-y-3 text-center">
          <div className="text-5xl">⏳</div>
          <h1 className="text-xl font-semibold">Реєстрацію надіслано</h1>
          <div className="rounded-xl bg-bg p-3 text-left text-sm">
            <Row k="ПІБ" v={me.fullName ?? ''} />
            {me.role && me.role !== 'admin' && <Row k="Посада" v={ROLE_LABELS[me.role]} />}
            <Row k="Телефон" v={me.phone ?? ''} />
          </div>
          <p className="text-hint">
            {me.role === 'sk' ? 'Працівників СК підтверджує адміністратор.' : 'Підтвердить працівник відділу СК.'} Бот надішле
            повідомлення.
          </p>
          <Button variant="secondary" className="w-full" onClick={onRefresh} loading={refreshing}>
            Перевірити ще раз
          </Button>
        </Card>
      )}
      {me.access === 'rejected' && (
        <Card className="space-y-3 text-center">
          <div className="text-5xl">⛔</div>
          <h1 className="text-xl font-semibold">Реєстрацію відхилено</h1>
          <p className="text-hint">Якщо це помилка — зверніться до відділу СК.</p>
        </Card>
      )}
    </div>
  );
}

function PhoneStep({ onRefresh, refreshing }: { onRefresh: () => void; refreshing: boolean }) {
  const [state, setState] = useState<'idle' | 'waiting' | 'declined' | 'unsupported'>('idle');
  // поки бот отримує номер — перевіряємо кожні 2 с
  useEffect(() => {
    if (state !== 'waiting') return;
    const t = setInterval(onRefresh, 2000);
    const stop = setTimeout(() => clearInterval(t), 30_000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [state, onRefresh]);

  async function share() {
    const res = await requestPhone();
    if (res === null) return setState('unsupported');
    setState(res ? 'waiting' : 'declined');
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 text-center">
        <div className="text-5xl">📱</div>
        <h1 className="text-xl font-semibold">Реєстрація</h1>
        <p className="text-hint">
          Крок 1 з 2. Поділіться номером телефону — за ним працівник СК перевірить, що це ви. Telegram передасть номер саме цього
          акаунта.
        </p>
      </div>
      <Button size="lg" className="w-full" onClick={share} loading={state === 'waiting'}>
        📱 Поділитися номером
      </Button>
      {state === 'declined' && <ErrorNote>Без номера телефону зареєструватися не вийде.</ErrorNote>}
      {state === 'unsupported' && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
          Ваша версія Telegram не дає поділитися номером звідси. Закрийте журнал, у чаті з ботом натисніть /start → «📱 Поділитися
          номером», потім відкрийте журнал знову.
        </p>
      )}
      <Button variant="ghost" className="w-full" onClick={onRefresh} loading={refreshing && state !== 'waiting'}>
        Я вже поділився — перевірити
      </Button>
    </div>
  );
}

function RequestForm({ me }: { me: MeResponse }) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (body: { fullName: string; role: Role }) => api<AccessDto>('/access/request', { method: 'POST', body }),
    onSuccess: () => {
      haptic.success();
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => {
      haptic.error();
      setError(errorMessage(e));
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = fullNameSchema.safeParse(fullName);
    if (!name.success) return setError(name.error.issues[0]!.message);
    if (!role) return setError('Оберіть посаду');
    setError(null);
    send.mutate({ fullName: name.data, role });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2 text-center">
        <div className="text-5xl">🪪</div>
        <h1 className="text-xl font-semibold">Реєстрація</h1>
        <p className="text-hint">Крок 2 з 2. Номер отримано: {me.phone}</p>
      </div>
      <Card className="space-y-2">
        <label htmlFor="fullName" className="block text-sm text-hint">
          Прізвище, ім’я та по батькові
        </label>
        <input
          id="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          autoComplete="name"
          autoCapitalize="words"
          placeholder="Іваненко Петро Олегович"
          className="h-12 w-full rounded-xl border border-separator bg-card px-4 text-lg outline-none focus:border-accent"
        />
      </Card>
      <Card className="space-y-2">
        <span className="block text-sm text-hint">Посада</span>
        <div className="grid gap-2" role="radiogroup" aria-label="Посада">
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={role === r}
              onClick={() => setRole(r)}
              className={cx(
                'min-h-12 rounded-xl border px-4 py-2 text-left font-medium',
                role === r ? 'border-accent bg-accent text-accent-text' : 'border-separator bg-card',
              )}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" size="lg" className="w-full" loading={send.isPending}>
        Надіслати на підтвердження
      </Button>
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 py-0.5">
      <span className="text-hint">{k}</span>
      <b className="text-right">{v}</b>
    </div>
  );
}
