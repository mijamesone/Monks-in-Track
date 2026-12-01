import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Check, ChevronDown, Clock, Coffee, ExternalLink, Pause, Play, RotateCcw, Undo2, Utensils } from 'lucide-react';
import { BackMessageDialog, BreakDialog, startMessageCopied } from './Breaks.tsx';
import { EditStartDialog, RevisionDialog } from './TimerTools.tsx';
import { useStartTimer } from '../lib/actions.ts';
import { clock, duration, timeOfDay, MINUTE } from '../lib/format.ts';
import { useAction, useCatalog, useNow, useTimer, useWorkday } from '../lib/queries.ts';
import { Button, Chip, CompanyDot, companyColor } from './ui.tsx';

/** The bar pinned above every screen: workday state, the running timer and its controls. */
export function TimerBar() {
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
  const breakButtons = workdayOpen && !t?.break && (
    <span className="ml-auto flex gap-2">
      <Button size="sm" variant="ghost" onClick={() => setBreakMenu(true)} aria-label="Take a break" title="Lunch or a short break">
        <Coffee size={15} aria-hidden="true" /> Break <ChevronDown size={13} aria-hidden="true" />
      </Button>
    </span>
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
    <header className="mt-themed sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur">
      {t?.review && (
        <div role="alert" className="flex flex-wrap items-center gap-3 bg-amber px-6 py-2.5 text-sm text-on-fill">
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
      <div className="flex min-h-[60px] flex-wrap items-center gap-3 px-6 py-2.5">
        <Chip>{workdayChip}</Chip>
        <AnimatePresence mode="wait" initial={false}>
          {t?.break ? (
            <motion.div key="break" className="flex items-center gap-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              {t.break.kind === 'lunch' ? <Utensils size={18} aria-hidden="true" className="text-text-2" /> : <Coffee size={18} aria-hidden="true" className="text-text-2" />}
              <span className="text-sm font-semibold" title={t.break.note ?? undefined}>
                {t.break.kind === 'lunch' ? 'On lunch' : 'On a break'}
              </span>
              <span className="num font-head text-[17px] font-extrabold">{clock(now - t.break.startedAt)}</span>
              {t.breakPlannedEnd && <span className="num text-[13px] text-text-2">until {timeOfDay(t.breakPlannedEnd)}</span>}
              <Button size="sm" variant="primary" onClick={() => void backToWork()} disabled={endBreak.isPending}>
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
            <motion.div key={`run-${running.id}`} className="flex min-w-0 flex-1 items-center gap-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              <span className="mt-live-dot" aria-hidden="true" />
              <CompanyDot color={companyColor(companies[companyIndex], Math.max(0, companyIndex))} />
              <span className="min-w-0 shrink truncate text-sm font-semibold" title={[ctx.projectName, ctx.taskName].filter(Boolean).join(' › ')}>
                {ctx.projectName}
                {ctx.taskName && <span className="text-text-2"> › {ctx.taskName}</span>}
                {running.kind === 'revision' && ctx.revision && <span className="text-accent-ink"> · Revision {ctx.revision.number}</span>}
              </span>
              <span className="num shrink-0 font-head text-[19px] font-extrabold tracking-[-0.02em]" title="Today on this task">
                {clock(todayTotal)}
              </span>
              {(ctx.todayPriorMs ?? 0) > 0 && <span className="num hidden shrink-0 text-[12px] text-text-3 lg:inline">this session {clock(elapsed)}</span>}
              {left !== null && (
                <span className={`num shrink-0 text-[13px] ${left < 0 ? 'font-semibold text-danger' : 'text-text-2'}`}>
                  {left >= 0 ? `${clock(left)} left` : `${clock(-left)} over`}
                </span>
              )}
              <span className="flex shrink-0 gap-2">
                <Button size="sm" variant="primary" onClick={() => stop.mutate({})} aria-label="Pause timer">
                  <Pause size={15} aria-hidden="true" /> Pause
                </Button>
                {running.taskId && (
                  <Button size="sm" variant="done" onClick={() => complete.mutate({ id: running.taskId! })}>
                    <Check size={15} aria-hidden="true" /> Done
                  </Button>
                )}
                <Button size="sm" variant={running.kind === 'revision' ? 'soft' : 'ghost'} onClick={() => setRevision(true)} aria-label="Revision mode" title="Revision mode">
                  <RotateCcw size={14} aria-hidden="true" /> {running.kind === 'revision' ? 'Revision on' : ''}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label="Edit start time">
                  <Clock size={14} aria-hidden="true" /> {timeOfDay(running.startedAt)}
                </Button>
                {ctx.hulyUrl && (
                  <a href={ctx.hulyUrl} target="_blank" rel="noreferrer" aria-label="Open in Huly" title="Open in Huly" className="inline-flex min-h-8 items-center gap-1.5 rounded-field border border-line px-2.5 text-[13px] font-semibold text-text hover:bg-surface-2">
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
              </span>
            </motion.div>
          ) : (
            <motion.div key="idle" className="flex items-center gap-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              {t?.paused && last && lastCtx ? (
                <>
                  <span className="rounded-full bg-amber px-2.5 py-0.5 text-xs font-semibold text-on-fill">Paused</span>
                  <span className="min-w-0 truncate text-sm font-semibold">
                    {lastCtx.projectName}
                    {lastCtx.taskName && <span className="text-text-2"> › {lastCtx.taskName}</span>}
                  </span>
                  <span className="num font-head text-[19px] font-extrabold tracking-[-0.02em] text-text-2" title="Today on this task">
                    {clock(pausedTotal)}
                  </span>
                  <Button size="sm" variant="primary" onClick={() => start({ projectId: last.projectId, taskId: last.taskId, kind: last.kind as 'work', revisionRoundId: last.revisionRoundId })}>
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
                <span className="text-sm text-text-2">No timer running. Start one from Today's focus.</span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {breakButtons}
      </div>
      <EditStartDialog open={editing} onClose={() => setEditing(false)} />
      <BreakDialog open={breakMenu} onClose={() => setBreakMenu(false)} />
      <BackMessageDialog kind={back} workdayId={t?.workdayId ?? null} onClose={() => setBack(null)} />
      <RevisionDialog open={revision} onClose={() => setRevision(false)} />
    </header>
  );
}
