/**
 * Calendar (Phase 2): everything with a date in a range — task due and scheduled dates,
 * project start dates and deadlines, leave, and the workdays you worked with their tracked time.
 */
import type { Ctx } from '../lib/context.ts';
import { listLeave } from './catalog.ts';

const DAY = 86_400_000;

export function calendar(ctx: Ctx, range: { from: string; to: string }) {
  const tasks = ctx.db
    .prepare(
      `SELECT t.id, t.name, t.project_id, t.parent_id, t.status_id, t.due_date, t.planned_date, t.estimate_minutes, t.completed_at
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.archived_at IS NULL AND p.archived_at IS NULL
         AND ((t.due_date BETWEEN ? AND ?) OR (t.planned_date BETWEEN ? AND ?))
       ORDER BY COALESCE(t.due_date, t.planned_date), t.sort_order`,
    )
    .all(range.from, range.to, range.from, range.to) as Record<string, unknown>[];
  const projects = ctx.db
    .prepare(
      `SELECT id, name, company_id, start_date, deadline FROM projects
       WHERE archived_at IS NULL AND ((deadline BETWEEN ? AND ?) OR (start_date BETWEEN ? AND ?))`,
    )
    .all(range.from, range.to, range.from, range.to) as Record<string, unknown>[];
  const workdays = ctx.db
    .prepare(`SELECT id, date, check_in_at, check_out_at, expected_minutes FROM workdays WHERE date BETWEEN ? AND ? ORDER BY date`)
    .all(range.from, range.to) as Record<string, unknown>[];
  const now = ctx.now();
  const tracked = ctx.db.prepare(
    `SELECT COALESCE(SUM(COALESCE(ended_at, ?) - started_at), 0) AS ms FROM time_entries WHERE workday_id = ? AND kind IN ('work', 'revision', 'meeting')`,
  );
  return {
    tasks: tasks.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      projectId: String(r.project_id),
      parentId: (r.parent_id as string | null) ?? null,
      statusId: String(r.status_id),
      dueDate: (r.due_date as string | null) ?? null,
      plannedDate: (r.planned_date as string | null) ?? null,
      estimateMinutes: r.estimate_minutes === null ? null : Number(r.estimate_minutes),
      completedAt: r.completed_at === null ? null : Number(r.completed_at),
    })),
    projects: projects.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      companyId: String(r.company_id),
      startDate: (r.start_date as string | null) ?? null,
      deadline: (r.deadline as string | null) ?? null,
    })),
    leave: listLeave(ctx, range),
    workdays: workdays.map((r) => ({
      id: String(r.id),
      date: String(r.date),
      checkInAt: Number(r.check_in_at),
      checkOutAt: r.check_out_at === null ? null : Number(r.check_out_at),
      expectedMinutes: Number(r.expected_minutes),
      trackedMs: Number((tracked.get(now, r.id) as { ms: number }).ms),
    })),
    days: Math.round((Date.parse(range.to) - Date.parse(range.from)) / DAY) + 1,
  };
}
