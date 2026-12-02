import { AnimatePresence, motion } from 'motion/react';
import { Check, Coffee, Pause, Play, SkipForward, Square, Timer, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStartTimer } from '../lib/actions.ts';
import { clock, duration, MINUTE } from '../lib/format.ts';
import { markDue, nextFocus, phaseName, startBreakPhase, startPomodoro, stopPomodoro, usePomodoro, type Lengths } from '../lib/pomodoro.ts';
import { useAction, useCatalog, useNow, useTimer } from '../lib/queries.ts';
import { chime, notify } from '../lib/sound.ts';
import { Button } from './ui.tsx';

export const openFocus = () => window.dispatchEvent(new Event('mt:focus'));

function useLengths(): Lengths {
  const catalog = useCatalog();
  return catalog.data?.settings.pomodoro ?? { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 };
}

/** Pomodoro actions shared by the focus screen and the small reminder card. */
function usePomodoroActions() {
  const lengths = useLengths();
  const timer = useTimer();
  const { start } = useStartTimer();
  const startBreak = useAction<{ kind: 'break'; minutes: number; reason: string }, unknown>('/api/breaks/start');
  const endBreak = useAction<{ resume: boolean }, unknown>('/api/breaks/end');
  return {
    lengths,
    /** Focus round over: start the break (pausing the work timer as a short break) and its countdown. */
    takeBreak: () => {
      const p = lengths;
      startBreakPhase(p);
      if (timer.data?.running) startBreak.mutate({ kind: 'break', minutes: p.shortBreak, reason: 'Pomodoro break' });
    },
    skipBreak: () => nextFocus(lengths),
    /** Break over: back to work on the same task and the next focus round. */
    backToFocus: () => {
      nextFocus(lengths);
      if (timer.data?.break) endBreak.mutate({ resume: true });
      else if (!timer.data?.running && timer.data?.lastStopped) {
        const l = timer.data.lastStopped;
        start({ projectId: l.projectId, taskId: l.taskId, kind: l.kind as 'work', revisionRoundId: l.revisionRoundId });
      }
    },
  };
}

/** Rings once when a Pomodoro phase runs out, even when the focus screen is closed. */
function usePomodoroAlarm() {
  const pomo = usePomodoro();
  const now = useNow();
  const rang = useRef<number | null>(null);
  useEffect(() => {
    if (!pomo || pomo.due || now < pomo.endsAt || rang.current === pomo.endsAt) return;
    rang.current = pomo.endsAt;
    markDue();
    chime();
    if (pomo.phase === 'focus') notify('Focus round done', 'Time for a break.');
    else notify('Break is over', 'Back to focus?');
  }, [pomo, now]);
}

/**
 * Focus mode (Phase 2): the running task on a calm full screen with a big clock, Done and Pause,
 * and an optional Pomodoro. Esc or the close button leaves it; a running Pomodoro keeps going.
 */
export function FocusMode() {
  const [open, setOpen] = useState(false);
  usePomodoroAlarm();
  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mt:focus', show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mt:focus', show);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <>
      <AnimatePresence>{open && <FocusScreen onClose={() => setOpen(false)} />}</AnimatePresence>
      {!open && <PomodoroCard onOpen={() => setOpen(true)} />}
    </>
  );
}

function FocusScreen({ onClose }: { onClose: () => void }) {
  const timer = useTimer();
  const now = useNow(timer.data?.now);
  const pomo = usePomodoro();
  const actions = usePomodoroActions();
  const stop = useAction<Record<string, never>, unknown>('/api/timer/stop');
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const { start } = useStartTimer();
  const t = timer.data;
  const running = t?.running ?? null;
  const ctx = t?.runningContext ?? null;
  const last = t?.lastStopped ?? null;
  const lastCtx = t?.lastStoppedContext ?? null;
  const name = ctx ? (ctx.taskName ?? ctx.projectName) : lastCtx ? (lastCtx.taskName ?? lastCtx.projectName) : null;
  const project = ctx?.taskName ? ctx.projectName : lastCtx?.taskName ? lastCtx.projectName : null;
  const elapsed = running ? now - running.startedAt : 0;
  const today = ctx ? ctx.todayPriorMs + elapsed : lastCtx && last ? lastCtx.todayPriorMs + ((last.endedAt ?? now) - last.startedAt) : 0;
  const est = ctx?.estimateMinutes ? ctx.estimateMinutes * MINUTE : null;
  const used = ctx ? ctx.priorMs + elapsed : 0;
  const left = pomo ? Math.max(0, pomo.endsAt - now) : 0;
  const phaseLen = pomo ? (pomo.phase === 'focus' ? actions.lengths.focus : pomo.phase === 'short' ? actions.lengths.shortBreak : actions.lengths.longBreak) * MINUTE : 1;
  const ring = pomo ? 1 - left / phaseLen : 0;
  const R = 130;
  const C = 2 * Math.PI * R;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Focus mode"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#0d0a17] px-6 text-white"
      style={{ backgroundImage: 'radial-gradient(1000px 600px at 50% 0%, rgba(125,64,255,0.35), transparent 70%), radial-gradient(700px 400px at 85% 100%, rgba(255,101,88,0.18), transparent 70%)' }}
    >
      <button type="button" onClick={onClose} aria-label="Leave focus mode" className="absolute top-5 right-5 inline-flex items-center gap-1.5 rounded-field px-3 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">
        <X size={16} aria-hidden="true" /> Esc
      </button>

      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-xs font-semibold tracking-[0.12em] text-white/50 uppercase">{running ? 'Focusing on' : t?.break ? 'On a break' : 'Paused'}</span>
        <h2 className="m-0 max-w-[720px] text-[28px] leading-tight font-semibold">{name ?? 'Nothing running'}</h2>
        {project && <span className="text-sm text-white/60">{project}</span>}
      </div>

      <div className="relative flex h-[300px] w-[300px] items-center justify-center">
        <svg width="300" height="300" viewBox="0 0 300 300" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="150" cy="150" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          {pomo && (
            <circle
              cx="150"
              cy="150"
              r={R}
              fill="none"
              stroke={pomo.phase === 'focus' ? '#7d40ff' : '#22c55e'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - ring)}
              style={{ transition: 'stroke-dashoffset 1s linear' }}
            />
          )}
        </svg>
        <div className="flex flex-col items-center gap-1">
          {pomo ? (
            <>
              <span className="text-xs font-semibold text-white/60">
                {phaseName(pomo.phase)}
                {pomo.phase === 'focus' ? ` · round ${pomo.round} of ${actions.lengths.longEvery ?? 4}` : ''}
              </span>
              <span className="num text-[56px] leading-none font-semibold tracking-[-0.02em]">{clock(left).replace(/^0?0:/, '')}</span>
              <span className="num text-sm text-white/60">today {clock(today)}</span>
            </>
          ) : (
            <>
              <span className="num text-[56px] leading-none font-semibold tracking-[-0.02em]">{clock(today)}</span>
              <span className="text-sm text-white/60">today on this {project ? 'task' : 'project'}</span>
            </>
          )}
        </div>
      </div>

      {est !== null && (
        <div className="flex w-[300px] flex-col gap-1.5">
          <div className="h-1.5 rounded-full bg-white/10">
            <div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, (used / est) * 100)}%`, background: used > est ? '#ff6558' : '#7d40ff' }} />
          </div>
          <span className="num text-center text-xs text-white/60">{used <= est ? `${clock(est - used)} left of ${duration(est)}` : `${clock(used - est)} over ${duration(est)}`}</span>
        </div>
      )}

      {pomo?.due && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-2 rounded-card bg-white/10 px-4 py-3 text-sm">
          {pomo.phase === 'focus' ? (
            <>
              <span>Round {pomo.round} done. Take a break?</span>
              <Button size="sm" variant="brand" onClick={actions.takeBreak}>
                <Coffee size={14} aria-hidden="true" /> Start break
              </Button>
              <Button size="sm" className="!border-white/20 !bg-transparent !text-white" onClick={actions.skipBreak}>
                <SkipForward size={14} aria-hidden="true" /> Keep going
              </Button>
            </>
          ) : (
            <>
              <span>Break is over.</span>
              <Button size="sm" variant="brand" onClick={actions.backToFocus}>
                <Play size={14} aria-hidden="true" /> Back to focus
              </Button>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        {running ? (
          <Button variant="brand" onClick={() => stop.mutate({})}>
            <Pause size={15} aria-hidden="true" /> Pause
          </Button>
        ) : (
          last &&
          !t?.break && (
            <Button variant="brand" onClick={() => start({ projectId: last.projectId, taskId: last.taskId, kind: last.kind as 'work', revisionRoundId: last.revisionRoundId })}>
              <Play size={15} aria-hidden="true" /> Resume
            </Button>
          )
        )}
        {running?.taskId && (
          <Button className="!border-white/20 !bg-transparent !text-white hover:!bg-white/10" onClick={() => complete.mutate({ id: running.taskId! })}>
            <Check size={15} aria-hidden="true" /> Done
          </Button>
        )}
        {pomo ? (
          <Button className="!border-white/20 !bg-transparent !text-white hover:!bg-white/10" onClick={stopPomodoro}>
            <Square size={13} aria-hidden="true" /> Stop Pomodoro
          </Button>
        ) : (
          <Button className="!border-white/20 !bg-transparent !text-white hover:!bg-white/10" onClick={() => startPomodoro(actions.lengths)}>
            <Timer size={15} aria-hidden="true" /> Start Pomodoro ({actions.lengths.focus}m)
          </Button>
        )}
      </div>
    </motion.div>
  );
}

/** Outside focus mode: a small card while a Pomodoro runs, with the next step when a phase ends. */
function PomodoroCard({ onOpen }: { onOpen: () => void }) {
  const pomo = usePomodoro();
  const now = useNow();
  const actions = usePomodoroActions();
  if (!pomo) return null;
  const left = Math.max(0, pomo.endsAt - now);
  return (
    <div
      role="status"
      aria-label="Pomodoro"
      className={`mt-themed fixed right-6 bottom-6 z-30 flex items-center gap-2 rounded-[10px] border bg-surface py-1.5 pr-1.5 pl-3 text-[13px] shadow-[var(--mt-shadow-pop)] ${pomo.due ? 'border-accent' : 'border-line'}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${pomo.phase === 'focus' ? 'bg-accent' : 'bg-[var(--mt-mint)]'}`} />
      <button type="button" onClick={onOpen} className="flex items-center gap-2 text-left hover:underline" title="Open focus mode">
        <span className="font-medium">{phaseName(pomo.phase)}</span>
        <span className="num text-text-2">{pomo.due ? 'done' : clock(left).replace(/^0?0:/, '')}</span>
      </button>
      {pomo.due && pomo.phase === 'focus' && (
        <>
          <Button size="sm" variant="brand" onClick={actions.takeBreak}>
            Start break
          </Button>
          <Button size="sm" variant="quiet" onClick={actions.skipBreak}>
            Keep going
          </Button>
        </>
      )}
      {pomo.due && pomo.phase !== 'focus' && (
        <Button size="sm" variant="brand" onClick={actions.backToFocus}>
          Back to focus
        </Button>
      )}
      <button type="button" aria-label="Stop Pomodoro" onClick={stopPomodoro} className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-text-3 hover:bg-hover hover:text-text">
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
