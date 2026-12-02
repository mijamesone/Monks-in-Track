import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Flag, Palmtree, PlayCircle, Video } from 'lucide-react';
import { useMemo, useState } from 'react';
import { openTaskPanel } from '../components/TaskPanel.tsx';
import { Button, Card, StatusRing, projectColor, statusVar } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import { useCompany } from '../lib/company.tsx';
import { duration, timeOfDay, MINUTE } from '../lib/format.ts';
import { useCatalog, useGoogleStatus, useMeetings, useProjects, type Meeting } from '../lib/queries.ts';
import { useJoinAndTrack } from '../components/Meetings.tsx';

interface CalendarData {
  tasks: { id: string; name: string; projectId: string; parentId: string | null; statusId: string; dueDate: string | null; plannedDate: string | null; estimateMinutes: number | null; completedAt: number | null }[];
  projects: { id: string; name: string; companyId: string; startDate: string | null; deadline: string | null }[];
  leave: { date: string; type: 'sick' | 'annual' | 'alter' | 'earned'; halfDay: boolean; note: string | null }[];
  workdays: { id: string; date: string; checkInAt: number; checkOutAt: number | null; expectedMinutes: number; trackedMs: number }[];
}

type Item =
  | { kind: 'meeting'; key: string; date: string; label: string; meeting: Meeting }
  | { kind: 'task'; key: string; date: string; label: string; task: CalendarData['tasks'][number]; due: boolean }
  | { kind: 'deadline' | 'start'; key: string; date: string; label: string; projectId: string }
  | { kind: 'leave'; key: string; date: string; label: string };

const LEAVE: Record<string, string> = { annual: 'Annual leave', sick: 'Sick leave', alter: 'Alternative leave', earned: 'Earned leave' };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Calendar (Phase 2): a month of due dates, scheduled tasks, project deadlines, leave and worked days. */
export function Calendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const today = iso(new Date());
  const [selected, setSelected] = useState(today);
  const { companyId } = useCompany();
  const catalog = useCatalog();
  const projects = useProjects();
  const workingDays = (catalog.data?.settings.workingDays ?? [1, 2, 3, 4, 5]) as number[];

  // Six weeks starting on the Monday on or before the 1st.
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const from = iso(cells[0]!);
  const to = iso(cells[41]!);
  const data = useQuery({ queryKey: ['plan', 'calendar', from, to] as const, queryFn: () => api<CalendarData>(`/api/calendar?from=${from}&to=${to}`) });
  const google = useGoogleStatus();
  const meetings = useMeetings(new Date(`${from}T00:00:00`).getTime(), new Date(`${to}T23:59:59`).getTime(), !!google.data?.connected);

  const companyOf = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.companyId])), [projects.data]);
  const inCompany = (projectId: string, c?: string) => companyId === 'all' || (c ?? companyOf.get(projectId)) === companyId;
  const statuses = useMemo(() => new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s])), [catalog.data]);
  const projectName = (id: string) => projects.data?.find((p) => p.id === id)?.name ?? '';

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    const push = (it: Item) => m.set(it.date, [...(m.get(it.date) ?? []), it]);
    const d = data.data;
    if (!d) return m;
    for (const mt of meetings.data ?? []) {
      if (mt.response === 'declined') continue;
      push({ kind: 'meeting', key: `m-${mt.id}`, date: iso(new Date(mt.startAt)), label: mt.allDay ? mt.title : `${timeOfDay(mt.startAt)} ${mt.title}`, meeting: mt });
    }
    for (const l of d.leave) push({ kind: 'leave', key: `l-${l.date}`, date: l.date, label: `${LEAVE[l.type]}${l.halfDay ? ' (half)' : ''}` });
    for (const p of d.projects) {
      if (!inCompany(p.id, p.companyId)) continue;
      if (p.deadline) push({ kind: 'deadline', key: `d-${p.id}`, date: p.deadline, label: `${p.name} deadline`, projectId: p.id });
      if (p.startDate) push({ kind: 'start', key: `s-${p.id}`, date: p.startDate, label: `${p.name} starts`, projectId: p.id });
    }
    for (const t of d.tasks) {
      if (!inCompany(t.projectId)) continue;
      if (t.dueDate) push({ kind: 'task', key: `t-${t.id}-d`, date: t.dueDate, label: t.name, task: t, due: true });
      if (t.plannedDate && t.plannedDate !== t.dueDate) push({ kind: 'task', key: `t-${t.id}-p`, date: t.plannedDate, label: t.name, task: t, due: false });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, companyId, companyOf, meetings.data]);
  const workday = (date: string) => data.data?.workdays.find((w) => w.date === date);

  const go = (delta: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  const selectedItems = byDay.get(selected) ?? [];
  const selectedDay = workday(selected);

  return (
    <div className="mx-auto flex max-w-[1300px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="m-0 text-[22px] font-semibold tracking-[-0.01em]">Calendar</h1>
        <span className="flex-1" />
        <div className="flex items-center gap-1.5">
          <Button size="sm" aria-label="Previous month" onClick={() => go(-1)}>
            <ChevronLeft size={15} aria-hidden="true" />
          </Button>
          <span className="min-w-[150px] text-center text-[15px] font-semibold" aria-live="polite">
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </span>
          <Button size="sm" aria-label="Next month" onClick={() => go(1)}>
            <ChevronRight size={15} aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            onClick={() => {
              const d = new Date();
              setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
              setSelected(today);
            }}
          >
            Today
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-text-3" aria-label="Legend">
        <span className="inline-flex items-center gap-1.5">
          <StatusRing color="var(--mt-due-today)" size={10} /> Task due
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-dashed border-[var(--mt-text-3)]" /> Scheduled
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Flag size={11} className="text-[var(--mt-coral)]" aria-hidden="true" /> Project deadline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <PlayCircle size={11} className="text-[#1c6fb5]" aria-hidden="true" /> Project start
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Video size={11} className="text-[var(--mt-tag-blue-fg)]" aria-hidden="true" /> Meeting
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Palmtree size={11} className="text-[var(--mt-tag-lime-fg)]" aria-hidden="true" /> Leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-[3px] bg-[var(--mt-tag-green-bg)] px-1 text-[10px] text-[var(--mt-tag-green-fg)]">6h</span> Hours worked
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="overflow-hidden" label="Month">
          <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-[11px] font-semibold text-text-3">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="px-2 py-2">
                {d}
              </div>
            ))}
          </div>
          <div role="grid" aria-label={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} className="grid grid-cols-7">
            {cells.map((d) => {
              const key = iso(d);
              const items = byDay.get(key) ?? [];
              const inMonth = d.getMonth() === month.getMonth();
              const off = !workingDays.includes(d.getDay());
              const w = workday(key);
              const isToday = key === today;
              const isSel = key === selected;
              const short = w && w.checkOutAt !== null && w.trackedMs < (w.expectedMinutes - (catalog.data?.settings.lunchMinutes ?? 60)) * MINUTE - 15 * MINUTE;
              return (
                <div
                  key={key}
                  role="gridcell"
                  aria-selected={isSel}
                  aria-label={`${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${items.length ? `, ${items.length} item${items.length > 1 ? 's' : ''}` : ''}`}
                  tabIndex={isSel ? 0 : -1}
                  onClick={() => setSelected(key)}
                  onKeyDown={(e) => e.key === 'Enter' && setSelected(key)}
                  className={`flex min-h-[112px] cursor-pointer flex-col gap-1 border-r border-b border-divider p-1.5 text-left [&:nth-child(7n)]:border-r-0 ${off ? 'bg-surface-2' : 'bg-surface'} ${
                    isSel ? 'shadow-[inset_0_0_0_2px_var(--mt-accent)]' : 'hover:bg-hover'
                  } ${inMonth ? '' : 'opacity-45'}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`num inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${isToday ? 'bg-accent text-on-accent' : 'text-text-2'}`}>{d.getDate()}</span>
                    {w && w.trackedMs > 0 && (
                      <span
                        className="num rounded-[3px] px-1 text-[10px] font-medium"
                        style={{ background: short ? 'var(--mt-tag-amber-bg)' : 'var(--mt-tag-green-bg)', color: short ? 'var(--mt-tag-amber-fg)' : 'var(--mt-tag-green-fg)' }}
                        title={`Tracked ${duration(w.trackedMs)}`}
                      >
                        {duration(w.trackedMs)}
                      </span>
                    )}
                  </div>
                  {items.slice(0, 4).map((it) => (
                    <Chip key={it.key} item={it} done={it.kind === 'task' && !!statuses.get(it.task.statusId)?.isDone} statusKey={it.kind === 'task' ? statuses.get(it.task.statusId) : undefined} />
                  ))}
                  {items.length > 4 && <span className="px-1 text-[11px] text-text-3">+{items.length - 4} more</span>}
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="flex flex-col gap-3 p-4" label="Selected day">
          <h2 className="m-0 text-[15px] font-semibold">{new Date(`${selected}T00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          {selectedDay ? (
            <p className="m-0 text-[13px] text-text-2">
              Worked {timeOfDay(selectedDay.checkInAt)}–{selectedDay.checkOutAt ? timeOfDay(selectedDay.checkOutAt) : 'now'} · tracked {duration(selectedDay.trackedMs)}
            </p>
          ) : (
            selected <= today && <p className="m-0 text-[13px] text-text-3">No workday recorded.</p>
          )}
          {selectedItems.length === 0 ? (
            <p className="m-0 text-[13px] text-text-3">Nothing due or scheduled.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {selectedItems.map((it) => (
                <li key={it.key} className="flex flex-col">
                  <Chip item={it} large done={it.kind === 'task' && !!statuses.get(it.task.statusId)?.isDone} statusKey={it.kind === 'task' ? statuses.get(it.task.statusId) : undefined} />
                  {it.kind === 'task' && <span className="pl-7 text-xs text-text-3">{projectName(it.task.projectId)}{it.due ? '' : ' · scheduled'}{it.task.estimateMinutes ? ` · ${duration(it.task.estimateMinutes * MINUTE)}` : ''}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="m-0 border-t border-divider pt-3 text-xs text-text-3">
            Set due and scheduled dates in the task panel, deadlines on the project page, and leave in Settings › Workday.
          </p>
        </Card>
      </div>
    </div>
  );
}

function Chip({ item, done, statusKey, large = false }: { item: Item; done: boolean; statusKey?: { key: string; isDone: boolean; isRejected: boolean }; large?: boolean }) {
  const size = large ? 'min-h-8 px-2 text-[13px]' : 'min-h-[22px] px-1.5 text-[11px]';
  if (item.kind === 'meeting') return <MeetingChip meeting={item.meeting} label={item.label} size={size} large={large} />;
  if (item.kind === 'leave')
    return (
      <span className={`flex items-center gap-1.5 rounded-[4px] ${size}`} style={{ background: 'var(--mt-tag-lime-bg)', color: 'var(--mt-tag-lime-fg)' }}>
        <Palmtree size={large ? 14 : 11} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{item.label}</span>
      </span>
    );
  if (item.kind === 'deadline' || item.kind === 'start')
    return (
      <Link
        to="/projects/$projectId"
        params={{ projectId: item.projectId }}
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center gap-1.5 rounded-[4px] no-underline ${size}`}
        style={item.kind === 'deadline' ? { background: 'var(--mt-tag-red-bg)', color: 'var(--mt-tag-red-fg)' } : { background: 'var(--mt-tag-blue-bg)', color: 'var(--mt-tag-blue-fg)' }}
      >
        {item.kind === 'deadline' ? <Flag size={large ? 14 : 11} aria-hidden="true" className="shrink-0" /> : <PlayCircle size={large ? 14 : 11} aria-hidden="true" className="shrink-0" />}
        <span className="truncate font-medium">{item.label}</span>
      </Link>
    );
  const color = statusKey ? `var(--mt-st-${statusVar(statusKey)})` : 'var(--mt-text-4)';
  const t = item as Extract<Item, { kind: 'task' }>;
  return (
    <button
      type="button"
      onClick={(e) => (e.stopPropagation(), openTaskPanel({ taskId: t.task.id, projectId: t.task.projectId }))}
      title={t.due ? 'Due' : 'Scheduled'}
      className={`flex w-full items-center gap-1.5 rounded-[4px] text-left hover:bg-surface-2 ${size} ${t.due ? 'bg-surface' : 'border border-dashed border-line'}`}
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: projectColor(t.task.projectId) }} />
      <StatusRing color={color} size={large ? 12 : 9} done={done} />
      <span className={`truncate ${done ? 'text-text-3 line-through' : 'text-text'}`}>{t.label}</span>
    </button>
  );
}

function MeetingChip({ meeting, label, size, large }: { meeting: Meeting; label: string; size: string; large: boolean }) {
  const jt = useJoinAndTrack();
  const past = meeting.endAt < Date.now();
  return (
    <span className={`flex items-center gap-1.5 rounded-[4px] ${size} ${past ? 'opacity-60' : ''}`} style={{ background: 'var(--mt-tag-blue-bg)', color: 'var(--mt-tag-blue-fg)' }} title={meeting.title}>
      <Video size={large ? 14 : 11} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {large && !past && meeting.joinUrl && (
        <button type="button" onClick={(e) => (e.stopPropagation(), jt.joinAndTrack(meeting))} className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px] font-semibold hover:bg-surface/60">
          Join
        </button>
      )}
    </span>
  );
}
