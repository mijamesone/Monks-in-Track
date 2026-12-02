import { Link } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CornerDownRight, ExternalLink, Maximize2, Pause, Play, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useStartTimer } from '../lib/actions.ts';
import { clock, dueLabel, duration, MINUTE } from '../lib/format.ts';
import { useAction, useCatalog, useMutate, useNow, useProjects, useProjectTasks, useTimer, type TaskWithTime } from '../lib/queries.ts';
import type { Bucket } from '../lib/types.ts';
import { ActivityFeed } from './ActivityFeed.tsx';
import { EstimateButton } from './EstimatePicker.tsx';
import { NotesPanel } from './NotesPanel.tsx';
import { Button, StatusRing, Tag, dueTone, projectColor, statusVar } from './ui.tsx';

type Target = { taskId: string; projectId: string };

/** Opens the task panel on the right from anywhere: openTaskPanel({ taskId, projectId }). */
export function openTaskPanel(t: Target) {
  window.dispatchEvent(new CustomEvent<Target>('mt:task-panel', { detail: t }));
}

/**
 * The right panel (Phase 2): one task's details, editable in place, without leaving the screen.
 * Esc or the close button hides it; "Open in project" shows the task in its project.
 */
export function TaskPanel() {
  const [target, setTarget] = useState<Target | null>(null);
  useEffect(() => {
    const on = (e: Event) => setTarget((e as CustomEvent<Target>).detail);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      setTarget(null);
    };
    window.addEventListener('mt:task-panel', on);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mt:task-panel', on);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <AnimatePresence>
      {target && (
        <motion.aside
          key="task-panel"
          role="complementary"
          aria-label="Task details"
          initial={{ x: 40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 40, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="mt-themed fixed top-0 right-0 bottom-0 z-30 flex w-[min(480px,100vw)] flex-col border-l border-line bg-surface shadow-[var(--mt-shadow-pop)]"
        >
          <PanelBody target={target} onClose={() => setTarget(null)} onOpen={setTarget} />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function PanelBody({ target, onClose, onOpen }: { target: Target; onClose: () => void; onOpen: (t: Target) => void }) {
  const tasks = useProjectTasks(target.projectId);
  const projects = useProjects();
  const catalog = useCatalog();
  const timer = useTimer();
  const now = useNow(timer.data?.now);
  const { start, error: startError } = useStartTimer();
  const stop = useAction<Record<string, never>, unknown>('/api/timer/stop');
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const patch = useMutate<Record<string, unknown>>('PATCH', () => `/api/tasks/${target.taskId}`);
  const addSub = useMutate<{ name: string }>('POST', () => '/api/tasks', (v) => ({ projectId: target.projectId, parentId: target.taskId, name: v.name }));
  const [tab, setTab] = useState<'notes' | 'activity'>('notes');
  const [sub, setSub] = useState('');
  const task = tasks.data?.find((t) => t.id === target.taskId);
  const project = projects.data?.find((p) => p.id === target.projectId);
  const statuses = catalog.data?.statuses ?? [];

  if (tasks.isLoading) return <div className="m-5 h-40 animate-pulse rounded-card bg-sunken" />;
  if (!task)
    return (
      <div className="flex flex-col gap-3 p-5">
        <div className="flex justify-end">
          <CloseButton onClose={onClose} />
        </div>
        <p className="m-0 text-sm text-text-3">This task is no longer here (archived or moved).</p>
      </div>
    );

  const status = statuses.find((s) => s.id === task.statusId);
  const done = !!status?.isDone;
  const running = timer.data?.running?.taskId === task.id;
  const liveMs = running && timer.data?.running ? now - timer.data.running.startedAt : 0;
  const total = task.time.total + liveMs;
  const est = task.estimateMinutes ? task.estimateMinutes * MINUTE : null;
  const over = est !== null && total > est;
  const parent = task.parentId ? tasks.data?.find((t) => t.id === task.parentId) : null;
  const children = (tasks.data ?? []).filter((t) => t.parentId === task.id && t.archivedAt === null);

  return (
    <>
      <div className="flex items-center gap-2 border-b border-line px-5 py-3 text-[13px] text-text-3">
        {project && (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: projectColor(project.id) }} />
            <span className="truncate">{project.name}</span>
          </span>
        )}
        {parent && (
          <>
            <span>/</span>
            <button type="button" onClick={() => onOpen({ taskId: parent.id, projectId: target.projectId })} className="min-w-0 truncate hover:text-text hover:underline">
              {parent.name}
            </button>
          </>
        )}
        <span className="flex-1" />
        <Link
          to="/projects/$projectId"
          params={{ projectId: target.projectId }}
          search={{ task: task.id }}
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-text-2 no-underline hover:bg-hover hover:text-text"
          title="Open in project"
        >
          <Maximize2 size={13} aria-hidden="true" /> Open in project
        </Link>
        <CloseButton onClose={onClose} />
      </div>

      <div className="mt-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        <div className="flex flex-col gap-3">
          <TitleField key={task.id} value={task.name} done={done} onSave={(name) => patch.mutate({ name })} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative inline-flex cursor-pointer items-center">
              <span className="sr-only">Status</span>
              <span
                className="inline-flex items-center gap-1.5 rounded-chip px-2 py-1 text-[11px] font-semibold tracking-[0.02em] uppercase"
                style={{ background: `var(--mt-st-${status ? statusVar(status) : 'todo'})`, color: `var(--mt-st-${status ? statusVar(status) : 'todo'}-on)` }}
              >
                <StatusRing color="currentColor" size={10} />
                {status?.name ?? 'Status'}
              </span>
              <select aria-label="Status" value={task.statusId} onChange={(e) => patch.mutate({ statusId: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0">
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {running ? (
              <Button size="sm" variant="brand" onClick={() => stop.mutate({})}>
                <Pause size={13} aria-hidden="true" /> Pause
              </Button>
            ) : (
              <Button size="sm" variant="brand" disabled={done} onClick={() => start({ projectId: target.projectId, taskId: task.id })}>
                <Play size={12} fill="currentColor" aria-hidden="true" /> Start timer
              </Button>
            )}
            {!done && (
              <Button size="sm" variant="done" onClick={() => complete.mutate({ id: task.id })}>
                <Check size={13} aria-hidden="true" /> Done
              </Button>
            )}
            {task.hulyUrl && (
              <a href={task.hulyUrl} target="_blank" rel="noreferrer" className="ml-auto no-underline" title="Open in Huly">
                <Tag tone="purple">
                  {task.hulyKey ?? 'Huly'} <ExternalLink size={11} aria-hidden="true" />
                </Tag>
              </a>
            )}
          </div>
          {startError && <p className="m-0 text-xs text-danger">{startError}</p>}
        </div>

        <dl className="m-0 grid grid-cols-[120px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-sm">
          <dt className="text-text-3">Time</dt>
          <dd className="m-0 flex flex-col gap-1 py-1">
            <span className={`num ${over ? 'font-medium text-danger' : ''}`}>
              {running ? clock(total) : duration(total)}
              {est !== null && <span className="text-text-3"> of {duration(est)}</span>}
              {task.time.own !== task.time.total && <span className="text-text-3"> · {duration(task.time.own + liveMs)} on this task itself</span>}
            </span>
            {est !== null && (
              <span className="h-1.5 rounded-full bg-bar">
                <span
                  className={`block h-1.5 rounded-full ${running ? 'mt-progress-live' : ''}`}
                  style={{ width: `${Math.min(100, (total / est) * 100)}%`, background: over ? 'var(--mt-coral)' : 'var(--mt-accent)' }}
                />
              </span>
            )}
          </dd>
          <dt className="text-text-3">Estimate</dt>
          <dd className="m-0">
            <EstimateButton minutes={task.estimateMinutes} label="Task estimate" emptyText="Empty" onSave={(m) => patch.mutate({ estimateMinutes: m })} />
          </dd>
          <dt className="text-text-3">Start date</dt>
          <dd className="m-0">
            <DateField label="Start date" value={task.startDate ?? null} onSave={(v) => patch.mutate({ startDate: v })} />
          </dd>
          <dt className="text-text-3">Due date</dt>
          <dd className="m-0">
            <DateField label="Due date" value={task.dueDate ?? null} onSave={(v) => patch.mutate({ dueDate: v })} />
          </dd>
          <dt className="text-text-3">Scheduled for</dt>
          <dd className="m-0">
            <DateField label="Scheduled for" value={task.plannedDate ?? null} onSave={(v) => patch.mutate({ plannedDate: v })} />
          </dd>
          <dt className="text-text-3">Plan</dt>
          <dd className="m-0">
            <select
              aria-label="Plan"
              value={task.planBucket}
              onChange={(e) => patch.mutate({ planBucket: e.target.value as Bucket })}
              className="min-h-8 rounded-[6px] border border-transparent bg-transparent px-1 text-sm text-text hover:border-line"
            >
              <option value="today">Today</option>
              <option value="this_week">This week</option>
              <option value="backlog">Backlog</option>
            </select>
          </dd>
        </dl>

        <DescriptionField key={`d-${task.id}`} value={task.description ?? ''} onSave={(description) => patch.mutate({ description: description || null })} />

        <section aria-label="Subtasks" className="flex flex-col gap-1">
          <h3 className="m-0 pb-1 text-[13px] font-semibold">
            Subtasks <span className="font-normal text-text-3">{children.length || ''}</span>
          </h3>
          {children.map((c) => (
            <SubtaskRow key={c.id} task={c} onOpen={() => onOpen({ taskId: c.id, projectId: target.projectId })} />
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (sub.trim()) addSub.mutate({ name: sub.trim() }, { onSuccess: () => setSub('') });
            }}
            className="flex items-center gap-2 rounded-[6px] px-1.5 py-1 text-text-3 focus-within:bg-surface-2"
          >
            <Plus size={14} aria-hidden="true" />
            <input
              aria-label="New subtask"
              value={sub}
              onChange={(e) => setSub(e.target.value)}
              placeholder='Add a subtask (end with "30m" for an estimate)'
              className="min-h-7 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
            />
          </form>
        </section>

        <section className="flex flex-col gap-3">
          <div role="tablist" aria-label="Task sections" className="flex gap-0.5 border-b border-line">
            {(['notes', 'activity'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-2.5 py-2 text-[13px] capitalize ${tab === t ? 'border-text font-semibold text-text' : 'border-transparent text-text-3 hover:text-text'}`}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 'notes' ? <NotesPanel taskId={task.id} /> : <ActivityFeed taskId={task.id} compact />}
        </section>
      </div>
    </>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Close task details" className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-text-3 hover:bg-hover hover:text-text">
      <X size={15} aria-hidden="true" />
    </button>
  );
}

function TitleField({ value, done, onSave }: { value: string; done: boolean; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <textarea
      aria-label="Task name"
      rows={1}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\n/g, ''))}
      onBlur={() => text.trim() && text.trim() !== value && onSave(text.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.preventDefault(), (e.currentTarget as HTMLTextAreaElement).blur());
        if (e.key === 'Escape') (setText(value), (e.currentTarget as HTMLTextAreaElement).blur());
      }}
      className={`field-sizing-content w-full resize-none rounded-[6px] border border-transparent bg-transparent px-1 text-[22px] leading-snug font-semibold text-text outline-none hover:border-line focus:border-accent focus-visible:shadow-none ${done ? 'text-text-3 line-through' : ''}`}
    />
  );
}

function DescriptionField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <textarea
      aria-label="Description"
      rows={Math.min(8, Math.max(2, text.split('\n').length))}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== value.trim() && onSave(text.trim())}
      placeholder="Add a description…"
      className="w-full resize-y rounded-field border border-transparent bg-surface-2 px-3 py-2 text-sm text-text outline-none placeholder:text-text-3 hover:border-line focus:border-accent focus-visible:shadow-none"
    />
  );
}

function DateField({ label, value, onSave }: { label: string; value: string | null; onSave: (v: string | null) => void }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="date"
        aria-label={label}
        value={value ?? ''}
        onChange={(e) => onSave(e.target.value || null)}
        className="min-h-8 rounded-[6px] border border-transparent bg-transparent px-1 text-sm hover:border-line focus:border-accent"
        style={{ color: value ? dueTone(new Date(`${value}T00:00`).getTime()) : 'var(--mt-text-4)' }}
      />
      {value && <span className="text-xs text-text-3">{dueLabel(value)}</span>}
    </span>
  );
}

function SubtaskRow({ task, onOpen }: { task: TaskWithTime; onOpen: () => void }) {
  const catalog = useCatalog();
  const status = catalog.data?.statuses.find((s) => s.id === task.statusId);
  const done = !!status?.isDone;
  return (
    <button type="button" onClick={onOpen} className="flex min-h-8 items-center gap-2 rounded-[6px] px-1.5 text-left text-sm hover:bg-hover">
      <CornerDownRight size={13} aria-hidden="true" className="text-text-4" />
      <StatusRing color={status ? `var(--mt-st-${statusVar(status)})` : 'var(--mt-text-4)'} done={done} size={13} />
      <span className={`min-w-0 flex-1 truncate ${done ? 'text-text-3 line-through' : ''}`}>{task.name}</span>
      <span className="num text-xs text-text-3">{task.estimateMinutes ? duration(task.estimateMinutes * MINUTE) : ''}</span>
    </button>
  );
}
