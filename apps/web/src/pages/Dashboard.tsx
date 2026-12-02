import { AnimatePresence, motion } from 'motion/react';
import { Check, Pause, Play, Target } from 'lucide-react';
import { openFocus } from '../components/FocusMode.tsx';
import { useEffect, useMemo } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { openTaskPanel } from '../components/TaskPanel.tsx';
import { Button, Card, Chip, CompanyDot, EmptyState, Label, StatusChip, StatusRing, Tag, companyColor, dueTone, statusVar } from '../components/ui.tsx';
import { useStartTimer } from '../lib/actions.ts';
import { useCompany } from '../lib/company.tsx';
import { clock, dueLabel, duration, greeting, longDate, signedMinutes, timeOfDay, MINUTE } from '../lib/format.ts';
import { useAction, useCatalog, useNow, useProjects, useReports, useTimer, useToday, useWorkday } from '../lib/queries.ts';
import { CheckInEditor, CheckInWarning, MakeUpReminder, useWorkdayFlows } from '../components/WorkdayFlows.tsx';
import {
  AlertsCard,
  ComingCard,
  CompletedTodayCard,
  DeadlinesCard,
  ProductivityCard,
  QuickSwitchCard,
  RevisionsDueCard,
  SuggestionsCard,
  TodaysMessagesCard,
  TomorrowCard,
  useDashboardData,
} from '../components/DashboardCards.tsx';
import type { ProjectSummary, Task, WorkdaySummary } from '../lib/types.ts';

const enter = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } };

/** Dashboard with three states that change with your day (spec screen 1). */
export function Dashboard() {
  const workday = useWorkday();
  const timer = useTimer();
  const now = useNow(timer.data?.now);
  const wd = workday.data?.workday ?? null;
  const state = !wd ? 'before' : wd.workday.checkOutAt ? 'after' : 'during';
  const flows = useWorkdayFlows();
  const hash = useRouterState({ select: (s) => s.location.hash });
  // "Revisions due" in the sidebar links here with #revisions-due.
  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [hash, state]);

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-text-3">{longDate(now)}</span>
          <h1 className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.01em]">{greeting(now)}</h1>
        </div>
        {state === 'during' && (
          <Button variant="primary" onClick={flows.openEnd}>
            End Workday
          </Button>
        )}
      </div>
      {workday.isLoading ? (
        <div className="h-48 animate-pulse rounded-card bg-sunken" aria-label="Loading" />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div key={state} {...enter} className="flex flex-col gap-4">
            {state === 'before' && <BeforeWork carryOver={workday.data?.carryOver ?? []} />}
            {state === 'during' && <DuringWork now={now} />}
            {state === 'after' && wd && <AfterWork summary={wd} />}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}

function useProjectMap() {
  const { companyId } = useCompany();
  const projects = useProjects(companyId === 'all' ? undefined : companyId);
  return useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p])), [projects.data]);
}

function BeforeWork({ carryOver }: { carryOver: Task[] }) {
  const flows = useWorkdayFlows();
  return (
    <>
      <Card className="flex flex-col items-start gap-3 p-6">
        <span className="text-[15px] font-semibold">Ready when you are</span>
        <p className="m-0 max-w-xl text-sm text-text-3">
          Start Workday records your check-in time right away, then helps you carry over unfinished work, pick today's focus, note a blocker and copy your morning message.
        </p>
        <Button variant="primary" size="lg" onClick={flows.openStart}>
          Start Workday
        </Button>
      </Card>
      <MakeUpReminder />
      <BeforeCards carryOver={carryOver} />
    </>
  );
}

function BeforeCards({ carryOver }: { carryOver: Task[] }) {
  const dash = useDashboardData();
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="flex flex-col gap-4 lg:col-span-8">
        <FocusList title="Carried over from yesterday" tasks={carryOver} emptyText="Nothing unfinished from yesterday." />
        <SuggestionsCard />
      </div>
      <div className="flex flex-col gap-4 lg:col-span-4">
        <AlertsCard data={dash.data} morningCopied={null} workdayOpen={false} />
        <DeadlinesCard data={dash.data} />
        <ComingCard title="Today's meetings">Google Calendar meetings with Join buttons arrive in Phase 3.</ComingCard>
      </div>
    </div>
  );
}

function DuringWork({ now }: { now: number }) {
  const today = useToday();
  const workday = useWorkday();
  const timer = useTimer();
  const flows = useWorkdayFlows();
  const wd = workday.data?.workday;
  const morning = useReports({ workdayId: wd?.workday.id, type: 'morning', limit: 1 }, !!wd);
  const running = timer.data?.running ?? null;
  const tracked = (wd?.trackedMs ?? 0) + (running ? Math.max(0, now - Math.max(running.startedAt, timer.data?.now ?? now)) : 0);
  const morningCopied = morning.data?.[0] ?? null;
  const dash = useDashboardData();

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {wd && (wd.workday.checkInAt > now || (wd.firstEntryAt !== null && wd.firstEntryAt < wd.workday.checkInAt)) && (
        <div className="lg:col-span-12">
          <CheckInWarning summary={wd} />
        </div>
      )}
      <div className="lg:col-span-8">
        <ActiveTimer now={now} />
      </div>
      <Card className="flex flex-col gap-2 p-5 lg:col-span-4" label="Workday">
        <span className="text-[15px] font-semibold">Workday</span>
        <span className="num text-[30px] leading-tight font-semibold tracking-[-0.01em]">{wd ? duration(now - wd.workday.checkInAt) : '–'}</span>
        {wd && <CheckInEditor summary={wd} />}
        <span className="text-[13px] text-text-3">Tracked {duration(tracked)}</span>
        <div className="mt-auto flex items-center justify-between gap-2 rounded-field border border-divider bg-surface-2 px-3 py-2 text-[13px]">
          {morningCopied ? (
            <>
              <span className="text-text-2">Morning message copied at {timeOfDay(morningCopied.createdAt)}</span>
              <button type="button" className="font-semibold text-accent-ink underline-offset-2 hover:underline" onClick={() => wd && flows.openMessage('morning', wd.workday.id)}>
                Open
              </button>
            </>
          ) : (
            <>
              <span className="text-text-2">Morning message not copied yet</span>
              <Button size="sm" variant="soft" onClick={flows.openStart}>
                Morning setup
              </Button>
            </>
          )}
        </div>
      </Card>
      <div className="flex flex-col gap-4 lg:col-span-8">
        <FocusList title="Today's focus" tasks={today.data ?? []} emptyText="Nothing planned for today yet. Plan your day on the Plan screen." />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <QuickSwitchCard data={dash.data} />
          <RevisionsDueCard data={dash.data} />
        </div>
      </div>
      <div className="flex flex-col gap-4 lg:col-span-4">
        <MakeUpReminder />
        <ProductivityCard data={dash.data} />
        <AlertsCard data={dash.data} morningCopied={morning.isSuccess ? !!morningCopied : null} workdayOpen />
        <CompletedTodayCard data={dash.data} />
        <DeadlinesCard data={dash.data} />
        <ComingCard title="Quick notes">Quick notes attached to projects and tasks arrive in Phase 2.</ComingCard>
      </div>
    </div>
  );
}

function ActiveTimer({ now }: { now: number }) {
  const timer = useTimer();
  const catalog = useCatalog();
  const stop = useAction<Record<string, never>, unknown>('/api/timer/stop');
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const { start } = useStartTimer();
  const t = timer.data;
  const companies = catalog.data?.companies ?? [];

  if (t?.break) {
    const end = t.breakPlannedEnd;
    return (
      <Card className="flex h-full flex-col justify-center gap-2 p-5" label="Active timer">
        <Label>{t.break.kind === 'lunch' ? 'On lunch' : 'On a break'}</Label>
        <span className="num text-[44px] leading-none font-semibold tracking-[-0.02em]">{clock(now - t.break.startedAt)}</span>
        <span className="text-sm text-text-2">
          {t.break.note ? `${t.break.note} · ` : ''}
          {end ? (now < end ? `ends at ${timeOfDay(end)}` : `${duration(now - end)} over`) : ''}
        </span>
      </Card>
    );
  }

  // Paused: the last work ended in this workday and nothing runs now.
  if (!t?.running && t?.paused && t.lastStopped && t.lastStoppedContext) {
    const last = t.lastStopped;
    const ctx = t.lastStoppedContext;
    const ci = companies.findIndex((c) => c.id === ctx.companyId);
    const total = ctx.todayPriorMs + ((last.endedAt ?? now) - last.startedAt);
    return (
      <Card className="flex h-full flex-col gap-2.5 p-5" label="Active timer">
        <div className="flex flex-wrap items-center gap-2">
          <Chip>
            <CompanyDot color={companyColor(companies[ci], Math.max(0, ci))} size={8} />
            {companies[ci]?.name ?? 'Company'}
          </Chip>
          <span className="rounded-chip bg-amber px-2 py-1 text-[11px] font-semibold text-on-fill">Paused at {last.endedAt ? timeOfDay(last.endedAt) : ''}</span>
        </div>
        <div>
          <div className="text-[15px] font-semibold">
            {ctx.taskName ?? ctx.projectName}
            {ctx.taskName && <span className="font-normal text-text-3"> · in {ctx.projectName}</span>}
          </div>
        </div>
        <div className="num text-[44px] leading-none font-semibold tracking-[-0.02em] text-text-2">{clock(total)}</div>
        <span className="-mt-2 text-[13px] text-text-2">today on this {ctx.taskName ? 'task' : 'project'}; Resume carries on from here</span>
        <div className="flex flex-wrap gap-2">
          <Button variant="brand" onClick={() => start({ projectId: last.projectId, taskId: last.taskId, kind: last.kind as 'work', revisionRoundId: last.revisionRoundId })}>
            <Play size={15} aria-hidden="true" /> Resume
          </Button>
          {last.taskId && (
            <Button variant="done" onClick={() => complete.mutate({ id: last.taskId! })}>
              <Check size={15} aria-hidden="true" /> Done
            </Button>
          )}
        </div>
      </Card>
    );
  }

  if (!t?.running || !t.runningContext) {
    return (
      <Card className="flex h-full flex-col justify-center gap-1.5 p-5">
        <Label>Active timer</Label>
        <span className="text-[17px] font-semibold">Nothing running</span>
        <span className="text-[13px] text-text-3">Press play on a task below to start tracking.</span>
      </Card>
    );
  }
  const ctx = t.runningContext;
  const ci = companies.findIndex((c) => c.id === ctx.companyId);
  const elapsed = now - t.running.startedAt;
  const today = ctx.todayPriorMs + elapsed;
  const est = ctx.estimateMinutes ? ctx.estimateMinutes * MINUTE : null;
  const used = ctx.priorMs + elapsed;
  const pct = est ? Math.min(100, (used / est) * 100) : null;
  return (
    <Card className="flex h-full flex-col gap-2.5 p-5" label="Active timer">
      <div className="flex flex-wrap items-center gap-2">
        <Chip>
          <CompanyDot color={companyColor(companies[ci], Math.max(0, ci))} size={8} />
          {companies[ci]?.name ?? 'Company'}
        </Chip>
        <span className="inline-flex items-center gap-1.5 rounded-chip bg-accent px-2 py-1 text-[11px] font-semibold tracking-[0.02em] text-on-accent">
          <span className="mt-live-dot" aria-hidden="true" /> Running
        </span>
        {ctx.hulyKey && <Tag tone="purple">{ctx.hulyKey}</Tag>}
      </div>
      <div>
        <div className="text-[15px] font-semibold">
          {ctx.taskName ?? ctx.projectName}
          {ctx.taskName && <span className="font-normal text-text-3"> · in {ctx.projectName}</span>}
        </div>
      </div>
      <motion.div key={Math.floor(today / 60000)} initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} className="num text-[44px] leading-none font-semibold tracking-[-0.02em]" title="Today on this task">
        {clock(today)}
      </motion.div>
      {ctx.todayPriorMs > 0 && <span className="num -mt-2 text-[13px] text-text-2">today on this {ctx.taskName ? 'task' : 'project'} · this session {clock(elapsed)}</span>}
      {pct !== null && est !== null && (
        <>
          <div className="h-1.5 rounded-full bg-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Estimate used">
            <motion.div className="h-1.5 rounded-full" style={{ background: used > est ? 'var(--mt-coral)' : 'var(--mt-accent)' }} initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 20 }} />
          </div>
          <div className="flex justify-between text-xs text-text-3">
            <span className={`num ${used > est ? 'font-medium text-danger' : ''}`}>{used <= est ? `${clock(est - used)} left` : `${clock(used - est)} over`}</span>
            <span>estimate {duration(est)}</span>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="brand" onClick={() => stop.mutate({})}>
          <Pause size={15} aria-hidden="true" /> Pause
        </Button>
        <Button onClick={openFocus}>
          <Target size={15} aria-hidden="true" /> Focus
        </Button>
        {t.running.taskId && (
          <Button variant="done" onClick={() => complete.mutate({ id: t.running!.taskId! })}>
            <Check size={15} aria-hidden="true" /> Done
          </Button>
        )}
      </div>
    </Card>
  );
}

function FocusList({ title, tasks, emptyText }: { title: string; tasks: Task[]; emptyText: string }) {
  const catalog = useCatalog();
  const projects = useProjectMap();
  const timer = useTimer();
  const { companyId } = useCompany();
  const { start, error } = useStartTimer();
  const complete = useAction<{ id: string }, unknown>((b) => `/api/tasks/${b.id}/complete`);
  const statuses = new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s]));
  const companies = catalog.data?.companies ?? [];
  // Tasks finished on an earlier day leave Today's focus; only today's wins stay visible (struck through).
  const startOfToday = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  const visible = tasks.filter(
    (t) => (companyId === 'all' || projects.has(t.projectId)) && !(statuses.get(t.statusId)?.isDone && (t.completedAt ?? 0) < startOfToday),
  );
  const doneCount = visible.filter((t) => statuses.get(t.statusId)?.isDone).length;

  return (
    <Card className="pt-2 pb-1" label={title}>
      <div className="flex items-center gap-2.5 px-5 py-2.5">
        <span className="text-[15px] font-semibold">{title}</span>
        {visible.length > 0 && <span className="text-[13px] text-text-3">{`${doneCount} of ${visible.length} done`}</span>}
      </div>
      {visible.length === 0 ? (
        <div className="px-5 pb-4">
          <EmptyState title="All clear">{emptyText}</EmptyState>
        </div>
      ) : (
        <ul className="m-0 list-none p-0">
          <AnimatePresence initial={false}>
            {visible.map((task) => {
              const project: ProjectSummary | undefined = projects.get(task.projectId);
              const status = statuses.get(task.statusId);
              const isRunning = timer.data?.running?.taskId === task.id;
              const isDone = !!status?.isDone;
              return (
                <motion.li key={task.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 border-t border-divider px-5 py-2 text-sm">
                  <StatusRing color={status ? `var(--mt-st-${statusVar(status)})` : 'var(--mt-text-4)'} done={isDone} />
                  <span className={`min-w-0 flex-1 truncate ${isDone ? 'text-text-3 line-through' : ''}`}>
                    <button type="button" onClick={() => openTaskPanel({ taskId: task.id, projectId: task.projectId })} className="text-left text-inherit hover:text-accent-ink hover:underline">
                      {task.name}
                    </button>
                    <span className="text-text-3 no-underline"> · {project?.reportName ?? project?.name}</span>
                  </span>
                  {task.hulyKey && (
                    <Tag tone="purple" className="hidden md:inline-flex">
                      {task.hulyKey}
                    </Tag>
                  )}
                  <StatusChip status={status} />
                  {task.dueDate && (
                    <span className="hidden w-[70px] text-[13px] lg:inline" style={{ color: dueTone(new Date(task.dueDate + 'T00:00').getTime()) }}>
                      {dueLabel(task.dueDate)}
                    </span>
                  )}
                  <span className="num w-14 text-right text-[13px] text-text-2">{task.estimateMinutes ? duration(task.estimateMinutes * MINUTE) : ''}</span>
                  {!isDone && (
                    <span className="flex gap-1.5">
                      <Button size="sm" variant={isRunning ? 'soft' : 'ghost'} className="w-[30px] !px-0" aria-label={`Start timer on ${task.name}`} disabled={isRunning} onClick={() => start({ projectId: task.projectId, taskId: task.id })}>
                        <Play size={14} aria-hidden="true" />
                      </Button>
                      <Button size="sm" variant="ghost" className="w-[30px] !px-0" aria-label={`Mark ${task.name} done`} onClick={() => complete.mutate({ id: task.id })}>
                        <Check size={14} aria-hidden="true" />
                      </Button>
                    </span>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}

function AfterWork({ summary }: { summary: WorkdaySummary }) {
  const s = summary;
  const flows = useWorkdayFlows();
  const evening = useReports({ workdayId: s.workday.id, type: 'evening', limit: 1 });
  const reopen = useAction<Record<string, never>, unknown>(`/api/workday/${s.workday.id}/reopen`);
  const copied = evening.data?.[0] ?? null;
  const stat = (value: string, label: string) => (
    <div>
      <div className="num text-[26px] font-semibold tracking-[-0.01em]">{value}</div>
      <div className="text-[13px] text-text-3">{label}</div>
    </div>
  );
  return (
    <>
      <MakeUpReminder />
      <Card className="flex flex-col gap-4 p-6">
        <Label>
          Day complete · {timeOfDay(s.workday.checkInAt)} to {s.workday.checkOutAt ? timeOfDay(s.workday.checkOutAt) : '–'}
        </Label>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
          {stat(duration(s.durationMs), 'workday')}
          {stat(duration(s.trackedMs), 'tracked work')}
          {stat(duration(s.breakMs), 'lunch and breaks')}
          {stat(duration(s.untrackedMs), 'untracked')}
          {stat(signedMinutes(s.balanceTodayMinutes), `balance today (${signedMinutes(s.runningBalanceMinutes)} total)`)}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-4 text-sm">
          <span className="text-text-2">{copied ? `Evening message copied at ${timeOfDay(copied.createdAt)}` : 'Evening message not copied yet'}</span>
          <Button size="sm" variant={copied ? 'ghost' : 'primary'} onClick={() => flows.openMessage('evening', s.workday.id)}>
            {copied ? 'Open evening message' : 'Write evening message'}
          </Button>
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => window.confirm('Reopen today’s workday? Its time balance is removed until you end it again.') && reopen.mutate({})}
            disabled={reopen.isPending}
          >
            Reopen workday
          </Button>
          {reopen.error && <span className="w-full text-danger">{reopen.error.message}</span>}
        </div>
      </Card>
      <AfterCards workdayId={s.workday.id} />
    </>
  );
}

function AfterCards({ workdayId }: { workdayId: string }) {
  const dash = useDashboardData();
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <CompletedTodayCard data={dash.data} />
      <TomorrowCard />
      <TodaysMessagesCard workdayId={workdayId} />
    </div>
  );
}

