/**
 * Gantt timeline (Phase 2): projects and their tasks with their dates, plus the days you actually
 * tracked time on each, so the bars show planned and real work together.
 */
import type { Ctx } from '../lib/context.ts';

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date of a timestamp (the server runs on your computer, in your time zone). */
const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function timeline(ctx: Ctx, range: { from: string; to: string; companyId?: string; projectId?: string }) {
  const where = ['p.archived_at IS NULL'];
  const values: unknown[] = [];
  if (range.companyId) (where.push('p.company_id = ?'), values.push(range.companyId));
  if (range.projectId) (where.push('p.id = ?'), values.push(range.projectId));
  const projects = ctx.db
    .prepare(
      `SELECT p.id, p.name, p.company_id, p.status_id, p.start_date, p.deadline, p.estimate_minutes, p.priority
       FROM projects p WHERE ${where.join(' AND ')} ORDER BY p.priority DESC, p.name`,
    )
    .all(...values) as Record<string, unknown>[];
  const ids = projects.map((p) => String(p.id));
  if (!ids.length) return { projects: [], tasks: [] };
  const marks = ids.map(() => '?').join(', ');
  const tasks = ctx.db
    .prepare(
      `SELECT id, project_id, parent_id, name, status_id, start_date, due_date, planned_date, estimate_minutes, completed_at, sort_order
       FROM tasks WHERE archived_at IS NULL AND project_id IN (${marks}) ORDER BY sort_order`,
    )
    .all(...ids) as Record<string, unknown>[];

  // Tracked time per task (and per project, for project-level time) per day, over the whole history
  // (first and last tracked day) and inside the range (the filled cells).
  const fromMs = new Date(`${range.from}T00:00:00`).getTime();
  const toMs = new Date(`${range.to}T23:59:59`).getTime();
  const now = ctx.now();
  const entries = ctx.db
    .prepare(
      `SELECT project_id, task_id, started_at, COALESCE(ended_at, ?) AS ended_at FROM time_entries
       WHERE project_id IN (${marks}) AND kind IN ('work', 'revision', 'meeting')`,
    )
    .all(now, ...ids) as { project_id: string; task_id: string | null; started_at: number; ended_at: number }[];
  type Track = { first: string | null; last: string | null; days: Map<string, number>; totalMs: number };
  const track = new Map<string, Track>();
  const add = (key: string, e: { started_at: number; ended_at: number }) => {
    const t = track.get(key) ?? { first: null, last: null, days: new Map(), totalMs: 0 };
    const day = dayOf(e.started_at);
    const ms = e.ended_at - e.started_at;
    t.totalMs += ms;
    if (!t.first || day < t.first) t.first = day;
    if (!t.last || day > t.last) t.last = day;
    if (e.started_at <= toMs && e.ended_at >= fromMs) t.days.set(day, (t.days.get(day) ?? 0) + ms);
    track.set(key, t);
  };
  for (const e of entries) {
    add(`p:${e.project_id}`, e);
    if (e.task_id) add(`t:${e.task_id}`, e);
  }
  const out = (key: string) => {
    const t = track.get(key);
    return {
      firstTracked: t?.first ?? null,
      lastTracked: t?.last ?? null,
      trackedMs: t?.totalMs ?? 0,
      trackedDays: t ? [...t.days.entries()].sort().map(([date, ms]) => ({ date, ms })) : [],
    };
  };

  return {
    projects: projects.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      companyId: String(p.company_id),
      statusId: String(p.status_id),
      startDate: (p.start_date as string | null) ?? null,
      deadline: (p.deadline as string | null) ?? null,
      estimateMinutes: p.estimate_minutes === null ? null : Number(p.estimate_minutes),
      ...out(`p:${p.id}`),
    })),
    tasks: tasks.map((t) => ({
      id: String(t.id),
      projectId: String(t.project_id),
      parentId: (t.parent_id as string | null) ?? null,
      name: String(t.name),
      statusId: String(t.status_id),
      startDate: (t.start_date as string | null) ?? null,
      dueDate: (t.due_date as string | null) ?? null,
      plannedDate: (t.planned_date as string | null) ?? null,
      estimateMinutes: t.estimate_minutes === null ? null : Number(t.estimate_minutes),
      completedAt: t.completed_at === null ? null : Number(t.completed_at),
      ...out(`t:${t.id}`),
    })),
  };
}
