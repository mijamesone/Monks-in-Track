import { useQueryClient } from '@tanstack/react-query';
import { Reorder } from 'motion/react';
import { ArrowDown, ArrowUp, Check, ChevronDown, GripVertical, Plus, X } from 'lucide-react';
import { leaveEarlyNote } from '@monkstracker/core';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { patch, post } from '../lib/api.ts';
import { duration, signedMinutes, timeOfDay, MINUTE } from '../lib/format.ts';
import { keys, useCatalog, useMakeUp, useMutate, usePlan, usePlanBoard, useProjectTasks, useProjects, useTimer, useWorkday, useWorkdayReview } from '../lib/queries.ts';
import type { MakeUpWhen, Task, WorkdaySummary } from '../lib/types.ts';
import { celebrate } from './Celebration.tsx';
import { Dialog } from './Dialog.tsx';
import { EstimateInput } from './EstimatePicker.tsx';
import { Field, Select, TextInput, TimeInput, minutesText, parseClock, parseMinutes } from './fields.tsx';
import { BlockerPicker } from './BlockerPicker.tsx';
import { DraftNotice } from './DraftNotice.tsx';
import { clearDrafts, hasDrafts, useDraftState } from '../lib/drafts.ts';
import { ReportComposer } from './ReportComposer.tsx';
import { Button, Chip, CompanyDot, ProjectTile, StatusChip, companyColor, projectColor } from './ui.tsx';
import { usePlanProject, useTasklessProjects } from './ProjectCards.tsx';

interface Flows {
  openStart: () => void;
  openEnd: () => void;
  openMessage: (type: 'morning' | 'evening', workdayId: string) => void;
}

const FlowsContext = createContext<Flows>({ openStart: () => {}, openEnd: () => {}, openMessage: () => {} });
export const useWorkdayFlows = () => useContext(FlowsContext);

/** Hosts the Start Workday and End Workday wizards so any screen can open them. */
export function WorkdayFlowsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<null | 'start' | 'end'>(null);
  const [message, setMessage] = useState<null | { type: 'morning' | 'evening'; workdayId: string }>(null);
  const flows = useMemo<Flows>(
    () => ({ openStart: () => setOpen('start'), openEnd: () => setOpen('end'), openMessage: (type, workdayId) => setMessage({ type, workdayId }) }),
    [],
  );
  return (
    <FlowsContext.Provider value={flows}>
      {children}
      {open === 'start' && <StartWorkdayWizard onClose={() => setOpen(null)} />}
      {open === 'end' && <EndWorkdayWizard onClose={() => setOpen(null)} />}
      <Dialog open={!!message} onClose={() => setMessage(null)} title={message?.type === 'evening' ? 'Evening message' : 'Morning message'} width={720}>
        {message && <ReportComposer params={{ type: message.type, workdayId: message.workdayId }} />}
      </Dialog>
    </FlowsContext.Provider>
  );
}

/** "HH:MM" on the same local day as `base`. */
function onDayOf(base: number, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const d = new Date(base);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
}

function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Steps">
      {steps.map((s, i) => (
        <li
          key={s}
          aria-current={i === current ? 'step' : undefined}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-semibold ${
            i === current ? 'bg-accent text-on-accent' : i < current ? 'bg-accent-soft text-accent-ink' : 'bg-surface-2 text-text-3'
          }`}
        >
          <span className="num">{i + 1}</span> {s}
        </li>
      ))}
    </ol>
  );
}

function useTaskMeta() {
  const catalog = useCatalog();
  const projects = useProjects();
  const statuses = new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s]));
  const projectMap = new Map((projects.data ?? []).map((p) => [p.id, p]));
  const companies = catalog.data?.companies ?? [];
  const dot = (t: Task) => {
    const p = projectMap.get(t.projectId);
    const ci = companies.findIndex((c) => c.id === p?.companyId);
    return companyColor(companies[ci], Math.max(0, ci));
  };
  const projectName = (t: Task) => {
    const p = projectMap.get(t.projectId);
    return p?.reportName || p?.name || '';
  };
  const isOpen = (t: Task) => {
    const s = statuses.get(t.statusId);
    return !!s && !s.isDone && !s.isRejected;
  };
  return { statuses, dot, projectName, isOpen };
}

function TaskLine({ task, parentName, children }: { task: Task; parentName?: string; children?: ReactNode }) {
  const meta = useTaskMeta();
  return (
    <div className="flex min-h-10 items-center gap-3 text-sm">
      <CompanyDot color={meta.dot(task)} />
      <span className="min-w-0 flex-1 truncate">
        {parentName && <span className="text-text-3">{parentName} › </span>}
        {task.name}
      </span>
      <span className="hidden max-w-[160px] truncate text-xs text-text-3 sm:inline">{meta.projectName(task)}</span>
      {task.hulyKey && <span className="hidden text-xs text-text-3 md:inline">{task.hulyKey}</span>}
      <StatusChip status={meta.statuses.get(task.statusId)} />
      {children}
    </div>
  );
}

export function CheckInEditor({ summary }: { summary: WorkdaySummary }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(timeOfDay(summary.workday.checkInAt));
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const v = parseClock(value);
    if (!v) return setError('Use 24-hour time, e.g. 09:00.');
    try {
      await patch(`/api/workday/${summary.workday.id}/check-in`, { checkInAt: onDayOf(summary.workday.checkInAt, v) });
      setEditing(false);
      setError(null);
      void qc.invalidateQueries({ queryKey: keys.workday });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the check-in time.');
    }
  };
  if (!editing)
    return (
      <span className="text-sm text-text-2">
        Checked in at <strong className="num text-text">{timeOfDay(summary.workday.checkInAt)}</strong>{' '}
        <button type="button" className="font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => setEditing(true)}>
          Edit
        </button>
      </span>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="check-in-time" className="text-text-2">
        Check-in time
      </label>
      <TimeInput id="check-in-time" value={value} onChange={setValue} className="w-32" />
      <Button size="sm" variant="primary" onClick={() => void save()}>
        Save
      </Button>
      <Button size="sm" onClick={() => setEditing(false)}>
        Cancel
      </Button>
      {error && <span className="w-full text-danger">{error}</span>}
    </span>
  );
}

/**
 * Warns when the check-in time does not fit your work: later than now, or later than your first timer
 * (that time would not count in the workday). One click moves check-in to fix it.
 */
export function CheckInWarning({ summary }: { summary: WorkdaySummary }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const now = Date.now();
  const checkIn = summary.workday.checkInAt;
  const first = summary.firstEntryAt;
  if (summary.workday.checkOutAt !== null) return null;
  const inFuture = checkIn > now;
  const afterFirst = first !== null && first < checkIn;
  if (!inFuture && !afterFirst) return null;
  const target = afterFirst ? first! : Math.floor(now / MINUTE) * MINUTE;
  const fix = async () => {
    try {
      await patch(`/api/workday/${summary.workday.id}/check-in`, { checkInAt: target });
      setError(null);
      void qc.invalidateQueries({ queryKey: keys.workday });
      void qc.invalidateQueries({ queryKey: ['workday-review'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the check-in time.');
    }
  };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-field bg-amber px-4 py-3 text-sm text-on-fill">
      <span className="min-w-0 flex-1">
        {afterFirst
          ? `Your check-in is ${timeOfDay(checkIn)}, but your first timer started at ${timeOfDay(first!)}. Work before check-in does not count in today’s workday.`
          : `Your check-in (${timeOfDay(checkIn)}) is later than now (${timeOfDay(now)}).`}
        {error && <span className="block font-semibold">{error}</span>}
      </span>
      <Button size="sm" variant="primary" onClick={() => void fix()}>
        Move check-in to {timeOfDay(target)}
      </Button>
    </div>
  );
}

/** Flow 1: check-in is saved the moment this opens; then carry over, focus, blocker and the morning message. */
function StartWorkdayWizard({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const workday = useWorkday();
  const today = usePlan('today');
  const week = usePlan('this_week');
  const backlog = usePlan('backlog');
  const meta = useTaskMeta();
  // What you choose is kept as a draft for today: closing by clicking outside keeps it.
  const draft = `start.${new Date().toDateString()}.`;
  const [restored, setRestored] = useState(() => hasDrafts(draft));
  const k = (field: string) => draft + field;
  const [step, setStep] = useDraftState(k('step'), 0);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const [carry, setCarry] = useDraftState<Task[] | null>(k('carry'), null);
  const [tickedList, setTickedList] = useDraftState<string[]>(k('ticked'), []);
  const ticked = useMemo(() => new Set(tickedList), [tickedList]);
  const setTicked = (next: Set<string>) => setTickedList([...next]);
  const [focus, setFocus] = useDraftState<string[]>(k('focus'), []);
  const [blocker, setBlocker] = useDraftState(k('blocker'), '');
  const [showBacklog, setShowBacklog] = useDraftState(k('showBacklog'), false);
  const [saving, setSaving] = useState(false);

  const summary = workday.data?.workday ?? null;
  const running = summary && !summary.workday.checkOutAt ? summary : null;

  // Start the workday once (check-in = now), unless it is already running.
  useEffect(() => {
    if (started.current || workday.isLoading || !workday.data) return;
    started.current = true;
    if (running) return;
    if (summary?.workday.checkOutAt) {
      setError('Today’s workday has already ended. Reopen it from the dashboard to continue.');
      return;
    }
    post('/api/workday/start', {})
      .then(() => qc.invalidateQueries({ queryKey: keys.workday }))
      .catch((e: Error) => setError(e.message));
  }, [workday.isLoading, workday.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Snapshot the unfinished Today tasks, all ticked. Coming back to a saved draft, tasks added to Today
  // since then join the list (ticked), so a draft from earlier in the day never hides them.
  useEffect(() => {
    if (!today.data || !meta.statuses.size) return;
    const open = today.data.filter(meta.isOpen);
    if (carry === null) {
      setCarry(open);
      setTicked(new Set(open.map((t) => t.id)));
      if (running?.workday.morningBlocker) setBlocker(running.workday.morningBlocker);
      return;
    }
    const added = open.filter((t) => !carry.some((c) => c.id === t.id) && !focus.includes(t.id));
    if (!added.length) return;
    setCarry([...carry, ...added]);
    setTicked(new Set([...tickedList, ...added.map((t) => t.id)]));
  }, [today.data, meta.statuses.size, carry === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const board = usePlanBoard();
  // Subtasks added from a dropdown may not be in any plan list yet; remember them so focus can show them.
  const [picked, setPicked] = useDraftState<Task[]>(k('picked'), []);
  const all = useMemo(
    () => new Map([...(today.data ?? []), ...(week.data ?? []), ...(backlog.data ?? []), ...picked].map((t) => [t.id, t])),
    [today.data, week.data, backlog.data, picked],
  );
  const plannedIds = useMemo(() => new Set([...(today.data ?? []), ...(week.data ?? []), ...(backlog.data ?? [])].map((t) => t.id)), [today.data, week.data, backlog.data]);
  const addToFocus = (tasks: Task[]) => {
    setPicked((p) => [...p, ...tasks.filter((t) => !p.some((x) => x.id === t.id))]);
    setFocus((f) => [...f, ...tasks.map((t) => t.id).filter((id) => !f.includes(id))]);
  };
  const toFocus = () => {
    // Keep any order you already made; add newly ticked carry-overs at the end.
    const keep = focus.filter((id) => ticked.has(id) || !(carry ?? []).some((t) => t.id === id));
    const add = (carry ?? []).filter((t) => ticked.has(t.id) && !keep.includes(t.id)).map((t) => t.id);
    setFocus([...keep, ...add]);
    setStep(1);
  };
  const move = (id: string, by: number) => {
    const i = focus.indexOf(id);
    const j = i + by;
    if (j < 0 || j >= focus.length) return;
    const next = [...focus];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setFocus(next);
  };
  const toMessage = async () => {
    if (!running) return;
    setSaving(true);
    setError(null);
    try {
      const drop = (carry ?? []).filter((t) => !ticked.has(t.id)).map((t) => t.id);
      await post('/api/workday/focus', { focusTaskIds: focus, dropTaskIds: drop });
      await patch(`/api/workday/${running.workday.id}/blocker`, { which: 'morning', blocker: blocker.trim() || null });
      void qc.invalidateQueries({ queryKey: ['plan'] });
      void qc.invalidateQueries({ queryKey: keys.workday });
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your focus.');
    } finally {
      setSaving(false);
    }
  };


  return (
    <Dialog open onClose={onClose} title="Start Workday" width={760}>
      <Steps steps={['Carry over', "Today's focus", 'Blocker', 'Message']} current={step} />
      {restored && step > 0 && (
        <DraftNotice
          onStartOver={() => {
            clearDrafts(draft);
            setRestored(false);
            setStep(0);
            setCarry(null);
            setFocus([]);
            setPicked([]);
            setBlocker(running?.workday.morningBlocker ?? '');
          }}
        />
      )}
      {running && <CheckInEditor summary={running} />}
      {running && <CheckInWarning summary={running} />}
      {running && <MakeUpReminder />}
      {error && <p className="m-0 text-sm text-danger">{error}</p>}

      {step === 0 && (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-text-2">Unfinished tasks still in Today. Untick any you are not doing today; they move to This Week.</p>
          {carry === null ? (
            <div className="h-20 animate-pulse rounded-card bg-sunken" aria-label="Loading" />
          ) : carry.length === 0 ? (
            <p className="m-0 rounded-field bg-surface-2 px-4 py-3 text-sm text-text-2">Nothing unfinished from yesterday.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-divider p-0">
              {carry.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Carry over ${t.name}`}
                      checked={ticked.has(t.id)}
                      onChange={(e) => {
                        const next = new Set(ticked);
                        if (e.target.checked) next.add(t.id);
                        else next.delete(t.id);
                        setTicked(next);
                      }}
                      className="size-4 accent-[var(--mt-accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <TaskLine task={t} />
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Later</Button>
            <Button variant="primary" onClick={toFocus} disabled={carry === null || !running}>
              Next
            </Button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm text-text-2">Your focus for today, in order. Drag to reorder, or use the arrows. The order is used in the morning message.</p>
          {focus.length === 0 ? (
            <p className="m-0 rounded-field bg-surface-2 px-4 py-3 text-sm text-text-2">No focus tasks yet. Add some from the suggestions below.</p>
          ) : (
            <Reorder.Group axis="y" values={focus} onReorder={setFocus} className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Today's focus">
              {focus.map((id, i) => {
                const t = all.get(id);
                if (!t) return null;
                return (
                  <Reorder.Item key={id} value={id} className="flex cursor-grab items-center gap-2 rounded-field border border-line bg-surface px-2 active:cursor-grabbing">
                    <GripVertical size={16} className="shrink-0 text-text-3" aria-hidden="true" />
                    <span className="num w-5 text-center text-xs font-bold text-text-3">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <TaskLine task={t}>
                        <span className="flex gap-1">
                          <Button size="sm" aria-label={`Move ${t.name} up`} disabled={i === 0} onClick={() => move(id, -1)} className="px-2">
                            <ArrowUp size={14} aria-hidden="true" />
                          </Button>
                          <Button size="sm" aria-label={`Move ${t.name} down`} disabled={i === focus.length - 1} onClick={() => move(id, 1)} className="px-2">
                            <ArrowDown size={14} aria-hidden="true" />
                          </Button>
                          <Button size="sm" aria-label={`Remove ${t.name} from focus`} onClick={() => setFocus(focus.filter((x) => x !== id))} className="px-2">
                            <X size={14} aria-hidden="true" />
                          </Button>
                        </span>
                      </TaskLine>
                    </span>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          )}

          <SuggestionList title="From Today" tasks={today.data ?? []} focus={focus} plannedIds={plannedIds} counts={board.data?.subtaskCounts ?? {}} parents={board.data?.parents ?? {}} onAdd={addToFocus} empty="Everything in Today is already in your focus." />
          <SuggestionList title="From This Week" tasks={week.data ?? []} focus={focus} plannedIds={plannedIds} counts={board.data?.subtaskCounts ?? {}} parents={board.data?.parents ?? {}} onAdd={addToFocus} empty="Nothing else planned for this week." />
          {showBacklog ? (
            <SuggestionList title="From To Do" tasks={backlog.data ?? []} focus={focus} plannedIds={plannedIds} counts={board.data?.subtaskCounts ?? {}} parents={board.data?.parents ?? {}} onAdd={addToFocus} empty="Nothing in To Do." />
          ) : (
            <button type="button" className="self-start text-sm font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => setShowBacklog(true)}>
              Show To Do tasks too
            </button>
          )}
          <ProjectSuggestions onAdd={addToFocus} />
          <div className="flex justify-between gap-2">
            <Button onClick={() => setStep(0)}>Back</Button>
            <Button variant="primary" onClick={() => setStep(2)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium text-text-2">Blocker</span>
            <BlockerPicker value={blocker} onChange={setBlocker} />
          </div>
          <div className="flex justify-between gap-2">
            <Button onClick={() => setStep(1)}>Back</Button>
            <Button variant="primary" onClick={() => void toMessage()} disabled={saving}>
              Save and write message
            </Button>
          </div>
        </div>
      )}

      {step === 3 && running && (
        <div className="flex flex-col gap-4">
          <ReportComposer params={{ type: 'morning', workdayId: running.workday.id, focusTaskIds: focus, blocker }} />
          <div className="flex justify-between gap-2 border-t border-divider pt-4">
            <Button onClick={() => setStep(2)}>Back</Button>
            <Button
              variant="done"
              onClick={() => {
                clearDrafts(draft);
                onClose();
              }}
            >
              Start working
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/**
 * Suggestions for Today's focus: one row per main task. Its open subtasks sit in a dropdown, to add
 * one by one or all at once. A subtask whose main task is not planned shows as "Main › Subtask".
 */
function SuggestionList({
  title,
  tasks,
  focus,
  plannedIds,
  counts,
  parents,
  onAdd,
  empty,
}: {
  title: string;
  tasks: Task[];
  focus: string[];
  parents: Record<string, string>;
  /** Every task in Today, This Week and Backlog: a subtask whose main task is among them is reached through it. */
  plannedIds: Set<string>;
  counts: Record<string, number>;
  onAdd: (tasks: Task[]) => void;
  empty: string;
}) {
  const meta = useTaskMeta();
  // A subtask is reached through its main task's dropdown, unless that main task is already in focus or not planned.
  const rows = tasks.filter((t) => meta.isOpen(t) && !focus.includes(t.id) && !(t.parentId && plannedIds.has(t.parentId) && !focus.includes(t.parentId)));
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold text-text-2">{title}</span>
      {rows.length === 0 ? (
        <span className="text-sm text-text-3">{empty}</span>
      ) : (
        <ul className="m-0 flex max-h-72 list-none flex-col divide-y divide-divider overflow-y-auto p-0">
          {rows.map((t) => (
            <SuggestionRow key={t.id} task={t} parentName={t.parentId ? parents[t.parentId] : undefined} subtaskCount={counts[t.id] ?? 0} focus={focus} onAdd={onAdd} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SuggestionRow({ task, parentName, subtaskCount, focus, onAdd }: { task: Task; parentName?: string; subtaskCount: number; focus: string[]; onAdd: (tasks: Task[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col">
      <TaskLine task={task} parentName={parentName}>
        {subtaskCount > 0 && (
          <Button size="sm" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} subtasks of ${task.name}`} onClick={() => setOpen(!open)} className="px-2">
            {subtaskCount} {subtaskCount === 1 ? 'subtask' : 'subtasks'}
            <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </Button>
        )}
        <Button size="sm" aria-label={`Add ${task.name} to focus`} onClick={() => onAdd([task])} className="px-2">
          <Plus size={14} aria-hidden="true" />
        </Button>
      </TaskLine>
      {open && <SubtaskPicker parent={task} focus={focus} onAdd={onAdd} />}
    </li>
  );
}

function SubtaskPicker({ parent, focus, onAdd }: { parent: Task; focus: string[]; onAdd: (tasks: Task[]) => void }) {
  const meta = useTaskMeta();
  const tasks = useProjectTasks(parent.projectId);
  if (!tasks.data) return <div className="mb-2 ml-8 h-8 animate-pulse rounded-field bg-sunken" aria-label="Loading" />;
  // Every open subtask below this task, in tree order.
  const byParent = new Map<string, Task[]>();
  for (const t of tasks.data) if (t.parentId) byParent.set(t.parentId, [...(byParent.get(t.parentId) ?? []), t]);
  const list: { task: Task; depth: number }[] = [];
  const walk = (id: string, depth: number) => {
    for (const c of byParent.get(id) ?? []) {
      if (meta.isOpen(c)) list.push({ task: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(parent.id, 0);
  const addable = list.filter((x) => !focus.includes(x.task.id));
  return (
    <div className="mb-2 ml-8 flex flex-col rounded-field border border-line bg-surface-2 px-2 py-1" role="group" aria-label={`Subtasks of ${parent.name}`}>
      {list.length === 0 ? (
        <span className="py-1 text-sm text-text-3">No open subtasks.</span>
      ) : (
        <>
          {list.map(({ task: t, depth }) => {
            const inFocus = focus.includes(t.id);
            return (
              <div key={t.id} className="flex min-h-9 items-center gap-2 text-sm" style={{ paddingLeft: depth * 16 }}>
                <span className={`min-w-0 flex-1 truncate ${inFocus ? 'text-text-3' : ''}`}>{t.name}</span>
                <StatusChip status={meta.statuses.get(t.statusId)} />
                {inFocus ? (
                  <span className="text-xs text-text-3">In focus</span>
                ) : (
                  <Button size="sm" aria-label={`Add ${t.name} to focus`} onClick={() => onAdd([t])} className="px-2">
                    <Plus size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            );
          })}
          {addable.length > 1 && (
            <button type="button" className="self-start py-1 text-sm font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => onAdd(addable.map((x) => x.task))}>
              Add all {addable.length}
            </button>
          )}
        </>
      )}
    </div>
  );
}

type RunningChoice = 'stop_now' | 'stop_at' | 'keep';

const WHEN_LABEL: Record<MakeUpWhen, string> = { tonight: 'Tonight', tomorrow: 'Tomorrow', later: 'Another office day' };

/** Flow 8: decide on a running timer, review the day, write the evening message, then check out. */
function EndWorkdayWizard({ onClose }: { onClose: () => void }) {
  const workday = useWorkday();
  const [round, setRound] = useState(0);
  const summary = workday.data?.workday && !workday.data.workday.workday.checkOutAt ? workday.data.workday : null;
  if (!summary) {
    return (
      <Dialog open onClose={onClose} title="End Workday" width={520}>
        <p className="m-0 text-sm text-text-2">{workday.isLoading ? 'Loading…' : 'No workday is running.'}</p>
      </Dialog>
    );
  }
  return <EndWorkday key={`${summary.workday.id}-${round}`} summary={summary} onClose={onClose} onStartOver={() => setRound(round + 1)} />;
}

/**
 * What you enter is kept as a draft (per workday): closing by clicking outside keeps it; Cancel and
 * ending the workday clear it. The check-out time is kept only if you changed it, otherwise it is "now".
 */
function EndWorkday({ summary, onClose, onStartOver }: { summary: WorkdaySummary; onClose: () => void; onStartOver: () => void }) {
  const qc = useQueryClient();
  const timer = useTimer();
  const today = usePlan('today');
  const week = usePlan('this_week');
  const backlog = usePlan('backlog');
  const review = useWorkdayReview(summary.workday.id);
  const running = timer.data?.running ?? null;
  const draft = `end.${summary.workday.id}.`;
  const [restored] = useState(() => hasDrafts(draft));
  const k = (field: string) => draft + field;
  // The moment you pressed End Workday; the time field shows its minute.
  const [pressedAt] = useState(() => Date.now());
  const openedAt = Math.floor(pressedAt / MINUTE) * MINUTE;
  const [checkOut, setCheckOut] = useDraftState(k('checkOut'), () => timeOfDay(openedAt));
  const [choice, setChoice] = useDraftState<RunningChoice>(k('choice'), 'stop_now');
  const [stopAt, setStopAt] = useDraftState(k('stopAt'), () => timeOfDay(openedAt));
  const [blocker, setBlocker] = useDraftState<string | null>(k('blocker'), null);
  const [stepRaw, setStep] = useDraftState(k('step'), 0);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  // Your edits to the review lists (they also shape the evening message).
  const [removedTasks, setRemovedTasks] = useDraftState<string[]>(k('removedTasks'), []);
  const [removedProjects, setRemovedProjects] = useDraftState<string[]>(k('removedProjects'), []);
  const [addedTasks, setAddedTasks] = useDraftState<Task[]>(k('addedTasks'), []);
  // Leaving early.
  const [makeUpOn, setMakeUpOn] = useDraftState(k('makeUpOn'), false);
  const [makeUpText, setMakeUpText] = useDraftState<string | null>(k('makeUpText'), null);
  const [makeUpWhen, setMakeUpWhen] = useDraftState<MakeUpWhen>(k('makeUpWhen'), 'tonight');
  const [makeUpReason, setMakeUpReason] = useDraftState(k('makeUpReason'), '');
  const steps = running ? ['Running timer', 'Review', 'Message'] : ['Review', 'Message'];
  const step = Math.min(stepRaw, steps.length - 1);
  const name = steps[step];
  const cancel = () => {
    clearDrafts(draft);
    onClose();
  };

  useEffect(() => {
    if (blocker === null && review.data) setBlocker(review.data.morningBlocker ?? '');
  }, [review.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const outClock = parseClock(checkOut);
  const typed = outClock ? onDayOf(openedAt, outClock) : null;
  // Left at its default minute, check-out is the exact moment you pressed End Workday, so a timer
  // started earlier in that same minute still ends before check-out.
  const outAt = typed === openedAt ? pressedAt : typed;
  const checkIn = summary.workday.checkInAt;
  const outValid = outAt !== null && outAt > checkIn && outAt <= Date.now() + MINUTE;
  const outProblem =
    outAt === null
      ? 'Check-out: use 24-hour time, e.g. 18:05.'
      : outAt > Date.now() + MINUTE
        ? 'Check-out cannot be later than now.'
        : outAt <= checkIn
          ? `Check-out (${timeOfDay(outAt)}) is before your check-in (${timeOfDay(checkIn)}). Fix the check-in time above, or pick a later check-out.`
          : null;
  const stopClock = parseClock(stopAt);
  const stopAtTs = stopClock ? onDayOf(openedAt, stopClock) : null;
  const balance = outAt !== null ? Math.round((outAt - checkIn) / MINUTE) - summary.workday.expectedMinutes : 0;
  const short = balance <= -5;
  const makeUpMinutes = parseMinutes(makeUpText ?? minutesText(Math.max(0, -balance)));
  const makeUp = makeUpOn && typeof makeUpMinutes === 'number' && makeUpMinutes > 0 ? { minutes: makeUpMinutes, when: makeUpWhen, reason: makeUpReason.trim() || null } : null;

  const end = async () => {
    if (!outValid || outAt === null) return setError(outProblem ?? 'Check the check-out time.');
    setEnding(true);
    setError(null);
    try {
      const runningBody =
        !running ? undefined : choice === 'keep' ? { action: 'keep' } : choice === 'stop_at' && stopAtTs !== null ? { action: 'stop_at', at: stopAtTs } : { action: 'stop_now' };
      const ended = await post<{ balanceTodayMinutes?: number }>('/api/workday/end', { at: Math.min(outAt, Date.now()), running: runningBody, blocker: blocker?.trim() || null, makeUp });
      // A full day (or more) gets the big celebration.
      if ((ended?.balanceTodayMinutes ?? -1) >= 0) celebrate('day');
      clearDrafts(draft);
      void qc.invalidateQueries({ queryKey: keys.workday });
      void qc.invalidateQueries({ queryKey: keys.timer });
      void qc.invalidateQueries({ queryKey: ['plan'] });
      void qc.invalidateQueries({ queryKey: ['makeup'] });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not end the workday.');
    } finally {
      setEnding(false);
    }
  };

  const r = review.data;
  const listed = new Set([...(r?.completed ?? []), ...(r?.inProgress ?? []), ...addedTasks].map((t) => t.id));
  const inProgress = [...(r?.inProgress ?? []), ...addedTasks.filter((t) => !(r?.inProgress ?? []).some((x) => x.id === t.id))].filter((t) => !removedTasks.includes(t.id));
  const projectWork = (r?.projectWork ?? []).filter((p) => !removedProjects.includes(p.projectId));
  const candidates = [...(today.data ?? []), ...(week.data ?? []), ...(backlog.data ?? [])].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i && (!listed.has(t.id) || removedTasks.includes(t.id)));
  const stat = (value: string, label: string) => (
    <div>
      <div className="num text-[22px] font-semibold">{value}</div>
      <div className="text-xs text-text-2">{label}</div>
    </div>
  );
  const quick = (minsAgo: number) => timeOfDay(openedAt - minsAgo * MINUTE);
  const composerParams = {
    type: 'evening' as const,
    workdayId: summary.workday.id,
    blocker: blocker ?? undefined,
    at: outAt ?? undefined,
    includeTaskIds: addedTasks.filter((t) => !removedTasks.includes(t.id)).map((t) => t.id),
    excludeTaskIds: removedTasks,
    excludeProjectIds: removedProjects,
    makeUp,
  };

  return (
    <Dialog open onClose={onClose} title="End Workday" width={780}>
      <Steps steps={steps} current={step} />
      {restored && (
        <DraftNotice
          onStartOver={() => {
            clearDrafts(draft);
            onStartOver();
          }}
        />
      )}
      {error && <p className="m-0 text-sm text-danger">{error}</p>}

      {name === 'Running timer' && running && (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm text-text-2">
            A timer is still running on <strong className="text-text">{timer.data?.runningContext?.taskName ?? timer.data?.runningContext?.projectName}</strong> since {timeOfDay(running.startedAt)}.
          </p>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="sr-only">What happens to the running timer</legend>
            {(
              [
                ['stop_now', 'Stop it at check-out'],
                ['stop_at', 'Stop it at an earlier time'],
                ['keep', 'Keep it running (work continues after check-out)'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-3 rounded-field border border-line px-3 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="radio" name="running" value={value} checked={choice === value} onChange={() => setChoice(value)} className="size-4 accent-[var(--mt-accent)]" />
                {label}
              </label>
            ))}
          </fieldset>
          {choice === 'stop_at' && (
            <Field label="Stop time" hint={`After ${timeOfDay(running.startedAt)}, not after check-out.`}>
              <TimeInput value={stopAt} onChange={setStopAt} className="w-32" />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={cancel}>Cancel</Button>
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {name === 'Review' && (
        <div className="flex flex-col gap-5">
          <CheckInWarning summary={summary} />
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Check-out time" hint={`Checked in at ${timeOfDay(checkIn)}.`}>
              <TimeInput value={checkOut} onChange={setCheckOut} className="w-32" />
            </Field>
            <div className="flex flex-wrap gap-1.5 pb-6" role="group" aria-label="Quick check-out">
              {(
                [
                  [0, 'Now'],
                  [15, '15m ago'],
                  [30, '30m ago'],
                ] as const
              ).map(([m, label]) => (
                <Button key={m} size="sm" variant={parseClock(checkOut) === parseClock(quick(m)) ? 'soft' : 'ghost'} onClick={() => setCheckOut(quick(m))}>
                  {label}
                </Button>
              ))}
            </div>
          </div>
          {outProblem && <p className="m-0 -mt-3 text-sm text-danger">{outProblem}</p>}

          {outValid && (
            <div
              role="status"
              className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-card px-5 py-4 ${balance >= 5 ? 'bg-[var(--mt-chip-done-bg)] text-[var(--mt-chip-done-fg)]' : short ? 'bg-[var(--mt-chip-revision-bg)] text-[var(--mt-chip-revision-fg)]' : 'bg-surface-2'}`}
            >
              <span className="text-[17px] font-semibold">
                {balance >= 5 ? `You worked ${duration(balance * MINUTE)} extra today` : short ? `${duration(-balance * MINUTE)} short today` : 'Right on your hours today'}
              </span>
              <span className="text-sm">
                {duration((outAt! - checkIn))} of {duration(summary.workday.expectedMinutes * MINUTE)} · overall balance {signedMinutes(summary.runningBalanceMinutes + balance)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-card bg-surface-2 p-4 sm:grid-cols-4">
            {stat(outAt && outValid ? duration(outAt - checkIn) : '–', 'workday')}
            {stat(duration(summary.trackedMs), 'tracked work')}
            {stat(duration(summary.breakMs), 'lunch and breaks')}
            {stat(duration(summary.untrackedMs), 'untracked')}
          </div>

          {outValid && (short || makeUpOn) && (
            <section aria-label="Leaving early" className="flex flex-col gap-3 rounded-card border border-line p-4">
              <label className="flex items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={makeUpOn} onChange={(e) => setMakeUpOn(e.target.checked)} className="size-4 accent-[var(--mt-accent)]" />
                I’m leaving early and will make up the time
              </label>
              {makeUpOn && (
                <div className="flex flex-col gap-3 pl-7">
                  <Field label="How long">
                    <EstimateInput value={makeUpText ?? minutesText(Math.max(0, -balance))} onChange={setMakeUpText} presets={[30, 60, 90, 120, 180, 240]} />
                  </Field>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[13px] font-medium text-text-2">When</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="When you will make it up">
                      {(Object.keys(WHEN_LABEL) as MakeUpWhen[]).map((w) => (
                        <Button key={w} size="sm" variant={makeUpWhen === w ? 'primary' : 'ghost'} aria-pressed={makeUpWhen === w} onClick={() => setMakeUpWhen(w)}>
                          {WHEN_LABEL[w]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <Field label="Reason (optional)">
                    <TextInput value={makeUpReason} onChange={(e) => setMakeUpReason(e.target.value)} placeholder="e.g. doctor’s appointment" />
                  </Field>
                  {makeUp && <p className="m-0 text-sm text-text-2">In the message: “Ending my day ({leaveEarlyNote(makeUp)})”. MonksTracker reminds you until you mark it made up.</p>}
                </div>
              )}
            </section>
          )}

          {!r ? (
            <div className="h-24 animate-pulse rounded-card bg-sunken" aria-label="Loading" />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <ReviewList title="Completed today" tasks={r.completed} empty="Nothing completed today." />
              <section aria-label="Still in progress" className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-text-2">Still in progress</span>
                {inProgress.length === 0 && projectWork.length === 0 && <span className="text-sm text-text-3">Nothing in progress.</span>}
                <ul className="m-0 flex list-none flex-col p-0">
                  {projectWork.map((p) => (
                    <li key={p.projectId} className="flex min-h-10 items-center gap-3 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        {p.name} <span className="text-text-3">· project time</span>
                      </span>
                      <span className="num text-xs text-text-2">{duration(p.trackedMs)}</span>
                      <Button size="sm" aria-label={`Remove ${p.name} from today`} onClick={() => setRemovedProjects([...removedProjects, p.projectId])} className="px-2">
                        <X size={14} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                  {inProgress.map((t) => (
                    <li key={t.id}>
                      <TaskLine task={t}>
                        {r.trackedByTask[t.id] ? <span className="num text-xs text-text-2">{duration(r.trackedByTask[t.id]!)}</span> : null}
                        <Button
                          size="sm"
                          aria-label={`Remove ${t.name} from today`}
                          onClick={() => {
                            setRemovedTasks([...removedTasks, t.id]);
                            setAddedTasks(addedTasks.filter((x) => x.id !== t.id));
                          }}
                          className="px-2"
                        >
                          <X size={14} aria-hidden="true" />
                        </Button>
                      </TaskLine>
                    </li>
                  ))}
                </ul>
                {candidates.length > 0 && (
                  <Select
                    aria-label="Add a task you worked on"
                    value=""
                    onChange={(e) => {
                      const t = candidates.find((x) => x.id === e.target.value);
                      if (!t) return;
                      setRemovedTasks(removedTasks.filter((id) => id !== t.id));
                      if (!(r.inProgress ?? []).some((x) => x.id === t.id)) setAddedTasks([...addedTasks, t]);
                    }}
                  >
                    <option value="">+ Add a task you worked on…</option>
                    {candidates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                )}
                {(removedProjects.length > 0 || removedTasks.length > 0) && (
                  <button type="button" className="self-start text-[13px] font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => (setRemovedTasks([]), setRemovedProjects([]))}>
                    Undo removals
                  </button>
                )}
              </section>
              <ReviewList title="Not started (stays in Today for tomorrow)" tasks={r.unfinished.filter((t) => !addedTasks.some((x) => x.id === t.id))} empty="Every focus task was touched." />
              <section aria-label="Revisions today" className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-text-2">Revisions today</span>
                {r.revisions.length === 0 ? (
                  <span className="text-sm text-text-3">No revisions requested or completed today.</span>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {r.revisions.map((v) => (
                      <li key={v.id} className="flex items-center gap-2 text-sm">
                        <Chip>Round {v.number}</Chip>
                        <span className="min-w-0 flex-1 truncate">
                          {v.projectName}: {v.title}
                        </span>
                        <span className="text-xs text-text-3">{v.completedToday ? 'completed' : 'requested'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium text-text-2">Blocker (prefilled from this morning)</span>
            {blocker !== null && <BlockerPicker value={blocker} onChange={setBlocker} />}
          </div>
          <div className="flex justify-between gap-2">
            {step > 0 ? <Button onClick={() => setStep(step - 1)}>Back</Button> : <Button onClick={cancel}>Cancel</Button>}
            <Button variant="primary" onClick={() => (outValid ? (setError(null), setStep(step + 1)) : setError(outProblem ?? 'Check the check-out time.'))}>
              Next
            </Button>
          </div>
        </div>
      )}

      {name === 'Message' && outAt !== null && (
        <div className="flex flex-col gap-4">
          <ReportComposer params={composerParams} />
          <div className="flex justify-between gap-2 border-t border-divider pt-4">
            <Button onClick={() => setStep(step - 1)}>Back</Button>
            <Button variant="done" onClick={() => void end()} disabled={ending}>
              End workday at {timeOfDay(outAt)}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Time you said you would make up: shown until you tick it off. */
export function MakeUpReminder() {
  const makeUp = useMakeUp();
  const done = useMutate<{ id: string }>('PATCH', (v) => `/api/makeup/${v.id}`, () => ({ done: true }));
  const qc = useQueryClient();
  const plans = makeUp.data?.plans ?? [];
  if (!plans.length) return null;
  return (
    <section aria-label="Time to make up" className="flex flex-col gap-2 rounded-field border border-line bg-surface-2 px-4 py-3">
      <span className="text-sm font-semibold">Time to make up · {duration((makeUp.data?.owedMinutes ?? 0) * MINUTE)}</span>
      {plans.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            {duration(p.minutes * MINUTE)} from {new Date(p.createdAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, planned {WHEN_LABEL[p.due].toLowerCase()}
            {p.reason ? ` · ${p.reason}` : ''}
          </span>
          <Button size="sm" variant="done" onClick={() => done.mutate({ id: p.id }, { onSuccess: () => void qc.invalidateQueries({ queryKey: ['makeup'] }) })}>
            <Check size={14} aria-hidden="true" /> Made up
          </Button>
        </div>
      ))}
      <span className="text-xs text-text-3">Overall balance: {signedMinutes(makeUp.data?.runningBalanceMinutes ?? 0)}</span>
    </section>
  );
}

function ReviewList({ title, tasks, empty, tracked }: { title: string; tasks: Task[]; empty: string; tracked?: Record<string, number> }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold text-text-2">{title}</span>
      {tasks.length === 0 ? (
        <span className="text-sm text-text-3">{empty}</span>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {tasks.map((t) => (
            <li key={t.id}>
              <TaskLine task={t}>{tracked?.[t.id] ? <span className="num text-xs text-text-2">{duration(tracked[t.id]!)}</span> : null}</TaskLine>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Projects with no open tasks yet: adding one makes its first task (named like the project) for today. */
function ProjectSuggestions({ onAdd }: { onAdd: (tasks: Task[]) => void }) {
  const projects = useTasklessProjects();
  const plan = usePlanProject();
  const [busy, setBusy] = useState<string | null>(null);
  if (!projects.length) return null;
  return (
    <section aria-label="Projects without tasks" className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold text-text-2">Projects without tasks</span>
      <ul className="m-0 flex list-none flex-col divide-y divide-divider p-0">
        {projects.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 py-2 text-sm">
            <ProjectTile name={p.name} color={projectColor(p.id)} size={20} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="text-xs text-text-3">adds a task named like the project</span>
            <Button
              size="sm"
              aria-label={`Add ${p.name} to focus`}
              disabled={busy === p.id}
              onClick={async () => {
                setBusy(p.id);
                try {
                  onAdd([await plan(p, 'today')]);
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Plus size={14} aria-hidden="true" /> Add
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
