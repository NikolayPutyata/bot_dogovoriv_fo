import { useQueryClient } from '@tanstack/react-query';
import { getDevUserId, setDevUserId } from '../lib/api';

/** Лише в режимі розробки поза Telegram: перемикання користувача (сервер з DEV_AUTH=true). */
const USERS = [
  { id: '1000', label: 'Адмін (1000)' },
  { id: '3001', label: 'СК Хромих (3001)' },
  { id: '3002', label: 'СК Коновал (3002)' },
  { id: '4001', label: 'ФО Шевченко (4001)' },
  { id: '4002', label: 'ФО Бондар (4002)' },
  { id: '5001', label: 'ЮВ Юристенко (5001)' },
  { id: '6001', label: 'Новий (6001)' },
]

export function DevBar() {
  const qc = useQueryClient();
  return (
    <div className="flex items-center gap-2 bg-amber-400 px-3 py-1 text-xs text-black">
      <b>DEV</b>
      <select
        defaultValue={getDevUserId()}
        onChange={(e) => {
          setDevUserId(e.target.value);
          qc.resetQueries();
        }}
        className="rounded bg-white/70 px-1"
      >
        {USERS.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label}
          </option>
        ))}
      </select>
      <span>(поза Telegram, DEV_AUTH)</span>
    </div>
  );
}
