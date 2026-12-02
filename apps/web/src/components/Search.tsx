import { useNavigate } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarDays,
  Check,
  Clock3,
  Coffee,
  CornerDownLeft,
  FileText,
  FolderKanban,
  FolderPlus,
  Home,
  ListTodo,
  LogIn,
  LogOut,
  NotebookPen,
  Pause,
  Play,
  Search,
  Settings,
  SquareCheck,
  SquarePen,
  BarChart3,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStartTimer } from '../lib/actions.ts';
import { useAction, useCatalog, useNotes, usePlanBoard, useProjects, useTimer, useWorkday } from '../lib/queries.ts';
import { openQuickAdd } from './QuickAdd.tsx';
import { openNewProject } from './Sidebar.tsx';
import { openTaskPanel } from './TaskPanel.tsx';
import { openFocus } from './FocusMode.tsx';
import { projectColor } from './ui.tsx';
import { useWorkdayFlows } from './WorkdayFlows.tsx';

export const openPalette = () => window.dispatchEvent(new Event('mt:palette'));

/** The top-bar field: looks like search, opens the command palette (also Ctrl K). */
export function SearchBox() {
  return (
    <div className="relative mx-auto flex min-w-[120px] flex-[1_1_0px] justify-center">
      <button
        type="button"
        onClick={openPalette}
        aria-label="Search and commands (Ctrl K)"
        className="flex min-h-[34px] w-full max-w-[420px] items-center gap-2 rounded-field border border-line bg-surface-2 px-3 text-[13px] text-text-3 hover:border-[var(--mt-text-4)]"
      >
        <Search size={15} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-left">Search or run a command</span>
        <kbd className="rounded-[4px] border border-line bg-surface px-1.5 font-sans text-[11px] whitespace-nowrap">Ctrl K</kbd>
      </button>
    </div>
  );
}

type Item = {
  id: string;
  group: 'Actions' | 'Go to' | 'Projects' | 'Tasks' | 'Notes';
  label: string;
  hint?: string;
  icon?: LucideIcon;
  color?: string;
  keywords?: string;
  run: () => void;
  /** Shift+Enter, for tasks: start a timer on it. */
  alt?: () => void;
};

const PAGES: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/plan', label: 'Plan', icon: ListTodo },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/time', label: 'Time', icon: Clock3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/notes', label: 'Notes', icon: NotebookPen },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

/**
 * Command palette (Ctrl K): run an action (pause, resume, start or end the workday, take a break,
 * add a task or project), go to a page, or find a project, task or note. Arrows move, Enter runs,
 * Shift+Enter on a task starts its timer.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const navigate = useNavigate();
  const flows = useWorkdayFlows();
  const timer = useTimer();
  const workday = useWorkday();
  const projects = useProjects();
  const board = usePlanBoard();
  const catalog = useCatalog();
  const notes = useNotes({ q: q.trim() || undefined });
  const { start } = useStartTimer();
  const stop = useAction<Record<string, never>, unknown>('/api/timer/stop');
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const endBreak = useAction<{ resume: boolean }, unknown>('/api/breaks/end');

  useEffect(() => {
    const show = () => {
      setQ('');
      setActive(0);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => {
          if (!o) (setQ(''), setActive(0));
          return !o;
        });
      }
    };
    window.addEventListener('mt:palette', show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mt:palette', show);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    if (!open) return [];
    const t = timer.data;
    const wd = workday.data?.workday ?? null;
    const workdayOpen = !!wd && !wd.workday.checkOutAt;
    const names = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
    const statuses = new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s]));
    const out: Item[] = [];
    // Actions that make sense right now
    if (t?.running && t.runningContext) {
      out.push({ id: 'pause', group: 'Actions', label: 'Pause timer', hint: t.runningContext.taskName ?? t.runningContext.projectName ?? undefined, icon: Pause, keywords: 'stop', run: () => stop.mutate({}) });
      if (t.running.taskId)
        out.push({ id: 'done', group: 'Actions', label: `Mark “${t.runningContext.taskName}” done`, icon: Check, keywords: 'complete finish', run: () => complete.mutate({ id: t.running!.taskId! }) });
    } else if (t?.lastStopped && t.lastStoppedContext && !t.break) {
      const last = t.lastStopped;
      out.push({
        id: 'resume',
        group: 'Actions',
        label: `Resume ${t.lastStoppedContext.taskName ?? t.lastStoppedContext.projectName}`,
        icon: Play,
        keywords: 'start continue timer',
        run: () => start({ projectId: last.projectId, taskId: last.taskId, kind: last.kind as 'work', revisionRoundId: last.revisionRoundId }),
      });
    }
    if (t?.break) out.push({ id: 'back', group: 'Actions', label: 'Back to work', hint: 'end the break', icon: Play, keywords: 'break lunch end', run: () => endBreak.mutate({ resume: true }) });
    if (!wd) out.push({ id: 'start-day', group: 'Actions', label: 'Start Workday', icon: LogIn, keywords: 'check in morning', run: flows.openStart });
    if (workdayOpen) {
      if (!t?.break) out.push({ id: 'break', group: 'Actions', label: 'Take a break', hint: 'lunch or short break', icon: Coffee, keywords: 'lunch', run: () => window.dispatchEvent(new Event('mt:break')) });
      out.push({ id: 'end-day', group: 'Actions', label: 'End Workday', icon: LogOut, keywords: 'check out evening', run: flows.openEnd });
    }
    if (t?.running || t?.lastStopped) out.push({ id: 'focus', group: 'Actions', label: 'Focus mode', hint: 'Pomodoro', icon: Target, keywords: 'pomodoro concentrate', run: openFocus });
    out.push({ id: 'quick-add', group: 'Actions', label: 'Add a task', hint: 'Q', icon: SquarePen, keywords: 'new create quick', run: openQuickAdd });
    out.push({ id: 'new-project', group: 'Actions', label: 'New project', icon: FolderPlus, keywords: 'create', run: () => void navigate({ to: '/projects' }).then(openNewProject) });
    out.push({ id: 'new-note', group: 'Actions', label: 'Write a note', icon: NotebookPen, keywords: 'new create', run: () => void navigate({ to: '/notes' }) });
    for (const p of PAGES) out.push({ id: `page-${p.to}`, group: 'Go to', label: p.label, icon: p.icon, run: () => void navigate({ to: p.to }) });
    for (const p of projects.data ?? [])
      out.push({
        id: `p-${p.id}`,
        group: 'Projects',
        label: p.name,
        hint: p.reportName && p.reportName !== p.name ? p.reportName : undefined,
        color: projectColor(p.id),
        run: () => void navigate({ to: '/projects/$projectId', params: { projectId: p.id } }),
      });
    const cols = board.data?.columns;
    if (cols)
      for (const task of [...cols.today, ...cols.this_week, ...cols.backlog]) {
        const st = statuses.get(task.statusId);
        if (st?.isDone || st?.isRejected) continue;
        out.push({
          id: `t-${task.id}`,
          group: 'Tasks',
          label: task.name,
          hint: names.get(task.projectId),
          icon: SquareCheck,
          keywords: task.hulyKey ?? '',
          run: () => openTaskPanel({ taskId: task.id, projectId: task.projectId }),
          alt: () => start({ projectId: task.projectId, taskId: task.id }),
        });
      }
    if (q.trim())
      for (const n of notes.data ?? []) {
        const text = (n.title || n.body).split('\n')[0]!;
        out.push({ id: `n-${n.id}`, group: 'Notes', label: text.length > 80 ? `${text.slice(0, 80)}…` : text, hint: n.projectId ? names.get(n.projectId) : undefined, icon: FileText, keywords: n.body, run: () => void navigate({ to: '/notes' }) });
      }
    return out;
  }, [open, q, timer.data, workday.data, projects.data, board.data, catalog.data, notes.data, flows, navigate, start, stop, complete, endBreak]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items.filter((i) => i.group === 'Actions' || i.group === 'Go to');
    const words = s.split(/\s+/);
    const score = (i: Item) => {
      const hay = `${i.label} ${i.hint ?? ''} ${i.keywords ?? ''}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return -1;
      return (i.label.toLowerCase().startsWith(s) ? 3 : 0) + (i.group === 'Actions' ? 1 : 0);
    };
    const groups: Item['group'][] = ['Actions', 'Tasks', 'Projects', 'Go to', 'Notes'];
    return items
      .map((i) => ({ i, sc: score(i) }))
      .filter((x) => x.sc >= 0)
      .sort((a, b) => groups.indexOf(a.i.group) - groups.indexOf(b.i.group) || b.sc - a.sc)
      .slice(0, 40)
      .map((x) => x.i);
  }, [items, q]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (i: Item | undefined, alt = false) => {
    if (!i) return;
    setOpen(false);
    (alt && i.alt ? i.alt : i.run)();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--mt-overlay)] px-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            initial={{ y: -8, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="mt-themed flex max-h-[70vh] w-full max-w-[620px] flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-[var(--mt-shadow-pop)]"
          >
            <label className="flex items-center gap-2.5 border-b border-line px-4 text-text-3">
              <Search size={17} aria-hidden="true" />
              <input
                ref={input}
                autoFocus
                role="combobox"
                aria-expanded="true"
                aria-controls="mt-palette-list"
                aria-activedescendant={shown[active] ? `pal-${shown[active].id}` : undefined}
                aria-label="Search or run a command"
                placeholder="Search tasks, projects, notes, or type a command…"
                value={q}
                onChange={(e) => (setQ(e.target.value), setActive(0))}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, shown.length - 1)));
                  else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
                  else if (e.key === 'Enter') (e.preventDefault(), run(shown[active], e.shiftKey));
                  else if (e.key === 'Escape') (e.preventDefault(), setOpen(false));
                }}
                className="min-h-[52px] flex-1 border-0 bg-transparent text-[15px] text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
              />
              <kbd className="rounded-[4px] border border-line px-1.5 font-sans text-[11px]">Esc</kbd>
            </label>
            <ul id="mt-palette-list" ref={list} role="listbox" aria-label="Results" className="mt-scroll m-0 min-h-0 flex-1 list-none overflow-y-auto p-1.5">
              {shown.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-text-3">Nothing matches “{q.trim()}”.</li>}
              {shown.map((i, idx) => {
                const first = idx === 0 || shown[idx - 1]!.group !== i.group;
                const Icon = i.icon;
                return (
                  <li key={i.id} role="presentation">
                    {first && <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-text-3">{i.group}</div>}
                    <div
                      id={`pal-${i.id}`}
                      role="option"
                      aria-selected={idx === active}
                      data-index={idx}
                      onMouseMove={() => idx !== active && setActive(idx)}
                      onMouseDown={(e) => (e.preventDefault(), run(i, e.shiftKey))}
                      className={`flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] ${idx === active ? 'bg-hover' : ''}`}
                    >
                      {i.color ? (
                        <span aria-hidden="true" className="ml-0.5 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: i.color }} />
                      ) : Icon ? (
                        <Icon size={15} aria-hidden="true" className="shrink-0 text-text-3" />
                      ) : null}
                      <span className="min-w-0 flex-1 truncate text-text">{i.label}</span>
                      {i.hint && <span className="max-w-[40%] shrink-0 truncate text-xs text-text-3">{i.hint}</span>}
                      {idx === active && (
                        <span className="flex shrink-0 items-center gap-1 text-[11px] text-text-3">
                          {i.alt && <span className="mr-1.5">Shift ↵ start timer</span>}
                          <CornerDownLeft size={12} aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11px] text-text-3">
              <span>↑↓ to move</span>
              <span>↵ to open or run</span>
              <span>Shift ↵ on a task starts its timer</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
