import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CLIENT_NAME_MAX_LENGTH,
  CONTRACT_MAX_LENGTH,
  DOC_TYPES,
  clientNameSchema,
  contractNumberSchema,
  docTitle,
  normalizeContractNumber,
  type CreateDocResponse,
  type DocType,
  type PersonDto,
} from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { haptic } from '../lib/telegram';
import { Button, Card, ErrorNote, Segmented, Spinner, cx } from '../components/ui';

const SK_KEY = 'last-sk';

/** ФО здає оригінал працівнику СК. */
export function SubmitPage() {
  const qc = useQueryClient();
  const sk = useQuery({ queryKey: ['people', 'sk'], queryFn: () => api<PersonDto[]>('/people?role=sk') });
  const [type, setType] = useState<DocType>('contract');
  const [number, setNumber] = useState('');
  const [duNumber, setDuNumber] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [skTgId, setSkTgId] = useState<number | null>(() => {
    try {
      return Number(localStorage.getItem(SK_KEY)) || null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<CreateDocResponse | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);

  const submit = useMutation({
    mutationFn: (body: object) => api<CreateDocResponse>('/docs', { method: 'POST', body }),
    onSuccess: (res) => {
      haptic.success();
      setDone(res);
      try {
        localStorage.setItem(SK_KEY, String(skTgId));
      } catch {
        /* ignore */
      }
      qc.invalidateQueries({ queryKey: ['my'] });
    },
    onError: (e) => {
      haptic.error();
      setError(errorMessage(e));
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const num = contractNumberSchema.safeParse(number);
    if (!num.success) return setError(num.error.issues[0]!.message);
    let du: string | undefined;
    if (type === 'du') {
      const p = contractNumberSchema.safeParse(duNumber);
      if (!p.success) return setError(p.error.issues[0]!.message.replace('номер договору', 'номер ДУ').replace('Номер', 'Номер ДУ'));
      du = p.data;
    }
    const cp = clientNameSchema.safeParse(counterparty);
    if (!cp.success) return setError(cp.error.issues[0]!.message.replace('повне найменування клієнта', 'контрагента'));
    if (!skTgId || !sk.data?.some((p) => p.tgUserId === skTgId)) return setError('Оберіть працівника СК, якому здаєте');
    setError(null);
    submit.mutate({ type, contractNumber: num.data, duNumber: du, counterparty: cp.data, skTgId });
  }

  if (done) {
    return (
      <div className="space-y-4">
        <Card className="space-y-3 text-center">
          <div className="text-5xl">📨</div>
          <h2 className="text-xl font-semibold">Передано в СК</h2>
          <p className="text-hint">
            {docTitle(done.doc)} — {done.doc.pending?.toName}. Чекає, поки СК звірить оригінал і прийме.
          </p>
          {done.duplicates > 0 && (
            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
              Документ з таким номером уже є в журналі — СК побачить попередження.
            </p>
          )}
          <p className="text-sm text-hint">Рішення СК прийде повідомленням від бота.</p>
        </Card>
        <Button
          size="lg"
          variant="secondary"
          className="w-full"
          onClick={() => {
            setDone(null);
            setNumber('');
            setDuNumber('');
            setCounterparty('');
          }}
        >
          Здати ще один документ
        </Button>
      </div>
    );
  }

  const input = 'w-full rounded-xl border border-separator bg-card px-4 outline-none focus:border-accent';
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Segmented
        options={(Object.keys(DOC_TYPES) as DocType[]).map((t) => ({ value: t, label: t === 'du' ? 'ДУ' : DOC_TYPES[t] }))}
        value={type}
        onChange={setType}
      />
      <Card className="space-y-4">
        <Field label="Номер договору" id="num">
          <input
            id="num"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            maxLength={CONTRACT_MAX_LENGTH + 10}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="Напр. 123/45"
            className={cx(input, 'h-12 text-lg font-semibold')}
          />
          {number.trim() && normalizeContractNumber(number) !== number.trim() && (
            <p className="text-xs text-hint">Буде записано як: {normalizeContractNumber(number)}</p>
          )}
        </Field>
        {type === 'du' && (
          <Field label="Номер ДУ" id="du">
            <input
              id="du"
              value={duNumber}
              onChange={(e) => setDuNumber(e.target.value)}
              maxLength={CONTRACT_MAX_LENGTH + 10}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="Напр. 3"
              className={cx(input, 'h-12 text-lg font-semibold')}
            />
          </Field>
        )}
        <Field label="Контрагент (повне найменування)" id="cp">
          <textarea
            id="cp"
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
            maxLength={CLIENT_NAME_MAX_LENGTH + 20}
            rows={2}
            placeholder="Напр. ТОВ «Альфа-Сервіс»"
            className={cx(input, 'resize-none py-3 leading-snug')}
          />
        </Field>
        <div className="space-y-1.5">
          <span className="block text-sm text-hint">Кому в СК здаєте</span>
          {sk.isLoading && <Spinner />}
          {sk.isError && <ErrorNote>{errorMessage(sk.error)}</ErrorNote>}
          {sk.data?.length === 0 && <p className="text-sm text-hint">Працівники СК ще не зареєстровані</p>}
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Працівник СК">
            {sk.data?.map((p) => (
              <button
                key={p.tgUserId}
                type="button"
                role="radio"
                aria-checked={skTgId === p.tgUserId}
                onClick={() => setSkTgId(p.tgUserId)}
                className={cx(
                  'min-h-12 rounded-xl border px-3 py-2 text-sm font-medium',
                  skTgId === p.tgUserId ? 'border-accent bg-accent text-accent-text' : 'border-separator bg-card',
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-bg px-4 py-3 text-sm">
          <span className="text-hint">Дата здачі</span>
          <span className="font-medium">{fmtDateTime(now)}</span>
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" size="lg" className="w-full" loading={submit.isPending}>
        Здати
      </Button>
    </form>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm text-hint">
        {label}
      </label>
      {children}
    </div>
  );
}
