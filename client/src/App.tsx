import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ROLE_SHORT, type MeResponse, type MyDocsResponse } from '@journal/shared';
import { api, ApiError, errorMessage } from './lib/api';
import { inTelegram } from './lib/telegram';
import { Button, FullScreenMessage, Spinner, cx } from './components/ui';
import { DevBar } from './components/DevBar';
import { AccessGate } from './pages/AccessGate';
import { AccessPage, accessQuery } from './pages/AccessPage';
import { DocsPage, OverviewPage } from './pages/AdminPages';
import { MyDocsPage } from './pages/MyDocsPage';
import { SubmitPage } from './pages/SubmitPage';

type Tab = 'submit' | 'my' | 'access' | 'overview' | 'docs';
const TAB_LABELS: Record<Tab, string> = {
  submit: 'Здати',
  my: 'Мої',
  access: 'Реєстрації',
  overview: 'Огляд',
  docs: 'Документи',
};
const TAB_KEY = 'fo-last-tab';

function tabsFor(me: MeResponse): Tab[] {
  if (me.isAdmin) return ['overview', 'docs', 'access'];
  if (me.role === 'fo') return ['submit', 'my'];
  if (me.role === 'sk') return ['my', 'access'];
  return ['my'];
}

export function App() {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<MeResponse>('/me'),
    refetchInterval: (q) => (q.state.data?.access === 'pending' ? 15_000 : false),
  });
  const showDev = import.meta.env.DEV && !inTelegram;

  return (
    <div className="min-h-dvh">
      {showDev && <DevBar />}
      {me.isLoading ? (
        <div className="flex min-h-dvh items-center justify-center text-hint">
          <Spinner />
        </div>
      ) : me.isError ? (
        <FullScreenMessage
          icon={(me.error as ApiError).status === 401 ? '🔒' : '⚠️'}
          title={(me.error as ApiError).status === 401 ? 'Відкрийте через Telegram' : 'Не вдалося завантажити'}
          text={errorMessage(me.error)}
          action={<Button onClick={() => me.refetch()}>Спробувати ще раз</Button>}
        />
      ) : me.data!.access !== 'approved' ? (
        <AccessGate me={me.data!} onRefresh={() => me.refetch()} refreshing={me.isFetching} />
      ) : (
        <Shell me={me.data!} />
      )}
    </div>
  );
}

function Shell({ me }: { me: MeResponse }) {
  const tabs = tabsFor(me);
  const [tab, setTab] = useState<Tab>(() => {
    try {
      const saved = localStorage.getItem(TAB_KEY) as Tab | null;
      if (saved && tabs.includes(saved)) return saved;
    } catch {
      /* ignore */
    }
    return tabs[0]!;
  });
  const [holder, setHolder] = useState<{ tgUserId: number; name: string } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }, [tab]);
  const current = tabs.includes(tab) ? tab : tabs[0]!;

  // лічильники на вкладках: що чекає дій
  const my = useQuery({ queryKey: ['my'], queryFn: () => api<MyDocsResponse>('/docs/my'), enabled: tabs.includes('my'), refetchInterval: 15_000 });
  const access = useQuery({ ...accessQuery, enabled: tabs.includes('access') });
  const badge: Partial<Record<Tab, number>> = {
    my: my.data?.incoming.length ?? 0,
    access: access.data?.filter((a) => a.status === 'pending' && (me.isAdmin || a.role !== 'sk')).length ?? 0,
  };
  const who = me.isAdmin ? '🛡 Адміністратор' : `${me.role ? ROLE_SHORT[me.role as keyof typeof ROLE_SHORT] : ''} · ${me.fullName ?? ''}`;

  return (
    <>
      <header className="sticky top-0 z-10 bg-bg/95 backdrop-blur">
        <div className="mx-auto max-w-xl px-4 pt-3 pb-2">
          <div className="mb-2 flex items-baseline justify-between">
            <h1 className="text-lg font-bold">Договори ФО</h1>
            <span className="truncate pl-3 text-xs text-hint">{who}</span>
          </div>
          {tabs.length > 1 && (
            <nav className="flex gap-1 rounded-xl bg-card p-1 shadow-sm">
              {tabs.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={cx('h-9 flex-1 rounded-lg text-sm font-medium transition', current === t ? 'bg-accent text-accent-text' : 'text-hint')}
                >
                  {TAB_LABELS[t]}
                  {(badge[t] ?? 0) > 0 && (
                    <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs text-white">{badge[t]}</span>
                  )}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-2 pb-10">
        {current === 'submit' && <SubmitPage />}
        {current === 'my' && <MyDocsPage me={me} />}
        {current === 'access' && <AccessPage me={me} />}
        {current === 'overview' && (
          <OverviewPage
            onPick={(h) => {
              setHolder(h);
              setTab('docs');
            }}
          />
        )}
        {current === 'docs' && <DocsPage holder={holder} onClearHolder={() => setHolder(null)} />}
      </main>
    </>
  );
}
