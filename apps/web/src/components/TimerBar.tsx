import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Check, ChevronDown, Clock, Coffee, ExternalLink, Pause, Play, RotateCcw, RotateCw, Target, Undo2, Utensils } from 'lucide-react';
import { openFocus } from './FocusMode.tsx';
import { useDesktopUpdate } from '../lib/desktop.ts';
import { useRouterState } from '@tanstack/react-router';
import { SearchBox } from './Search.tsx';
import { BackMessageDialog, BreakDialog, startMessageCopied } from './Breaks.tsx';
import { EditStartDialog, RevisionDialog } from './TimerTools.tsx';
import { useStartTimer } from '../lib/actions.ts';
import { clock, duration, timeOfDay, MINUTE } from '../lib/format.ts';
import { useAction, useCatalog, useNow, useTimer, useWorkday } from '../lib/queries.ts';
import { Button, Chip, CompanyDot, companyColor } from './ui.tsx';

const TITLES: Record<string, string> = {
  '': 'Home',
  plan: 'Plan',
  projects: 'Projects',
  time: 'Time',
  calendar: 'Calendar',
  notes: 'Notes',
  reports: 'Reports',
  settings: 'Settings',
};

const iconBtn =
  'inline-flex h-[26px] min-w-[26px] items-center justify-center gap-1 rounded-[6px] px-1.5 text-[12px] font-medium text-accent-ink transition-colors hover:bg-[var(--mt-accent-line)]';

/**
 * The top bar (Option A): page title, workday chip, search (Ctrl K), the timer chip with its controls, and Break.
 */
export function TimerBar() {
  const section = useRouterState({ select: (s) => s.location.pathname.split('/')[1] ?? '' });
  const title = TITLES[section] ?? 'MonksTracker';
  const timer = useTimer();
  const workday = useWorkday();
  const catalog = useCatalog();
  const now = useNow(timer.data?.now);
  const stop = useAction<Record<string, never>, unknown>('/api/timer/stop');
  const endBreak = useAction<{ resume: boolean }, unknown>('/api/breaks/end');
  const cancelBreak = useAction<Record<string, never>, unknown>('/api/breaks/cancel');
  const extend = useAction<{ minutes: number }, unknown>('/api/breaks/extend');
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const review = useAction<{ action: string }, unknown>('/api/timer/review');
  const { start } = useStartTimer();
  const [editing, setEditing] = useState(false);
  const [revision, setRevision] = useState(false);
  const [breakMenu, setBreakMenu] = useState(false);
  const [back, setBack] = useState<'lunch' | 'break' | null>(null);
  // The command palette's "Take a break" opens the same menu.
  useEffect(() => {
    const open = () => setBreakMenu(true);
    window.addEventListener('mt:break', open);
    return () => window.removeEventListener('mt:break', open);
  }, []);

  const t = timer.data;
  const running = t?.running ?? null;
  const ctx = t?.runningContext ?? null;
  const companies = catalog.data?.companies ?? [];
  const companyIndex = companies.findIndex((c) => c.id === ctx?.companyId);
  const wd = workday.data?.workday ?? null;

  const elapsed = running ? now - running.startedAt : 0;
  // The big clock is today's total on this task, so it carries on after a pause; the session is shown small.
  const todayTotal = (ctx?.todayPriorMs ?? 0) + elapsed;
  const last = t?.lastStopped ?? null;
  const lastCtx = t?.lastStoppedContext ?? null;
  const pausedTotal = last && lastCtx ? lastCtx.todayPriorMs + ((last.endedAt ?? now) - last.startedAt) : 0;
  const estimateMs = ctx?.estimateMinutes ? ctx.estimateMinutes * MINUTE : null;
  const used = (ctx?.priorMs ?? 0) + elapsed;
  const left = estimateMs === null ? null : estimateMs - used;

  const workdayOpen = !!wd && !wd.workday.checkOutAt;
  const update = useDesktopUpdate();
  const updateButton = update.state?.status === 'ready' && (
    <Button size="sm" variant="brand" className="min-h-[34px] shrink-0" onClick={update.install} title={`Version ${update.state.version} is ready. MonksTracker restarts in a few seconds; your timer keeps going.`}>
      <RotateCw size={14} aria-hidden="true" /> Restart to update
    </Button>
  );
  const breakButtons = workdayOpen && !t?.break && (
    <Button size="sm" variant="ghost" className="min-h-[34px] shrink-0" onClick={() => setBreakMenu(true)} aria-label="Take a break" title="Lunch or a short break">
      <Coffee size={15} aria-hidden="true" /> Break <ChevronDown size={13} aria-hidden="true" />
    </Button>
  );
  const backToWork = async () => {
    const b = t?.break;
    await endBreak.mutateAsync({ resume: true });
    if (b && startMessageCopied(b.id)) setBack(b.kind === 'lunch' ? 'lunch' : 'break');
  };
  const workdayChip = !wd
    ? 'Workday not started'
    : wd.workday.checkOutAt
      ? `Ended at ${timeOfDay(wd.workday.checkOutAt)}`
      : `Working since ${timeOfDay(wd.workday.checkInAt)}`;

  return (
    <header className="mt-themed sticky top-0 z-20 border-b border-line bg-surface">
      {t?.review && (
        <div role="alert" className="flex flex-wrap items-center gap-3 bg-amber px-5 py-2.5 text-sm text-on-fill">
          <span className="font-semibold">
            {t.review.reason === 'unattended_gap'
              ? `The timer kept running while you were away (${duration(t.review.unattendedMs)} since ${timeOfDay(t.review.lastSeenAt)}).`
              : `This timer has run ${duration(t.review.unattendedMs)} without you touching anything.`}
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="ghost" className="!border-on-fill/30 !text-on-fill" onClick={() => review.mutate({ action: 'keep_all' })}>
              Keep it all
            </Button>
            <Button size="sm" variant="ghost" className="!border-on-fill/30 !text-on-fill" onClick={() => review.mutate({ action: 'discard_unattended' })}>
              Stop at {timeOfDay(t.review.lastSeenAt)}
            </Button>
          </span>
        </div>
      )}
      <div className="flex min-h-[54px] flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2.5">
        <span className="shrink-0 text-sm font-semibold">{title}</span>
        <Chip className="shrink-0">{workdayChip}</Chip>
        <SearchBox />
        <AnimatePresence mode="wait" initial={false}>
          {t?.break ? (
            <motion.div
              key="break"
              className="flex flex-wrap items-center gap-2 rounded-field border border-[var(--mt-chip-revision-bg)] bg-[var(--mt-col-revision)] py-1 pr-1 pl-2.5"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
            >
              {t.break.kind === 'lunch' ? <Utensils size={18} aria-hidden="true" className="text-text-2" /> : <Coffee size={18} aria-hidden="true" className="text-text-2" />}
              <span className="text-sm font-semibold" title={t.break.note ?? undefined}>
                {t.break.kind === 'lunch' ? 'On lunch' : 'On a break'}
              </span>
              <span className="num text-sm font-semibold">{clock(now - t.break.startedAt)}</span>
              {t.breakPlannedEnd && <span className="num text-[13px] text-text-2">until {timeOfDay(t.breakPlannedEnd)}</span>}
              <Button size="sm" variant="brand" onClick={() => void backToWork()} disabled={endBreak.isPending}>
                {t.resumeContext ? `Back to ${t.resumeContext.taskName ?? t.resumeContext.projectName}` : 'Back to work'}
              </Button>
              <Button size="sm" onClick={() => extend.mutate({ minutes: 5 })} disabled={extend.isPending} aria-label="Extend the break by 5 minutes">
                +5m
              </Button>
              <Button size="sm" onClick={() => extend.mutate({ minutes: 15 })} disabled={extend.isPending} aria-label="Extend the break by 15 minutes">
                +15m
              </Button>
              <Button size="sm" variant="danger" onClick={() => cancelBreak.mutate({})} disabled={cancelBreak.isPending} title="Started by mistake? Removes the break as if it never happened; your timer carries on.">
                <Undo2 size={14} aria-hidden="true" /> Cancel break
              </Button>
            </motion.div>
          ) : running && ctx ? (
            <motion.div
              key={`run-${running.id}`}
              role="group"
              aria-label="Running timer"
              className="flex min-w-0 items-center gap-2 rounded-field border border-accent-line bg-accent-soft py-1 pr-1 pl-2.5 text-text"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
            >
              <span className="mt-live-dot" aria-hidden="true" />
              <span className="max-w-[170px] min-w-[60px] shrink truncate text-[13px] text-accent-ink" title={[ctx.projectName, ctx.taskName].filter(Boolean).join(' › ')}>
                {ctx.taskName ?? ctx.projectName}
                {ctx.taskName && <span className="opacity-75"> · {ctx.projectName}</span>}
              </span>
              <span className="num shrink-0 text-sm font-semibold text-text" title="Today on this task">
                {clock(todayTotal)}
              </span>
              {(ctx.todayPriorMs ?? 0) > 0 && <span className="num hidden shrink-0 text-[12px] text-text-3 2xl:inline">this session {clock(elapsed)}</span>}
              {left !== null && (
                <span className={`num shrink-0 text-[12px] ${left < 0 ? 'font-semibold text-danger' : 'text-text-3'}`}>
                  {left >= 0 ? `${clock(left)} left` : `${clock(-left)} over`}
                </span>
              )}
              <span className="flex shrink-0 items-center gap-0.5">
                {running.taskId && (
                  <button type="button" className={iconBtn} onClick={() => complete.mutate({ id: running.taskId! })} aria-label="Done" title="Mark the task done">
                    <Check size={14} aria-hidden="true" />
                  </button>
                )}
                <button type="button" className={`${iconBtn} ${running.kind === 'revision' ? 'bg-[var(--mt-accent-line)]' : ''}`} onClick={() => setRevision(true)} aria-label="Revision mode" title={running.kind === 'revision' && ctx.revision ? `Revision round ${ctx.revision.number}` : 'Revision mode'}>
                  <RotateCcw size={13} aria-hidden="true" /> {running.kind === 'revision' ? 'Revision on' : ''}
                </button>
                <button type="button" className={iconBtn} onClick={openFocus} aria-label="Focus mode" title="Focus mode (Pomodoro)">
                  <Target size={13} aria-hidden="true" />
                </button>
                <button type="button" className={iconBtn} onClick={() => setEditing(true)} aria-label="Edit start time" title={`Started at ${timeOfDay(running.startedAt)}`}>
                  <Clock size={13} aria-hidden="true" />
                </button>
                {ctx.hulyUrl && (
                  <a href={ctx.hulyUrl} target="_blank" rel="noreferrer" aria-label="Open in Huly" title="Open in Huly" className={iconBtn}>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => stop.mutate({})}
                  aria-label="Pause timer"
                  title="Pause"
                  className="ml-0.5 inline-flex h-[26px] w-[26px] items-center justify-center rounded-[6px] bg-accent text-on-accent hover:bg-[var(--mt-purple-600)]"
                >
                  <Pause size={12} strokeWidth={3} aria-hidden="true" />
                </button>
              </span>
            </motion.div>
          ) : (
            <motion.div key="idle" className="flex items-center gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              {t?.paused && last && lastCtx ? (
                <>
                  <span className="rounded-chip bg-amber px-2 py-0.5 text-[11px] font-semibold text-on-fill uppercase">Paused</span>
                  <span className="max-w-[220px] min-w-0 truncate text-[13px] font-medium">
                    {lastCtx.projectName}
                    {lastCtx.taskName && <span className="text-text-2"> › {lastCtx.taskName}</span>}
                  </span>
                  <span className="num text-sm font-semibold text-text-2" title="Today on this task">
                    {clock(pausedTotal)}
                  </span>
                  <Button size="sm" variant="brand" onClick={() => start({ projectId: last.projectId, taskId: last.taskId, kind: last.kind as 'work', revisionRoundId: last.revisionRoundId })}>
                    <Play size={15} aria-hidden="true" /> Resume
                  </Button>
                  {last.taskId && (
                    <Button size="sm" variant="done" onClick={() => complete.mutate({ id: last.taskId! })}>
                      <Check size={15} aria-hidden="true" /> Done
                    </Button>
                  )}
                </>
              ) : t?.lastStopped && t.lastStoppedContext ? (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() =>
                    start({ projectId: t.lastStopped!.projectId, taskId: t.lastStopped!.taskId, kind: t.lastStopped!.kind as 'work', revisionRoundId: t.lastStopped!.revisionRoundId })
                  }
                >
                  <Play size={15} aria-hidden="true" /> Resume {t.lastStoppedContext.taskName ?? t.lastStoppedContext.projectName}
                </Button>
              ) : (
                <span className="text-[13px] text-text-3">No timer running</span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {breakButtons}
        {updateButton}
      </div>
      <EditStartDialog open={editing} onClose={() => setEditing(false)} />
      <BreakDialog open={breakMenu} onClose={() => setBreakMenu(false)} />
      <BackMessageDialog kind={back} workdayId={t?.workdayId ?? null} onClose={() => setBack(null)} />
      <RevisionDialog open={revision} onClose={() => setRevision(false)} />
    </header>
  );
}
