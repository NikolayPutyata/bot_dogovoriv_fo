import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import type { PersonDto, ReasonMap, Role } from '@journal/shared';
import { api, errorMessage } from '../lib/api';
import { useTgBackButton } from '../lib/telegram';
import { Button, ErrorNote, Spinner, cx } from './ui';

export interface ActionValue {
  toTgId?: number;
  reason?: string;
  comment?: string;
}

interface Props {
  title: string;
  /** Підзаголовок: що саме і скільки. */
  subtitle: string;
  /** Вибір отримувача серед підтверджених працівників цієї посади. */
  pickRole?: Role;
  /** Хто підставлений за замовчуванням (напр. той, хто обробляв у СК). */
  defaultTgId?: number;
  /** Причина з шаблону («o» — інше, коментар обов'язковий). */
  reasons?: ReasonMap;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  error?: unknown;
  onClose: () => void;
  onConfirm: (v: ActionValue) => void;
}

/** Повноекранне вікно дії: кому передати і/або чому повертаємо. */
export function ActionSheet(props: Props) {
  return createPortal(<Sheet {...props} />, document.body);
}

function Sheet({ title, subtitle, pickRole, defaultTgId, reasons, confirmLabel, danger, loading, error, onClose, onConfirm }: Props) {
  const back = useCallback(() => onClose(), [onClose]);
  useTgBackButton(true, back);
  const [toTgId, setToTgId] = useState<number | undefined>(defaultTgId);
  const [reason, setReason] = useState<string | undefined>();
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ['people', pickRole],
    queryFn: () => api<PersonDto[]>(`/people?role=${pickRole}`),
    enabled: !!pickRole,
  });

  function confirm() {
    if (pickRole && !toTgId) return setLocalError('Оберіть, кому передаєте');
    if (reasons && !reason) return setLocalError('Оберіть причину');
    if (reason === 'o' && comment.trim().length < 3) return setLocalError('Опишіть причину в коментарі');
    setLocalError(null);
    onConfirm({ toTgId, reason, comment: comment.trim() || undefined });
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-xl items-center gap-2 px-4 pt-3 pb-2">
        <button type="button" onClick={onClose} className="h-10 rounded-lg px-2 text-accent">
          ← Назад
        </button>
        <h2 className="flex-1 text-center font-semibold">{title}</h2>
        <span className="w-16" />
      </div>
      <div className="mx-auto w-full max-w-xl flex-1 space-y-4 overflow-y-auto px-4 pb-8">
        <p className="text-sm text-hint">{subtitle}</p>

        {reasons && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-hint">Причина</h3>
            <div className="overflow-hidden rounded-2xl bg-card shadow-sm">
              {Object.entries(reasons).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setReason(code)}
                  className={cx(
                    'flex min-h-12 w-full items-center justify-between border-b border-separator px-4 py-2 text-left last:border-b-0',
                    reason === code && 'bg-accent/10 font-medium',
                  )}
                >
                  <span>{label}</span>
                  {reason === code && <span className="text-accent">✓</span>}
                </button>
              ))}
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder={reason === 'o' ? 'Опишіть, що не так (обов’язково)' : 'Коментар (необов’язково)'}
              className="w-full resize-none rounded-xl border border-separator bg-card px-4 py-3 outline-none focus:border-accent"
            />
          </section>
        )}

        {pickRole && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-hint">Кому</h3>
            {people.isLoading && <Spinner />}
            {people.isError && <ErrorNote>{errorMessage(people.error)}</ErrorNote>}
            {people.data?.length === 0 && (
              <p className="rounded-2xl bg-card p-4 text-center text-hint shadow-sm">Немає зареєстрованих працівників цієї посади</p>
            )}
            {(people.data?.length ?? 0) > 0 && (
              <div className="overflow-hidden rounded-2xl bg-card shadow-sm">
                {people.data!.map((p) => (
                  <button
                    key={p.tgUserId}
                    type="button"
                    onClick={() => setToTgId(p.tgUserId)}
                    className={cx(
                      'flex min-h-12 w-full items-center justify-between border-b border-separator px-4 py-2 text-left last:border-b-0',
                      toTgId === p.tgUserId && 'bg-accent/10 font-medium',
                    )}
                  >
                    <span>
                      {p.name}
                      {p.tgUserId === defaultTgId && <span className="text-xs text-hint"> · за замовчуванням</span>}
                    </span>
                    {toTgId === p.tgUserId && <span className="text-accent">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        <ErrorNote>{localError ?? (error ? errorMessage(error) : null)}</ErrorNote>
        <Button size="lg" variant={danger ? 'dangerSolid' : 'primary'} className="w-full" loading={loading} onClick={confirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
