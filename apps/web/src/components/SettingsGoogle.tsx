import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2, ExternalLink, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api, post } from '../lib/api.ts';
import { timeOfDay } from '../lib/format.ts';
import { useCatalog, useGoogleStatus, useMutate } from '../lib/queries.ts';
import { Field, TextInput } from './fields.tsx';
import { Button, Card } from './ui.tsx';

const REDIRECT = `${window.location.origin}/oauth/google/callback`;

/** Settings › Google Calendar: your own OAuth client, sign in, which calendars, the reminder. */
export function SettingsGoogle() {
  const qc = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const status = useGoogleStatus(waiting);
  const s = status.data;
  const [form, setForm] = useState({ clientId: '', clientSecret: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saveClient = useMutate<{ clientId: string; clientSecret: string }>('PUT', () => '/api/google/client');
  const catalog = useCatalog();
  const saveSettings = useMutate<Record<string, unknown>>('PATCH', () => '/api/settings');
  if (waiting && s?.connected) setWaiting(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['google'] });
  };
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
      refresh();
    }
  };
  const connect = () =>
    run(async () => {
      const { url } = await post<{ url: string }>('/api/google/connect', {});
      // In the Windows app this opens your normal browser; you sign in there and come back.
      window.open(url, '_blank', 'noopener');
      setWaiting(true);
    });

  return (
    <div className="flex flex-col gap-4">
      {s?.connected ? (
        <Card className="flex flex-col gap-4 p-5" label="Connected">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-field" style={{ background: 'var(--mt-tag-green-bg)', color: 'var(--mt-success)' }}>
              <CalendarCheck2 size={18} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-semibold">Connected{s.email ? ` as ${s.email}` : ''}</span>
              <span className="text-xs text-text-3">
                {s.lastSyncAt ? `Meetings read at ${timeOfDay(s.lastSyncAt)}; again every 10 minutes.` : 'Reading your meetings…'}
              </span>
            </div>
            <Button size="sm" disabled={busy} onClick={() => run(() => post('/api/google/sync', {}))}>
              <RefreshCw size={14} aria-hidden="true" className={busy ? 'animate-spin' : ''} /> Sync now
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => window.confirm('Disconnect Google Calendar? Meetings disappear from MonksTracker; time you tracked stays.') && run(() => post('/api/google/disconnect', {}))}>
              Disconnect
            </Button>
          </div>
          {s.lastError && <p className="m-0 rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">Last sync failed: {s.lastError.message}</p>}
          <Calendars selected={s.calendars} onSaved={refresh} />
          <div className="flex flex-wrap items-end gap-3 border-t border-divider pt-4">
            <Field label="Remind me before a meeting">
              <select
                value={String(catalog.data?.settings.meetingReminderMinutes ?? 5)}
                onChange={(e) => saveSettings.mutate({ meetingReminderMinutes: Number(e.target.value) })}
                className="min-h-9 rounded-field border border-line bg-surface px-3 text-sm text-text"
              >
                {[0, 1, 2, 5, 10, 15].map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? 'No reminder' : `${m} minute${m > 1 ? 's' : ''} before`}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Card>
      ) : (
        <>
          <Card className="flex flex-col gap-3 p-5" label="Set up">
            <h3 className="m-0 text-[15px] font-semibold">1 · Create your Google sign-in (once, about 10 minutes)</h3>
            <p className="m-0 text-[13px] text-text-3">
              MonksTracker signs in with a Google Cloud “OAuth client” that belongs to you, so no outside company sees your calendar. Do this once in your browser:
            </p>
            <ol className="m-0 flex flex-col gap-2 pl-5 text-[13px] text-text-2">
              <li>
                Open{' '}
                <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium">
                  Google Cloud › New project <ExternalLink size={11} aria-hidden="true" />
                </a>
                , name it <b>MonksTracker</b>, Create.
              </li>
              <li>
                Turn on the{' '}
                <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium">
                  Google Calendar API <ExternalLink size={11} aria-hidden="true" />
                </a>{' '}
                (Enable).
              </li>
              <li>
                Open{' '}
                <a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium">
                  Google Auth Platform <ExternalLink size={11} aria-hidden="true" />
                </a>
                , Get started: app name <b>MonksTracker</b>, your email, Audience <b>External</b>, finish.
              </li>
              <li>
                In <b>Audience</b>, press <b>Publish app</b> (In production). Without this Google signs you out every 7 days. You will see an “unverified app” warning once when you connect; that is expected for an app only you use.
              </li>
              <li>
                In <b>Clients</b>, <b>Create client</b>: type <b>Desktop app</b>, name MonksTracker, Create. Copy the <b>Client ID</b> and <b>Client secret</b> into the fields below.
              </li>
            </ol>
            <p className="m-0 text-xs text-text-3">
              MonksTracker only reads your calendar (calendar.readonly). It comes back to <code className="rounded bg-sunken px-1">{REDIRECT}</code>, which a Desktop app client allows without adding it anywhere.
            </p>
          </Card>
          <Card className="flex flex-col gap-3 p-5" label="Client">
            <h3 className="m-0 text-[15px] font-semibold">2 · Paste your client</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                saveClient.mutate(form, { onSuccess: () => (setForm({ clientId: '', clientSecret: '' }), refresh()), onError: (er) => setError(er.message) });
              }}
              className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-end"
            >
              <Field label="Client ID">
                <TextInput value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} placeholder={s?.clientId ?? '1234-abc.apps.googleusercontent.com'} autoComplete="off" />
              </Field>
              <Field label="Client secret">
                <TextInput type="password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} placeholder={s?.configured ? 'Saved' : 'GOCSPX-…'} autoComplete="off" />
              </Field>
              <Button type="submit" variant={s?.configured ? 'ghost' : 'primary'} disabled={!form.clientId.trim() || !form.clientSecret.trim() || saveClient.isPending}>
                {s?.configured ? 'Replace' : 'Save'}
              </Button>
            </form>
            {s?.configured && <p className="m-0 text-xs text-success">Client saved: {s.clientId}</p>}
          </Card>
          <Card className="flex flex-col items-start gap-3 p-5" label="Connect">
            <h3 className="m-0 text-[15px] font-semibold">3 · Connect</h3>
            <p className="m-0 text-[13px] text-text-3">Your browser opens Google. Choose your account, press Continue on the unverified-app screen (Advanced › Go to MonksTracker), allow reading your calendar, then come back here.</p>
            <Button variant="brand" disabled={!s?.configured || busy} onClick={() => void connect()}>
              <CalendarCheck2 size={15} aria-hidden="true" /> Connect Google Calendar
            </Button>
            {waiting && <p className="m-0 text-[13px] text-text-2">Waiting for you to finish in the browser…</p>}
          </Card>
        </>
      )}
      {error && <p className="m-0 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Calendars({ selected, onSaved }: { selected: string[]; onSaved: () => void }) {
  const list = useQuery({ queryKey: ['google', 'calendars'] as const, queryFn: () => api<{ id: string; name: string; primary: boolean; color: string | null; selected: boolean }[]>('/api/google/calendars') });
  const [saving, setSaving] = useState(false);
  const chosen = (list.data ?? []).filter((c) => c.selected).map((c) => c.id);
  void selected;
  const toggle = async (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (!next.length) return;
    setSaving(true);
    try {
      await api('/api/google/calendars', { method: 'PUT', body: { ids: next } });
      await list.refetch();
      onSaved();
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-text-2">Calendars to show</span>
      {list.isLoading && <span className="text-xs text-text-3">Loading your calendars…</span>}
      {list.error && <span className="text-xs text-danger">{(list.error as Error).message}</span>}
      <div className="flex flex-col gap-1">
        {(list.data ?? []).map((c) => (
          <label key={c.id} className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={c.selected} disabled={saving} onChange={() => void toggle(c.id)} className="h-4 w-4 accent-[var(--mt-accent)]" />
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c.color ?? 'var(--mt-accent)' }} />
            {c.name}
            {c.primary && <span className="text-xs text-text-3">(main)</span>}
          </label>
        ))}
      </div>
    </div>
  );
}
