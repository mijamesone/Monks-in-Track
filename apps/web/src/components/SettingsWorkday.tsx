import { useQuery } from '@tanstack/react-query';
import { Trash2, Volume2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { duration, MINUTE } from '../lib/format.ts';
import { askNotificationPermission, chime } from '../lib/sound.ts';
import { useCatalog, useMutate } from '../lib/queries.ts';
import { Field, Select, TextInput, TimeInput, parseClock } from './fields.tsx';
import { Button, Card } from './ui.tsx';

type LeaveType = 'sick' | 'annual' | 'alter' | 'earned';
const LEAVE_NAMES: Record<LeaveType, string> = { annual: 'Annual', sick: 'Sick', alter: 'Alternative', earned: 'Earned' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Workday settings (Phase 2): hours, lunch and breaks, leave, sounds, focus. */
export function SettingsWorkday() {
  const catalog = useCatalog();
  const save = useMutate<Record<string, unknown>>('PATCH', () => '/api/settings');
  const s = catalog.data?.settings;
  if (!s) return null;
  const set = (patch: Record<string, unknown>) => save.mutate(patch);

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-5" label="Hours">
        <h3 className="m-0 text-[15px] font-semibold">Hours</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Office starts">
            <SavedTime value={s.officeStart} onSave={(v) => set({ officeStart: v })} />
          </Field>
          <Field label="Office ends">
            <SavedTime value={s.officeEnd} onSave={(v) => set({ officeEnd: v })} />
          </Field>
          <Field label="A full day is" hint="Workday length, lunch included">
            <SavedMinutes value={s.fullDayMinutes} onSave={(v) => set({ fullDayMinutes: v })} />
          </Field>
          <Field label="A half day is">
            <SavedMinutes value={s.halfDayMinutes} onSave={(v) => set({ halfDayMinutes: v })} />
          </Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-text-2">Working days</span>
          <div role="group" aria-label="Working days" className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = (s.workingDays as readonly number[]).includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ workingDays: on ? s.workingDays.filter((x: number) => x !== d) : [...s.workingDays, d].sort() })}
                  className={`min-h-8 min-w-12 rounded-field border px-2.5 text-[13px] font-medium ${on ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line text-text-2 hover:bg-hover'}`}
                >
                  {DAYS[d]}
                </button>
              );
            })}
          </div>
        </div>
        <p className="m-0 text-xs text-text-3">
          Your target each working day is {duration((s.fullDayMinutes - s.lunchMinutes) * MINUTE)} of work ({duration(s.fullDayMinutes * MINUTE)} minus {duration(s.lunchMinutes * MINUTE)} lunch).
        </p>
      </Card>

      <Card className="flex flex-col gap-4 p-5" label="Lunch and breaks">
        <h3 className="m-0 text-[15px] font-semibold">Lunch and breaks</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Lunch length">
            <SavedMinutes value={s.lunchMinutes} onSave={(v) => set({ lunchMinutes: v })} />
          </Field>
          <Field label="First lunch reminder">
            <SavedTime value={s.lunchFirstReminder} onSave={(v) => set({ lunchFirstReminder: v })} />
          </Field>
          <Field label="Second lunch reminder">
            <SavedTime value={s.lunchSecondReminder} onSave={(v) => set({ lunchSecondReminder: v })} />
          </Field>
          <Field label="Short break length">
            <SavedMinutes value={s.breakMinutes} onSave={(v) => set({ breakMinutes: v })} />
          </Field>
          <Field label="Ask about a forgotten timer after" hint="A timer running this long without you touching anything">
            <SavedMinutes value={s.forgottenTimerMinutes} onSave={(v) => set({ forgottenTimerMinutes: v })} />
          </Field>
          <Field label="Lock MonksTracker after" hint="Only with a PIN set">
            <SavedMinutes value={s.autoLockMinutes} onSave={(v) => set({ autoLockMinutes: v })} />
          </Field>
        </div>
      </Card>

      <Card className="flex flex-col gap-4 p-5" label="Away from the computer">
        <h3 className="m-0 text-[15px] font-semibold">Away from the computer</h3>
        <Toggle
          label="Ask what to do with the time when I was away while a timer ran"
          hint="Uses the computer's idle time, so it works in the Windows app. In a browser you may be working in other apps, so it is not asked there."
          on={s.idleDetection}
          onChange={(v) => set({ idleDetection: v })}
        />
        <div className="max-w-[220px]">
          <Field label="Away counts after">
            <SavedMinutes value={s.idleMinutes} onSave={(v) => set({ idleMinutes: v })} />
          </Field>
        </div>
      </Card>

      <Card className="flex flex-col gap-4 p-5" label="Focus and Pomodoro">
        <h3 className="m-0 text-[15px] font-semibold">Focus and Pomodoro</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Focus round">
            <SavedMinutes value={s.pomodoro.focus} onSave={(v) => set({ pomodoro: { ...s.pomodoro, focus: v } })} />
          </Field>
          <Field label="Short break">
            <SavedMinutes value={s.pomodoro.shortBreak} onSave={(v) => set({ pomodoro: { ...s.pomodoro, shortBreak: v } })} />
          </Field>
          <Field label="Long break">
            <SavedMinutes value={s.pomodoro.longBreak} onSave={(v) => set({ pomodoro: { ...s.pomodoro, longBreak: v } })} />
          </Field>
          <Field label="Long break after">
            <Select value={String(s.pomodoro.longEvery ?? 4)} onChange={(e) => set({ pomodoro: { ...s.pomodoro, longEvery: Number(e.target.value) } })}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} rounds
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-5" label="Sounds and celebrations">
        <h3 className="m-0 text-[15px] font-semibold">Sounds and celebrations</h3>
        <Toggle label="Play reminder sounds" hint="Lunch, break end and Pomodoro chimes" on={s.sounds} onChange={(v) => set({ sounds: v })}>
          <Button size="sm" onClick={chime} disabled={!s.sounds}>
            <Volume2 size={14} aria-hidden="true" /> Test
          </Button>
        </Toggle>
        <Toggle label="Celebrate finished tasks and good days" hint="A short burst of colour; never with “reduce motion” on" on={s.celebrations} onChange={(v) => set({ celebrations: v })} />
        <NotificationRow />
      </Card>

      <Leave allowance={s.leaveAllowance as Partial<Record<LeaveType, number>>} onAllowance={(a) => set({ leaveAllowance: a })} />
      {save.error && <p className="m-0 text-sm text-danger">{save.error.message}</p>}
    </div>
  );
}

function Toggle({ label, hint, on, onChange, children }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-[var(--mt-text-4)]'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm text-text">{label}</span>
        {hint && <span className="text-xs text-text-3">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

function NotificationRow() {
  const [state, setState] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="flex-1">
        Windows notifications{' '}
        <span className="text-xs text-text-3">
          ({state === 'granted' ? 'on' : state === 'denied' ? 'blocked; allow them in the browser or Windows settings' : state === 'unsupported' ? 'not available here' : 'not asked yet'})
        </span>
      </span>
      {state === 'default' && (
        <Button size="sm" onClick={() => void askNotificationPermission().then(() => setState(Notification.permission))}>
          Turn on
        </Button>
      )}
    </div>
  );
}

/** Field passes id and aria-describedby down so the label names the input. */
type Pass = { id?: string; 'aria-describedby'?: string };

function SavedTime({ value, onSave, ...pass }: { value: string; onSave: (v: string) => void } & Pass) {
  const [v, setV] = useState(value);
  return (
    <TimeInput
      {...pass}
      value={v}
      onChange={setV}
      onBlur={() => {
        const n = parseClock(v);
        if (n && n !== value) onSave(n);
      }}
    />
  );
}

/** Minutes typed as "1h 30m", "90" or "1:30"; saved on leaving the field. */
function SavedMinutes({ value, onSave, ...pass }: { value: number; onSave: (v: number) => void } & Pass) {
  const show = (m: number) => (m % 60 === 0 && m >= 60 ? `${m / 60}h` : m > 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
  const [v, setV] = useState(show(value));
  const parse = (t: string): number | null => {
    const x = t.trim().toLowerCase();
    if (/^\d+$/.test(x)) return Number(x);
    const hm = x.match(/^(\d+):(\d{1,2})$/);
    if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
    const h = x.match(/(\d+(?:\.\d+)?)\s*h/);
    const m = x.match(/(\d+)\s*m/);
    if (!h && !m) return null;
    return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  };
  const bad = parse(v) === null;
  return (
    <TextInput
      {...pass}
      value={v}
      aria-invalid={bad}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = parse(v);
        if (n !== null && n > 0 && n !== value) (onSave(n), setV(show(n)));
      }}
      className={bad ? '!border-danger' : ''}
    />
  );
}

function Leave({ allowance, onAllowance }: { allowance: Partial<Record<LeaveType, number>>; onAllowance: (a: Partial<Record<LeaveType, number>>) => void }) {
  const year = new Date().getFullYear();
  const leave = useQuery({ queryKey: ['projects', 'leave', year], queryFn: () => api<{ date: string; type: LeaveType; halfDay: boolean; note: string | null }[]>(`/api/leave?from=${year}-01-01&to=${year}-12-31`) });
  const usage = useQuery({ queryKey: ['projects', 'leave-usage', year], queryFn: () => api<{ type: LeaveType; used: number; allowance: number | null; remaining: number | null }[]>(`/api/leave/usage?year=${year}`) });
  const add = useMutate<{ from: string; to?: string; type: LeaveType; halfDay: boolean; note: string | null }>('POST', () => '/api/leave');
  const remove = useMutate<{ date: string }>('DELETE', (v) => `/api/leave/${v.date}`);
  const [form, setForm] = useState({ from: '', to: '', type: 'annual' as LeaveType, halfDay: false, note: '' });
  return (
    <Card className="flex flex-col gap-4 p-5" label="Leave">
      <h3 className="m-0 text-[15px] font-semibold">Leave in {year}</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['annual', 'sick', 'alter', 'earned'] as LeaveType[]).map((t) => {
          const u = usage.data?.find((x) => x.type === t);
          return (
            <div key={t} className="flex flex-col gap-1.5 rounded-field border border-line bg-surface-2 p-3">
              <span className="text-xs font-medium text-text-3">{LEAVE_NAMES[t]}</span>
              <span className="num text-[17px] font-semibold">
                {u?.used ?? 0}
                <span className="text-[13px] font-normal text-text-3"> used{u?.remaining !== null && u?.remaining !== undefined ? ` · ${u.remaining} left` : ''}</span>
              </span>
              <label className="flex items-center gap-1.5 text-xs text-text-3">
                Days a year
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  aria-label={`${LEAVE_NAMES[t]} days a year`}
                  defaultValue={allowance[t] ?? ''}
                  onBlur={(e) => {
                    const v = e.target.value === '' ? undefined : Number(e.target.value);
                    if (v === allowance[t]) return;
                    const next = { ...allowance };
                    if (v === undefined) delete next[t];
                    else next[t] = v;
                    onAllowance(next);
                  }}
                  className="min-h-7 w-16 rounded-[6px] border border-line bg-surface px-1.5 text-[13px] text-text"
                />
              </label>
            </div>
          );
        })}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.from) return;
          add.mutate(
            { from: form.from, to: form.halfDay ? undefined : form.to || undefined, type: form.type, halfDay: form.halfDay, note: form.note.trim() || null },
            { onSuccess: () => setForm({ ...form, from: '', to: '', note: '' }) },
          );
        }}
        className="flex flex-wrap items-end gap-2.5"
      >
        <Field label="From">
          <TextInput type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="!w-40" />
        </Field>
        {!form.halfDay && (
          <Field label="To (optional)">
            <TextInput type="date" value={form.to} min={form.from} onChange={(e) => setForm({ ...form, to: e.target.value })} className="!w-40" />
          </Field>
        )}
        <Field label="Type">
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LeaveType })}>
            {(Object.keys(LEAVE_NAMES) as LeaveType[]).map((t) => (
              <option key={t} value={t}>
                {LEAVE_NAMES[t]}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex min-h-9 items-center gap-2 text-sm text-text-2">
          <input type="checkbox" checked={form.halfDay} onChange={(e) => setForm({ ...form, halfDay: e.target.checked })} className="h-4 w-4 accent-[var(--mt-accent)]" />
          Half day
        </label>
        <Field label="Note (optional)">
          <TextInput value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="!w-48" />
        </Field>
        <Button type="submit" variant="primary" disabled={!form.from || add.isPending}>
          Add leave
        </Button>
      </form>
      {add.error && <p className="m-0 text-sm text-danger">{add.error.message}</p>}
      {(leave.data ?? []).length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Leave days">
          {(leave.data ?? []).map((l) => (
            <li key={l.date} className="flex items-center gap-3 border-t border-divider py-2 text-sm first:border-t-0">
              <span className="num w-32">{new Date(`${l.date}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span className="w-28 text-text-2">
                {LEAVE_NAMES[l.type]}
                {l.halfDay ? ' · half' : ''}
              </span>
              <span className="min-w-0 flex-1 truncate text-text-3">{l.note}</span>
              <button type="button" aria-label={`Remove leave on ${l.date}`} onClick={() => remove.mutate({ date: l.date })} className="rounded-[6px] p-1.5 text-text-3 hover:bg-danger-soft hover:text-danger">
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
