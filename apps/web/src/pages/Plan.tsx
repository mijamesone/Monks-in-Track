import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, ExternalLink, MoreHorizontal, Play, Plus, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { openTaskPanel } from '../components/TaskPanel.tsx';
import { Gantt } from '../components/Gantt.tsx';
import { PlanProjectCard, useTasklessProjects } from '../components/ProjectCards.tsx';
import { Button, EmptyState, StatusChip, StatusRing, Tag, dueTone, projectColor, statusVar } from '../components/ui.tsx';
import { useStartTimer } from '../lib/actions.ts';
import { patch, post } from '../lib/api.ts';
import { useCompany } from '../lib/company.tsx';
import { clock, dueLabel, duration, MINUTE } from '../lib/format.ts';
import { useAction, useCatalog, useNow, usePlanBoard, useProjects, useTimer, type PlanBoard } from '../lib/queries.ts';
import type { Bucket, Task } from '../lib/types.ts';

type Column = { id: Bucket; title: string; empty: string; color: string; col: string };
const COLUMNS: Column[] = [
  { id: 'backlog', title: 'To Do', empty: 'Nothing to do yet.', color: 'var(--mt-group-backlog)', col: 'var(--mt-col-todo)' },
  { id: 'this_week', title: 'This Week', empty: 'Nothing planned for this week yet.', color: 'var(--mt-group-week)', col: 'var(--mt-col-review)' },
  { id: 'today', title: 'Today', empty: 'Nothing planned for today; drag from This Week or To Do.', color: 'var(--mt-group-today)', col: 'var(--mt-col-progress)' },
];
/** The list reads top-down: what you do now first. */
const LIST_ORDER: Bucket[] = ['today', 'this_week', 'backlog'];
const VIEW_KEY = 'mt.plan.view';
type View = 'list' | 'board' | 'gantt';
const readView = (): View => {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'board' || v === 'gantt' ? v : 'list';
  } catch {
    return 'list';
  }
};

/** Plan (spec screen 2): To Do, This Week and Today across projects. The top of Today is your first focus. */
export function Plan() {
  const qc = useQueryClient();
  const { companyId } = useCompany();
  const company = companyId === 'all' ? undefined : companyId;
  const board = usePlanBoard(company);
  const catalog = useCatalog();
  const projects = useProjects();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ bucket: Bucket; index: number } | null>(null);
  const [view, setView] = useState(readView);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* not remembered */
    }
  }, [view]);
  const dragging = useRef<string[]>([]);
  const boardKey = ['plan', 'board', company ?? 'all'] as const;

  const statuses = useMemo(() => new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s])), [catalog.data]);
  const projectMap = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p])), [projects.data]);
  const s = catalog.data?.settings;
  const capacityMinutes = s ? s.fullDayMinutes - s.lunchMinutes : 480;
  const isOpen = (t: Task) => {
    const st = statuses.get(t.statusId);
    return !!st && !st.isDone && !st.isRejected;
  };

  const data = board.data;
  const q = query.trim().toLowerCase();
  const matches = (t: Task) => {
    if (!q) return true;
    const p = projectMap.get(t.projectId);
    return [t.name, t.hulyKey ?? '', p?.name ?? '', p?.reportName ?? '', data?.parents[t.parentId ?? ''] ?? ''].some((x) => x.toLowerCase().includes(q));
  };
  const columnOf = (id: string): Bucket | null => {
    if (!data) return null;
    for (const c of COLUMNS) if (data.columns[c.id].some((t) => t.id === id)) return c.id;
    return null;
  };

  /** Moves tasks optimistically; on failure the board snaps back and says so. */
  const move = async (ids: string[], bucket: Bucket, index?: number) => {
    if (!data || !ids.length) return;
    setError(null);
    const crossing = ids.some((id) => columnOf(id) !== bucket);
    const withKids = crossing && ids.some((id) => (data.subtaskCounts[id] ?? 0) > 0);
    const withSubtasks = withKids ? window.confirm('Move their open subtasks too?') : false;
    const before = data;
    const all = Object.values(data.columns).flat();
    const moving = ids.map((id) => all.find((t) => t.id === id)).filter((t): t is Task => !!t);
    const next: PlanBoard = { ...data, columns: { backlog: [], this_week: [], today: [] } };
    for (const c of COLUMNS) next.columns[c.id] = data.columns[c.id].filter((t) => !ids.includes(t.id));
    const target = next.columns[bucket];
    const at = Math.max(0, Math.min(index ?? target.length, target.length));
    next.columns[bucket] = [...target.slice(0, at), ...moving.map((t) => ({ ...t, planBucket: bucket })), ...target.slice(at)];
    qc.setQueryData(boardKey, next);
    // Anchor on the task it lands before (or the end): the stored column also holds tasks the board hides.
    const beforeTaskId = target[at]?.id ?? null;
    try {
      await post('/api/plan/move', { taskIds: ids, bucket, beforeTaskId, withSubtasks, ...(beforeTaskId ? {} : { index: Number.MAX_SAFE_INTEGER }) });
    } catch (e) {
      qc.setQueryData(boardKey, before);
      setError(`Could not move: ${e instanceof Error ? e.message : 'unknown error'}. The board was put back.`);
    } finally {
      void qc.invalidateQueries({ queryKey: ['plan'] });
    }
  };

  const completeMany = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const ordered = (ids: string[]) => (data ? Object.values(data.columns).flat().map((t) => t.id).filter((id) => ids.includes(id)) : ids);

  const onDragStart = (e: DragEvent, id: string) => {
    const ids = selected.includes(id) ? ordered(selected) : [id];
    dragging.current = ids;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ids.join(','));
  };
  const indexAt = (e: DragEvent<HTMLElement>, bucket: Bucket) => {
    const cards = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-task-id]')].filter((el) => !dragging.current.includes(el.dataset.taskId!));
    const i = cards.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    // Index among the column's tasks once the moving ones are taken out (hidden-by-search tasks count too).
    const visible = i === -1 ? cards.length : i;
    const col = (data?.columns[bucket] ?? []).filter((t) => !dragging.current.includes(t.id));
    if (visible >= cards.length) return col.length;
    const anchor = cards[visible]!.dataset.taskId!;
    return col.findIndex((t) => t.id === anchor);
  };

  const todayOpen = (data?.columns.today ?? []).filter(isOpen);
  const todayMinutes = todayOpen.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
  const over = todayMinutes > capacityMinutes;

  /** Drag-and-drop for a column (board) or a group (list): same rules either way. */
  const dropZone = (c: Column) => ({
    'aria-label': c.title,
    onDragOver: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const index = indexAt(e, c.id);
      if (drop?.bucket !== c.id || drop.index !== index) setDrop({ bucket: c.id, index });
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      const ids = dragging.current.length ? dragging.current : e.dataTransfer.getData('text/plain').split(',').filter(Boolean);
      const index = indexAt(e, c.id);
      setDrop(null);
      dragging.current = [];
      setSelected([]);
      void move(ids, c.id, index);
    },
  });

  const items = (c: Column, render: (props: ItemProps) => ReactNode) => {
    if (!data) return null;
    const tasks = data.columns[c.id];
    const shown = tasks.filter(matches);
    const rest = tasks.filter((x) => !dragging.current.includes(x.id));
    return (
      <>
        {shown.length === 0 && !(c.id === 'backlog' && taskless.length) && <li className="px-2 py-5 text-center text-[13px] text-text-3">{q ? 'No tasks match the filter.' : c.empty}</li>}
        {shown.map((t) => {
          const realIndex = tasks.findIndex((x) => x.id === t.id);
          return render({
            task: t,
            bucket: c.id,
            parentName: t.parentId ? data.parents[t.parentId] : undefined,
            subtasks: data.subtaskCounts[t.id] ?? 0,
            selected: selected.includes(t.id),
            showDropLine: drop?.bucket === c.id && drop.index === rest.findIndex((x) => x.id === t.id),
            onToggle: () => toggle(t.id),
            onDragStart: (e) => onDragStart(e, t.id),
            onDragEnd: () => {
              dragging.current = [];
              setDrop(null);
            },
            onMove: (bucket) => void move([t.id], bucket),
            onUp: realIndex > 0 ? () => void move([t.id], c.id, realIndex - 1) : undefined,
            onDown: realIndex < tasks.length - 1 ? () => void move([t.id], c.id, realIndex + 1) : undefined,
          });
        })}
        {drop?.bucket === c.id && drop.index >= rest.length && <li aria-hidden="true" className="h-0.5 rounded-full bg-accent" />}
      </>
    );
  };
  const addTo = (c: Column, className: string) => (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent('mt:quick-add', { detail: { bucket: c.id } }))}>
      <Plus size={14} aria-hidden="true" /> Add to {c.title}
    </button>
  );
  const openStats = (c: Column) => {
    const tasks = data?.columns[c.id] ?? [];
    const open = tasks.filter(isOpen);
    const est = open.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
    return { count: open.length, est };
  };

  // New projects (no open tasks yet) show in To Do as cards, so they are never invisible here.
  const taskless = useTasklessProjects({ company: true, query });

  const tab = (v: View, label: string, color: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === v}
      onClick={() => setView(v)}
      className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[13px] ${view === v ? 'border-text font-semibold text-text' : 'border-transparent font-medium text-text-2 hover:text-text'}`}
    >
      <span aria-hidden="true" className="h-3.5 w-3.5 rounded-[4px]" style={{ background: color }} />
      {label}
    </button>
  );

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 pb-20">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span aria-hidden="true" className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-accent text-[10px] font-bold text-white">P</span>
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.01em]">Plan</h1>
          <span className="text-text-3">Drag tasks between groups, or select several and move them together. The top of Today is your first focus.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line">
          <div role="tablist" aria-label="View" className="flex">
            {tab('list', 'List', 'var(--mt-accent)')}
            {tab('board', 'Board', '#3898ec')}
            {tab('gantt', 'Gantt', 'var(--mt-coral)')}
          </div>
          <span className="flex-1" />
          <span
            role="status"
            aria-label="Today's planned time"
            className={`num mb-1.5 rounded-chip px-2.5 py-1 text-xs font-medium ${over ? 'bg-amber text-on-fill' : 'bg-sunken text-text-2'}`}
          >
            Today {duration(todayMinutes * MINUTE)} of {duration(capacityMinutes * MINUTE)}
            {over ? ' · over capacity' : ''}
          </span>
          <label className="mb-1.5 flex min-h-[30px] items-center gap-1.5 rounded-field border border-line bg-surface px-2.5 text-text-3 focus-within:border-accent">
            <Search size={13} aria-hidden="true" />
            <input
              aria-label="Filter tasks"
              placeholder="Filter by task, project or Huly key"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-60 border-0 bg-transparent text-xs text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
            />
          </label>
          <Button size="sm" variant="primary" className="mb-1.5 min-h-[30px] text-xs" onClick={() => window.dispatchEvent(new CustomEvent('mt:quick-add', { detail: { bucket: 'today' } }))}>
            Add Task
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-card bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {board.isLoading || !data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {COLUMNS.map((c) => (
            <div key={c.id} className="h-72 animate-pulse rounded-card bg-sunken" aria-label="Loading" />
          ))}
        </div>
      ) : view === 'gantt' ? (
        <Gantt />
      ) : view === 'board' ? (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-3">
          {COLUMNS.map((c) => {
            const { count, est } = openStats(c);
            return (
              <section
                key={c.id}
                {...dropZone(c)}
                style={{ background: c.col }}
                className={`mt-themed flex min-h-[200px] flex-col gap-2 rounded-card p-2.5 transition-shadow ${drop?.bucket === c.id ? 'ring-2 ring-accent' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 px-1 pt-0.5 pb-1">
                  <h2 className="m-0 flex items-center gap-2 text-[13px] font-semibold">
                    <GroupPill color={c.color}>{c.title}</GroupPill>
                    <span className="num font-medium text-text-3">{count}</span>
                  </h2>
                  <span className="num text-xs text-text-3">{est ? duration(est * MINUTE) : ''}</span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {items(c, (props) => <PlanCard key={props.task.id} {...props} />)}
                  {c.id === 'backlog' && taskless.map((p) => <PlanProjectCard key={p.id} project={p} board />)}
                </ul>
                {addTo(c, 'mt-0.5 inline-flex min-h-8 items-center gap-1.5 self-start rounded-field px-2 text-[13px] font-medium text-text-3 hover:bg-surface hover:text-text')}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-5 overflow-x-auto">
          {LIST_ORDER.map((id) => {
            const c = COLUMNS.find((x) => x.id === id)!;
            const { count, est } = openStats(c);
            const isFolded = !!folded[c.id] && !q;
            return (
              <section key={c.id} {...dropZone(c)} className={`flex min-w-[820px] flex-col rounded-field ${drop?.bucket === c.id ? 'bg-accent-soft/40' : ''}`}>
                <div className="flex items-center gap-2.5 py-1.5">
                  <button
                    type="button"
                    aria-expanded={!isFolded}
                    aria-label={`${isFolded ? 'Show' : 'Hide'} ${c.title}`}
                    onClick={() => setFolded({ ...folded, [c.id]: !folded[c.id] })}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-text-3 hover:bg-hover"
                  >
                    {isFolded ? <ChevronRight size={13} strokeWidth={2.5} aria-hidden="true" /> : <ChevronDown size={13} strokeWidth={2.5} aria-hidden="true" />}
                  </button>
                  <h2 className="m-0 flex items-center gap-2.5 text-[13px] font-normal">
                    <GroupPill color={c.color}>{c.title}</GroupPill>
                    <span className="num text-text-3">{count}</span>
                    {est > 0 && <span className="num text-text-3">· {duration(est * MINUTE)}</span>}
                  </h2>
                </div>
                {!isFolded && (
                  <>
                    <div className={`${LIST_GRID} border-b border-line px-2 py-1.5 text-xs text-text-3`}>
                      <span />
                      <span>Name</span>
                      <span>Project</span>
                      <span>Huly</span>
                      <span>Status</span>
                      <span>Due</span>
                      <span className="text-right">Estimate</span>
                      <span />
                    </div>
                    <ul className="m-0 flex list-none flex-col p-0">
                      {items(c, (props) => <PlanRow key={props.task.id} {...props} />)}
                      {c.id === 'backlog' && taskless.map((p) => <PlanProjectCard key={p.id} project={p} />)}
                    </ul>
                    {addTo(c, 'mt-1 inline-flex min-h-8 items-center gap-1.5 self-start rounded-field px-2 text-[13px] font-medium text-text-3 hover:bg-hover hover:text-text')}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
      {!board.isLoading && data && Object.values(data.columns).every((c) => c.length === 0) && (
        <EmptyState title="Nothing to plan yet">Add tasks to your projects, or press Q to add one here.</EmptyState>
      )}

      {selected.length > 0 && (
        <div
          role="toolbar"
          aria-label="Selected tasks"
          className="fixed bottom-7 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-[10px] bg-[#0a0a0a] p-1.5 text-[13px] text-[#fafafa] shadow-[var(--mt-shadow-pop)]"
        >
          <span className="inline-flex items-center gap-2 rounded-[6px] border border-[#404040] py-1 pr-1 pl-2.5 font-medium">
            {selected.length} selected
            <button type="button" aria-label="Clear selection" onClick={() => setSelected([])} className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] hover:bg-[#262626]">
              <X size={12} aria-hidden="true" />
            </button>
          </span>
          <span className="px-1.5 text-[#a3a3a3]">Move to</span>
          {LIST_ORDER.map((id) => {
            const c = COLUMNS.find((x) => x.id === id)!;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => void move(ordered(selected), c.id).then(() => setSelected([]))}
                className="min-h-8 rounded-[6px] px-2.5 font-medium hover:bg-[#262626]"
              >
                {c.title}
              </button>
            );
          })}
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-[#404040]" />
          <button
            type="button"
            onClick={() => {
              for (const id of selected) completeMany.mutate({ id });
              setSelected([]);
            }}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-[6px] px-2.5 font-medium hover:bg-[#262626]"
          >
            <Check size={13} aria-hidden="true" /> Mark done
          </button>
        </div>
      )}
    </div>
  );
}

const LIST_GRID = 'grid grid-cols-[28px_minmax(0,1fr)_180px_96px_124px_90px_64px_96px] items-center gap-2';

function GroupPill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-chip px-2 py-1 text-[11px] font-semibold tracking-[0.02em] text-white uppercase" style={{ background: color }}>
      <StatusRing color="currentColor" size={10} />
      {children}
    </span>
  );
}

type ItemProps = {
  task: Task;
  bucket: Bucket;
  parentName?: string;
  subtasks: number;
  selected: boolean;
  showDropLine: boolean;
  onToggle: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  onMove: (b: Bucket) => void;
  onUp?: () => void;
  onDown?: () => void;
};

/** What both views need for one task. */
function useTaskBits(task: Task) {
  const catalog = useCatalog();
  const projects = useProjects();
  const timer = useTimer();
  const { start } = useStartTimer();
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const status = catalog.data?.statuses.find((s) => s.id === task.statusId);
  const project = projects.data?.find((p) => p.id === task.projectId);
  return {
    /** A click on the card itself (not on its buttons, checkbox or links) opens the task in its project. */
    openOnClick: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, input, a, select, label, textarea')) return;
      openTaskPanel({ taskId: task.id, projectId: task.projectId });
    },
    status,
    project,
    projectName: project?.reportName || project?.name || 'Project',
    done: !!status?.isDone,
    running: timer.data?.running?.taskId === task.id,
    start: () => start({ projectId: task.projectId, taskId: task.id }),
    complete: () => complete.mutate({ id: task.id }),
  };
}

function RowActions({ task, bits, more, setMore }: { task: Task; bits: ReturnType<typeof useTaskBits>; more: boolean; setMore: (v: boolean) => void }) {
  if (bits.done) return <span />;
  const btn = 'inline-flex h-[30px] w-[30px] items-center justify-center rounded-field border border-line bg-surface text-text hover:bg-hover disabled:opacity-60';
  return (
    <span className="flex shrink-0 justify-end gap-1">
      <button type="button" className={`${btn} ${bits.running ? '!border-accent-line !bg-accent-soft !text-accent-ink' : ''}`} aria-label={`Start timer on ${task.name}`} disabled={bits.running} onClick={bits.start}>
        <Play size={11} fill="currentColor" aria-hidden="true" />
      </button>
      <button type="button" className={btn} aria-label={`Mark ${task.name} done`} onClick={bits.complete}>
        <Check size={13} aria-hidden="true" />
      </button>
      <button type="button" className={btn} aria-label={`More for ${task.name}`} aria-expanded={more} onClick={() => setMore(!more)}>
        <MoreHorizontal size={13} aria-hidden="true" />
      </button>
    </span>
  );
}

function MoreTools({ task, bucket, onMove, onUp, onDown }: Pick<ItemProps, 'task' | 'bucket' | 'onMove' | 'onUp' | 'onDown'>) {
  const qc = useQueryClient();
  const setDate = async (value: string) => {
    await patch(`/api/tasks/${task.id}`, { plannedDate: value || null });
    void qc.invalidateQueries({ queryKey: ['plan'] });
  };
  return (
    <div className="flex flex-col gap-2 border-t border-divider pt-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-text-3">Move to</span>
        {COLUMNS.filter((c) => c.id !== bucket).map((c) => (
          <Button key={c.id} size="sm" onClick={() => onMove(c.id)}>
            {c.title}
          </Button>
        ))}
        <span className="ml-auto flex gap-1">
          <Button size="sm" className="px-2" aria-label={`Move ${task.name} up`} disabled={!onUp} onClick={onUp}>
            <ArrowUp size={13} aria-hidden="true" />
          </Button>
          <Button size="sm" className="px-2" aria-label={`Move ${task.name} down`} disabled={!onDown} onClick={onDown}>
            <ArrowDown size={13} aria-hidden="true" />
          </Button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`date-${task.id}`} className="text-xs text-text-3">
          Scheduled for
        </label>
        <input
          id={`date-${task.id}`}
          type="date"
          defaultValue={task.plannedDate ?? ''}
          onChange={(e) => void setDate(e.target.value)}
          className="mt-themed min-h-8 rounded-field border border-line bg-surface px-2 text-[13px] text-text"
        />
        {task.hulyUrl && (
          <a href={task.hulyUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:underline">
            <ExternalLink size={12} aria-hidden="true" /> Open in Huly
          </a>
        )}
      </div>
    </div>
  );
}

const due = (t: Task) => (t.dueDate ? { label: dueLabel(t.dueDate), color: dueTone(new Date(`${t.dueDate}T00:00`).getTime()) } : null);

/** List view row: Name, Project, Huly, Status, Due, Estimate. */
function PlanRow(props: ItemProps) {
  const { task, parentName, subtasks, selected, showDropLine, onToggle, onDragStart, onDragEnd } = props;
  const bits = useTaskBits(task);
  const [more, setMore] = useState(false);
  const d = due(task);
  return (
    <>
      {showDropLine && <li aria-hidden="true" className="h-0.5 rounded-full bg-accent" />}
      <li
        data-task-id={task.id}
        draggable={!bits.done}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        aria-label={task.name}
        onClick={bits.openOnClick}
        className={`group border-b border-divider px-2 text-sm ${bits.running ? 'mt-running bg-[var(--mt-col-progress)] shadow-[inset_3px_0_0_var(--mt-accent)]' : selected ? 'bg-[var(--mt-col-progress)]' : 'hover:bg-surface-2'} ${bits.done ? 'cursor-pointer' : 'cursor-pointer active:cursor-grabbing'}`}
      >
        <div className={`${LIST_GRID} min-h-11 py-1.5`}>
          <input type="checkbox" aria-label={`Select ${task.name}`} checked={selected} onChange={onToggle} disabled={bits.done} className="size-4 accent-[var(--mt-accent)]" />
          <span className="flex min-w-0 items-center gap-2">
            <StatusRing color={bits.status ? `var(--mt-st-${statusVar(bits.status)})` : 'var(--mt-text-4)'} done={bits.done} />
            <span className="flex min-w-0 flex-col">
              {parentName && <span className="truncate text-xs text-text-3">{parentName} ›</span>}
              <TaskLink task={task} className={`truncate ${bits.done ? 'text-text-3 line-through' : ''}`} />
            </span>
            {subtasks > 0 && <span className="shrink-0 text-xs text-text-3">{subtasks} open subtask{subtasks > 1 ? 's' : ''}</span>}
            {task.plannedDate && <span className="shrink-0 text-xs text-text-3">on {task.plannedDate}</span>}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text-2">
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: projectColor(task.projectId) }} />
            <span className="truncate">{bits.projectName}</span>
          </span>
          <span>{task.hulyKey ? <Tag tone="purple">{task.hulyKey}</Tag> : null}</span>
          <span>
            <StatusChip status={bits.status} />
          </span>
          <span className="text-[13px]" style={d ? { color: d.color } : undefined}>
            {d?.label ?? <span className="text-text-4">—</span>}
          </span>
          <span className="num text-right text-[13px] text-text-2">{task.estimateMinutes ? duration(task.estimateMinutes * MINUTE) : ''}</span>
          <RowActions task={task} bits={bits} more={more} setMore={setMore} />
        </div>
        {bits.running && (
          <div className="pb-2 pl-9 lg:max-w-[460px]">
            <RunningStrip task={task} />
          </div>
        )}
        {more && !bits.done && (
          <div className="pb-2.5 pl-9">
            <MoreTools {...props} />
          </div>
        )}
      </li>
    </>
  );
}

/** Board view card on a tinted column. */
function PlanCard(props: ItemProps) {
  const { task, parentName, subtasks, selected, showDropLine, onToggle, onDragStart, onDragEnd } = props;
  const bits = useTaskBits(task);
  const [more, setMore] = useState(false);
  const d = due(task);
  return (
    <>
      {showDropLine && <li aria-hidden="true" className="h-0.5 rounded-full bg-accent" />}
      <li
        data-task-id={task.id}
        draggable={!bits.done}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        aria-label={task.name}
        onClick={bits.openOnClick}
        className={`group rounded-field border px-3 py-2.5 text-sm shadow-[var(--mt-shadow)] transition-colors ${
          bits.running ? 'mt-running border-accent-line bg-[var(--mt-col-progress)] shadow-[inset_3px_0_0_var(--mt-accent)]' : 'bg-surface hover:border-[var(--mt-text-4)]'
        } ${selected ? '!border-accent ring-1 ring-accent' : bits.running ? '' : 'border-line'} ${bits.done ? 'cursor-pointer opacity-70' : 'cursor-pointer active:cursor-grabbing'}`}
      >
        <div className="flex items-start gap-2.5">
          <input type="checkbox" aria-label={`Select ${task.name}`} checked={selected} onChange={onToggle} disabled={bits.done} className="mt-0.5 size-4 accent-[var(--mt-accent)]" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="min-w-0">
              {parentName && <div className="truncate text-xs text-text-3">{parentName} ›</div>}
              <TaskLink task={task} className={`block leading-snug font-medium ${bits.done ? 'text-text-3 line-through' : ''}`} />
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-text-3">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: projectColor(task.projectId) }} />
                <span className="truncate">{bits.projectName}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusChip status={bits.status} />
              {task.hulyKey && <Tag tone="purple">{task.hulyKey}</Tag>}
              {subtasks > 0 && <span className="text-xs text-text-3">{subtasks} open subtask{subtasks > 1 ? 's' : ''}</span>}
              {task.plannedDate && <span className="text-xs text-text-3">on {task.plannedDate}</span>}
              {d && (
                <span className="text-xs font-medium" style={{ color: d.color }}>
                  {d.label}
                </span>
              )}
              <span className="num ml-auto text-xs text-text-2">{task.estimateMinutes ? duration(task.estimateMinutes * MINUTE) : ''}</span>
            </div>
          </div>
        </div>
        {bits.running && (
          <div className="mt-2.5">
            <RunningStrip task={task} />
          </div>
        )}
        <div className="mt-2 flex justify-end empty:hidden">
          <RowActions task={task} bits={bits} more={more} setMore={setMore} />
        </div>
        {more && !bits.done && (
          <div className="mt-2.5">
            <MoreTools {...props} />
          </div>
        )}
      </li>
    </>
  );
}

/** Live line on the running task: time today and the estimate bar with moving stripes. */
function RunningStrip({ task }: { task: Task }) {
  const timer = useTimer();
  const now = useNow(timer.data?.now);
  const r = timer.data?.running;
  const ctx = timer.data?.runningContext;
  if (!r || !ctx || r.taskId !== task.id) return null;
  const elapsed = now - r.startedAt;
  const today = ctx.todayPriorMs + elapsed;
  const est = ctx.estimateMinutes ? ctx.estimateMinutes * MINUTE : null;
  const used = ctx.priorMs + elapsed;
  const over = est !== null && used > est;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-chip bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-on-accent">
          <span className="mt-live-dot" aria-hidden="true" /> Running
        </span>
        <span className="num font-semibold text-text">{clock(today)}</span>
        {est !== null && <span className={`num ml-auto ${over ? 'font-medium text-danger' : 'text-text-3'}`}>{over ? `${clock(used - est)} over` : `${clock(est - used)} left`}</span>}
      </div>
      {est !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--mt-accent-line)]">
          <div className="mt-progress-live h-1.5 rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, (used / est) * 100)}%`, background: over ? 'var(--mt-coral)' : 'var(--mt-accent)' }} />
        </div>
      )}
    </div>
  );
}

/** The task name opens the task panel (keyboard users get the same as a card click). */
function TaskLink({ task, className }: { task: Task; className: string }) {
  return (
    <button
      type="button"
      draggable={false}
      onClick={() => openTaskPanel({ taskId: task.id, projectId: task.projectId })}
      className={`${className} min-w-0 cursor-pointer text-left text-text hover:text-accent-ink hover:underline`}
    >
      {task.name}
    </button>
  );
}
