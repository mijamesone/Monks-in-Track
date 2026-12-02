import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { api, patch } from '../lib/api.ts';
import { useCompany } from '../lib/company.tsx';
import { dueLabel, duration, MINUTE } from '../lib/format.ts';
import { useCatalog } from '../lib/queries.ts';
import { openTaskPanel } from './TaskPanel.tsx';
import { Button, EmptyState, projectColor, statusVar } from './ui.tsx';

interface Tracked {
  firstTracked: string | null;
  lastTracked: string | null;
  trackedMs: number;
  trackedDays: { date: string; ms: number }[];
}
interface TLProject extends Tracked {
  id: string;
  name: string;
  companyId: string;
  statusId: string;
  startDate: string | null;
  deadline: string | null;
  estimateMinutes: number | null;
}
interface TLTask extends Tracked {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  statusId: string;
  startDate: string | null;
  dueDate: string | null;
  plannedDate: string | null;
  estimateMinutes: number | null;
  completedAt: number | null;
}

type Zoom = 'day' | 'week' | 'month';
const PX: Record<Zoom, number> = { day: 40, week: 18, month: 6 };
const SPAN: Record<Zoom, number> = { day: 42, week: 120, month: 366 };
const LEFT = 300;
const ROW = 38;
const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => new Date(`${s}T00:00:00`);
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY);
const minD = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort()[0] ?? null;
const maxD = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1) ?? null;

/** Where a task's bar goes: its own dates, or (dashed) what its schedule and tracked days suggest. */
function taskSpan(t: TLTask): { start: string; end: string; explicit: boolean } | null {
  const start = t.startDate ?? t.plannedDate ?? t.firstTracked ?? t.dueDate;
  const end = t.dueDate ?? maxD(t.plannedDate, t.lastTracked) ?? start;
  if (!start || !end) return null;
  return { start: start <= end ? start : end, end: start <= end ? end : start, explicit: !!(t.startDate || t.dueDate) };
}

type Drag = { id: string; kind: 'task' | 'project'; mode: 'move' | 'start' | 'end'; x0: number; start: string; end: string; delta: number; moved: boolean };

/**
 * Gantt timeline (Phase 2). Bars run from start to due date (project: start to deadline); the days
 * you tracked time are filled in; an overdue open task gets a coral tail to today. Drag a bar to move
 * it, drag its ends to change start or due; click an undated row on a day to schedule it there.
 */
export function Gantt({ projectId }: { projectId?: string }) {
  const qc = useQueryClient();
  const catalog = useCatalog();
  const { companyId } = useCompany();
  const today = iso(new Date());
  const [zoom, setZoom] = useState<Zoom>(() => {
    try {
      return (localStorage.getItem('mt.gantt.zoom') as Zoom | null) ?? 'day';
    } catch {
      return 'day';
    }
  });
  const [from, setFrom] = useState(() => addDays(today, -Math.round(SPAN.day / 4)));
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [undated, setUndated] = useState(!!projectId);
  const [drag, setDrag] = useState<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const span = SPAN[zoom];
  const px = PX[zoom];
  const to = addDays(from, span - 1);

  useEffect(() => {
    try {
      localStorage.setItem('mt.gantt.zoom', zoom);
    } catch {
      /* not remembered */
    }
  }, [zoom]);

  const q = new URLSearchParams({ from, to });
  if (projectId) q.set('projectId', projectId);
  else if (companyId !== 'all') q.set('companyId', companyId);
  const data = useQuery({ queryKey: ['plan', 'timeline', from, to, projectId ?? null, companyId] as const, queryFn: () => api<{ projects: TLProject[]; tasks: TLTask[] }>(`/api/timeline?${q}`) });
  const statuses = useMemo(() => new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s])), [catalog.data]);
  const companies = catalog.data?.companies ?? [];

  // Start with today about a quarter in.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const x = diffDays(from, today) * px - (el.clientWidth - LEFT) / 4;
    el.scrollLeft = Math.max(0, x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, from]);

  const days = useMemo(() => Array.from({ length: span }, (_, i) => addDays(from, i)), [from, span]);
  const x = (d: string) => diffDays(from, d) * px;

  type Row =
    | { kind: 'company'; id: string; name: string }
    | { kind: 'project'; p: TLProject; start: string | null; end: string | null }
    | { kind: 'task'; t: TLTask; depth: number; span: ReturnType<typeof taskSpan> };
  const rows = useMemo<Row[]>(() => {
    const d = data.data;
    if (!d) return [];
    const out: Row[] = [];
    const byProject = new Map<string, TLTask[]>();
    for (const t of d.tasks) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
    const companyOrder = companies.map((c) => c.id);
    const projects = [...d.projects].sort((a, b) => companyOrder.indexOf(a.companyId) - companyOrder.indexOf(b.companyId));
    let lastCompany = '';
    for (const p of projects) {
      const tasks = byProject.get(p.id) ?? [];
      const spans = tasks.map(taskSpan).filter((s): s is NonNullable<typeof s> => !!s);
      const start = p.startDate ?? minD(...spans.map((s) => s.start), p.firstTracked);
      const end = p.deadline ?? maxD(...spans.map((s) => s.end), p.lastTracked);
      if (!projectId && !start && !end && !tasks.length) continue;
      if (!projectId && p.companyId !== lastCompany) {
        lastCompany = p.companyId;
        out.push({ kind: 'company', id: p.companyId, name: companies.find((c) => c.id === p.companyId)?.name ?? '' });
      }
      if (!projectId) out.push({ kind: 'project', p, start, end });
      if (!projectId && folded[p.id]) continue;
      const walk = (parent: string | null, depth: number) => {
        for (const t of tasks.filter((x) => x.parentId === parent)) {
          const sp = taskSpan(t);
          if (sp || undated) out.push({ kind: 'task', t, depth, span: sp });
          walk(t.id, depth + 1);
        }
      };
      walk(null, 0);
    }
    return out;
  }, [data.data, folded, undated, projectId, companies]);

  const save = async (kind: 'task' | 'project', id: string, start: string, end: string) => {
    try {
      if (kind === 'task') await patch(`/api/tasks/${id}`, { startDate: start, dueDate: end });
      else await patch(`/api/projects/${id}`, { startDate: start, deadline: end });
    } finally {
      void qc.invalidateQueries({ queryKey: ['plan'] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
    }
  };

  const onDown = (e: RPointerEvent, kind: 'task' | 'project', id: string, mode: Drag['mode'], start: string, end: string) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, kind, mode, x0: e.clientX, start, end, delta: 0, moved: false });
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag) return;
    const delta = Math.round((e.clientX - drag.x0) / px);
    if (delta !== drag.delta || (!drag.moved && Math.abs(e.clientX - drag.x0) > 3)) setDrag({ ...drag, delta, moved: drag.moved || Math.abs(e.clientX - drag.x0) > 3 });
  };
  const shifted = (d: Drag) => {
    let s = d.start;
    let en = d.end;
    if (d.mode !== 'end') s = addDays(s, d.delta);
    if (d.mode !== 'start') en = addDays(en, d.delta);
    if (s > en) (d.mode === 'start' ? (s = en) : (en = s));
    return { s, en };
  };
  const onUp = (open: () => void) => () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) return open();
    if (d.delta === 0) return;
    const { s, en } = shifted(d);
    void save(d.kind, d.id, s, en);
  };

  const width = span * px;
  const months = useMemo(() => {
    const out: { label: string; left: number; w: number }[] = [];
    for (const d of days) {
      const dt = parse(d);
      if (dt.getDate() === 1 || d === from) {
        out.push({ label: dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), left: x(d), w: 0 });
      }
    }
    for (let i = 0; i < out.length; i++) out[i]!.w = (i + 1 < out.length ? out[i + 1]!.left : width) - out[i]!.left;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, px]);

  const bar = (opts: {
    kind: 'task' | 'project';
    id: string;
    start: string;
    end: string;
    explicit: boolean;
    color: string;
    soft: string;
    label: string;
    tracked: { date: string; ms: number }[];
    overdueTo?: string | null;
    done?: boolean;
    open: () => void;
  }) => {
    const live = drag && drag.id === opts.id ? shifted(drag) : { s: opts.start, en: opts.end };
    const left = x(live.s);
    const w = (diffDays(live.s, live.en) + 1) * px;
    return (
      <>
        {opts.overdueTo && opts.overdueTo > live.en && (
          <span
            aria-hidden="true"
            className="absolute top-[9px] h-5 rounded-r-[6px]"
            style={{ left: left + w, width: diffDays(live.en, opts.overdueTo) * px, background: 'repeating-linear-gradient(135deg, var(--mt-tag-red-bg) 0 6px, transparent 6px 10px)', borderTop: '1px solid var(--mt-coral)', borderBottom: '1px solid var(--mt-coral)' }}
            title="Overdue"
          />
        )}
        <div
          role="button"
          tabIndex={0}
          aria-label={`${opts.label}: ${dueLabel(live.s)} to ${dueLabel(live.en)}. Drag to move, drag the ends to change the dates.`}
          title={`${opts.label}\n${parse(live.s).toLocaleDateString()} – ${parse(live.en).toLocaleDateString()}${opts.explicit ? '' : '\n(from its schedule and tracked days; drag to set dates)'}`}
          onKeyDown={(e) => e.key === 'Enter' && opts.open()}
          onPointerDown={(e) => onDown(e, opts.kind, opts.id, 'move', opts.start, opts.end)}
          onPointerMove={onMove}
          onPointerUp={onUp(opts.open)}
          className={`group/bar absolute top-[7px] flex h-6 cursor-grab touch-none items-center overflow-hidden rounded-[6px] select-none active:cursor-grabbing ${opts.explicit ? '' : 'border border-dashed'}`}
          style={{ left, width: Math.max(w, px), background: opts.explicit ? opts.soft : 'transparent', borderColor: opts.color, opacity: opts.done ? 0.6 : 1, boxShadow: opts.explicit ? `inset 3px 0 0 ${opts.color}` : undefined }}
        >
          {opts.tracked.map((d) => {
            const i = diffDays(live.s, d.date);
            if (i < 0 || i > diffDays(live.s, live.en)) return null;
            return (
              <span
                key={d.date}
                aria-hidden="true"
                className="absolute top-0 bottom-0"
                style={{ left: i * px, width: px, background: opts.color, opacity: Math.min(0.85, 0.3 + d.ms / (6 * 60 * MINUTE)) }}
                title={`${duration(d.ms)} on ${parse(d.date).toLocaleDateString()}`}
              />
            );
          })}
          {w > 70 && <span className="relative truncate px-2 text-[11px] font-medium text-text">{opts.label}</span>}
          <span
            aria-hidden="true"
            onPointerDown={(e) => onDown(e, opts.kind, opts.id, 'start', opts.start, opts.end)}
            onPointerMove={onMove}
            onPointerUp={onUp(opts.open)}
            className="absolute top-0 bottom-0 left-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100"
            style={{ background: opts.color }}
          />
          <span
            aria-hidden="true"
            onPointerDown={(e) => onDown(e, opts.kind, opts.id, 'end', opts.start, opts.end)}
            onPointerMove={onMove}
            onPointerUp={onUp(opts.open)}
            className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100"
            style={{ background: opts.color }}
          />
        </div>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Zoom" className="flex rounded-field border border-line p-0.5">
          {(['day', 'week', 'month'] as Zoom[]).map((z) => (
            <button
              key={z}
              type="button"
              aria-pressed={zoom === z}
              onClick={() => (setZoom(z), setFrom(addDays(today, -Math.round(SPAN[z] / 4))))}
              className={`min-h-7 rounded-[6px] px-2.5 text-xs font-medium capitalize ${zoom === z ? 'bg-ink text-on-ink' : 'text-text-2 hover:bg-hover'}`}
            >
              {z === 'day' ? 'Days' : z === 'week' ? 'Weeks' : 'Months'}
            </button>
          ))}
        </div>
        <Button size="sm" aria-label="Earlier" onClick={() => setFrom(addDays(from, -Math.round(span / 2)))}>
          <ChevronLeft size={14} aria-hidden="true" />
        </Button>
        <Button size="sm" onClick={() => setFrom(addDays(today, -Math.round(span / 4)))}>
          Today
        </Button>
        <Button size="sm" aria-label="Later" onClick={() => setFrom(addDays(from, Math.round(span / 2)))}>
          <ChevronRight size={14} aria-hidden="true" />
        </Button>
        <label className="ml-2 flex items-center gap-2 text-[13px] text-text-2">
          <input type="checkbox" checked={undated} onChange={(e) => setUndated(e.target.checked)} className="h-4 w-4 accent-[var(--mt-accent)]" />
          Show tasks without dates
        </label>
        <span className="ml-auto flex flex-wrap items-center gap-3 text-xs text-text-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded-[3px] bg-accent-soft shadow-[inset_3px_0_0_var(--mt-accent)]" /> Planned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded-[3px] bg-accent opacity-70" /> Days worked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded-[3px] border border-dashed border-accent" /> No dates yet
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded-[3px]" style={{ background: 'repeating-linear-gradient(135deg, var(--mt-tag-red-bg) 0 4px, transparent 4px 7px)', border: '1px solid var(--mt-coral)' }} /> Overdue
          </span>
        </span>
      </div>

      {data.isLoading ? (
        <div className="h-64 animate-pulse rounded-card bg-sunken" />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing on the timeline yet">
          Give tasks a start or due date (in the task panel, or tick "Show tasks without dates" and click a day), or track time on them; their bars appear here.
        </EmptyState>
      ) : (
        <div ref={scroller} className="mt-themed mt-scroll relative overflow-x-auto rounded-card border border-line bg-surface" aria-label="Timeline">
          <div style={{ width: LEFT + width }} className="relative">
            {/* Header: months and days */}
            <div className="sticky top-0 z-20 flex border-b border-line bg-surface">
              <div className="sticky left-0 z-10 flex shrink-0 items-end border-r border-line bg-surface px-3 pb-1.5 text-xs font-semibold text-text-3" style={{ width: LEFT }}>
                {projectId ? 'Task' : 'Project / task'}
              </div>
              <div className="relative" style={{ width, height: 46 }}>
                {months.map((m) => (
                  <div key={m.left} className="absolute top-0 truncate border-l border-line px-2 pt-1 text-xs font-semibold text-text-2" style={{ left: m.left, width: m.w }}>
                    {m.label}
                  </div>
                ))}
                {days.map((d) => {
                  const dt = parse(d);
                  const show = zoom === 'day' || (zoom === 'week' && dt.getDay() === 1) || (zoom === 'month' && dt.getDate() === 1);
                  if (!show) return null;
                  return (
                    <span key={d} className={`absolute bottom-1 text-center text-[10px] ${d === today ? 'font-bold text-accent-ink' : 'text-text-3'}`} style={{ left: x(d), width: zoom === 'day' ? px : 40 }}>
                      {zoom === 'day' ? `${dt.toLocaleDateString(undefined, { weekday: 'narrow' })} ${dt.getDate()}` : dt.getDate()}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Weekend shading and today line under the rows */}
            <div aria-hidden="true" className="pointer-events-none absolute top-[46px] bottom-0" style={{ left: LEFT, width }}>
              {zoom !== 'month' &&
                days.map((d) => {
                  const wd = parse(d).getDay();
                  return wd === 0 || wd === 6 ? <span key={d} className="absolute top-0 bottom-0 bg-surface-2" style={{ left: x(d), width: px }} /> : null;
                })}
              {today >= from && today <= to && <span className="absolute top-0 bottom-0 z-10 w-0.5 bg-accent" style={{ left: x(today) + px / 2 }} />}
            </div>

            {rows.map((r) => {
              if (r.kind === 'company')
                return (
                  <div key={`c-${r.id}`} className="relative flex border-b border-divider bg-surface-2" style={{ height: 30 }}>
                    <div className="sticky left-0 z-10 flex items-center border-r border-line bg-surface-2 px-3 text-[11px] font-semibold tracking-[0.04em] text-text-3 uppercase" style={{ width: LEFT }}>
                      {r.name}
                    </div>
                  </div>
                );
              if (r.kind === 'project') {
                const p = r.p;
                const color = projectColor(p.id);
                return (
                  <div key={`p-${p.id}`} className="relative flex border-b border-divider" style={{ height: ROW }}>
                    <div className="sticky left-0 z-10 flex items-center gap-1.5 border-r border-line bg-surface px-2 text-[13px] font-semibold" style={{ width: LEFT }}>
                      <button type="button" aria-label={folded[p.id] ? `Show tasks of ${p.name}` : `Hide tasks of ${p.name}`} aria-expanded={!folded[p.id]} onClick={() => setFolded({ ...folded, [p.id]: !folded[p.id] })} className="rounded p-0.5 text-text-3 hover:text-text">
                        {folded[p.id] ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                      </button>
                      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
                      <Link to="/projects/$projectId" params={{ projectId: p.id }} className="min-w-0 truncate text-text no-underline hover:underline">
                        {p.name}
                      </Link>
                    </div>
                    <div className="relative" style={{ width }}>
                      {r.start &&
                        r.end &&
                        bar({
                          kind: 'project',
                          id: p.id,
                          start: r.start,
                          end: r.end,
                          explicit: !!(p.startDate || p.deadline),
                          color,
                          soft: `color-mix(in srgb, ${color} 18%, var(--mt-surface))`,
                          label: p.name,
                          tracked: p.trackedDays,
                          open: () => undefined,
                        })}
                      {p.deadline && (
                        <span aria-hidden="true" className="absolute top-0.5 text-[var(--mt-coral)]" style={{ left: x(p.deadline) + px - 6 }} title={`Deadline ${parse(p.deadline).toLocaleDateString()}`}>
                          <Flag size={12} fill="currentColor" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              }
              const t = r.t;
              const st = statuses.get(t.statusId);
              const v = st ? statusVar(st) : 'todo';
              const done = !!st?.isDone;
              const overdue = !done && t.dueDate && t.dueDate < today ? today : null;
              return (
                <div key={`t-${t.id}`} className="relative flex border-b border-divider hover:bg-surface-2/60" style={{ height: ROW }}>
                  <div className="sticky left-0 z-10 flex items-center gap-2 border-r border-line bg-surface pr-2 text-[13px]" style={{ width: LEFT, paddingLeft: 12 + (projectId ? 0 : 22) + r.depth * 16 }}>
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: `var(--mt-st-${v})` }} />
                    <button type="button" onClick={() => openTaskPanel({ taskId: t.id, projectId: t.projectId })} className={`min-w-0 truncate text-left hover:text-accent-ink hover:underline ${done ? 'text-text-3 line-through' : 'text-text'}`}>
                      {t.name}
                    </button>
                    {t.trackedMs > 0 && <span className="num ml-auto shrink-0 text-[11px] text-text-3">{duration(t.trackedMs)}</span>}
                  </div>
                  <div
                    className="relative"
                    style={{ width }}
                    onClick={(e) => {
                      if (r.span || e.target !== e.currentTarget) return;
                      const day = addDays(from, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / px));
                      void save('task', t.id, day, day);
                    }}
                    title={r.span ? undefined : 'Click a day to schedule this task'}
                  >
                    {r.span
                      ? bar({
                          kind: 'task',
                          id: t.id,
                          start: r.span.start,
                          end: r.span.end,
                          explicit: r.span.explicit,
                          color: `var(--mt-st-${v})`,
                          soft: `var(--mt-chip-${v}-bg)`,
                          label: t.name,
                          tracked: t.trackedDays,
                          overdueTo: overdue,
                          done,
                          open: () => openTaskPanel({ taskId: t.id, projectId: t.projectId }),
                        })
                      : (
                        <span className="pointer-events-none absolute top-[11px] text-[11px] whitespace-nowrap text-text-4" style={{ left: today >= from && today <= to ? x(today) + px + 4 : 8 }}>No dates · click a day</span>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
