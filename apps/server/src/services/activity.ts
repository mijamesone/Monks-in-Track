/**
 * Activity log (Phase 2): what changed on a project or task, and when. Written by the services that
 * change things; read by the project Activity tab and the task panel.
 */
import type { Ctx } from '../lib/context.ts';

export type ActivityAction =
  | 'created'
  | 'changed'
  | 'archived'
  | 'unarchived'
  | 'completed'
  | 'moved'
  | 'revision_added'
  | 'revision_changed'
  | 'note_added'
  | 'time_added'
  | 'time_changed'
  | 'time_deleted';

export interface ActivityInput {
  entity: 'project' | 'task' | 'entry' | 'note' | 'revision';
  entityId: string;
  action: ActivityAction;
  projectId?: string | null;
  taskId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface Activity {
  id: string;
  entity: ActivityInput['entity'];
  entityId: string;
  action: ActivityAction;
  projectId: string | null;
  taskId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  at: number;
  /** Name of the task it is about, when it is about a task. */
  taskName: string | null;
}

export function logActivity(ctx: Ctx, a: ActivityInput): void {
  ctx.db
    .prepare(`INSERT INTO activity (id, entity, entity_id, action, before, after, at, project_id, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      ctx.id(),
      a.entity,
      a.entityId,
      a.action,
      a.before ? JSON.stringify(a.before) : null,
      a.after ? JSON.stringify(a.after) : null,
      ctx.now(),
      a.projectId ?? null,
      a.taskId ?? null,
    );
}

/** The fields (of `keys`) whose value differs between two versions of a row, as before/after maps. */
export function diff<T extends Record<string, unknown>>(before: T, after: T, keys: (keyof T)[]) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of keys) {
    if (before[k] !== after[k]) {
      b[k as string] = before[k] ?? null;
      a[k as string] = after[k] ?? null;
    }
  }
  return Object.keys(a).length ? { before: b, after: a } : null;
}

export function listActivity(ctx: Ctx, filter: { projectId?: string; taskId?: string; limit?: number }): Activity[] {
  const where: string[] = [];
  const values: unknown[] = [];
  if (filter.projectId) (where.push('a.project_id = ?'), values.push(filter.projectId));
  if (filter.taskId) (where.push('a.task_id = ?'), values.push(filter.taskId));
  const rows = ctx.db
    .prepare(
      `SELECT a.*, t.name AS task_name FROM activity a LEFT JOIN tasks t ON t.id = a.task_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY a.at DESC, a.rowid DESC LIMIT ?`,
    )
    .all(...values, Math.min(500, filter.limit ?? 200)) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    entity: r.entity as Activity['entity'],
    entityId: String(r.entity_id),
    action: r.action as ActivityAction,
    projectId: (r.project_id as string | null) ?? null,
    taskId: (r.task_id as string | null) ?? null,
    before: r.before ? (JSON.parse(String(r.before)) as Record<string, unknown>) : null,
    after: r.after ? (JSON.parse(String(r.after)) as Record<string, unknown>) : null,
    at: Number(r.at),
    taskName: (r.task_name as string | null) ?? null,
  }));
}
