/**
 * Quick notes (Phase 2): free text, on its own or attached to a project or a task.
 * A note can be turned into a task in its project.
 */
import { RuleError } from '@monkstracker/core';
import { NotFoundError, type Ctx } from '../lib/context.ts';
import { logActivity } from './activity.ts';
import { createTask, getProjectRow, getTask } from './structure.ts';

export interface Note {
  id: string;
  title: string;
  body: string;
  projectId: string | null;
  taskId: string | null;
  createdAt: number;
  updatedAt: number;
}

const mapNote = (r: Record<string, unknown>): Note => ({
  id: String(r.id),
  title: String(r.title ?? ''),
  body: String(r.body ?? ''),
  projectId: (r.project_id as string | null) ?? null,
  taskId: (r.task_id as string | null) ?? null,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

export function getNote(ctx: Ctx, id: string): Note {
  const r = ctx.db.prepare(`SELECT * FROM notes WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!r) throw new NotFoundError('Note');
  return mapNote(r);
}

export function listNotes(ctx: Ctx, filter: { projectId?: string; taskId?: string; q?: string } = {}): Note[] {
  const where: string[] = [];
  const values: unknown[] = [];
  if (filter.taskId) (where.push('task_id = ?'), values.push(filter.taskId));
  else if (filter.projectId) (where.push('project_id = ?'), values.push(filter.projectId));
  if (filter.q?.trim()) {
    where.push(`(title LIKE ? OR body LIKE ?)`);
    const like = `%${filter.q.trim()}%`;
    values.push(like, like);
  }
  const rows = ctx.db.prepare(`SELECT * FROM notes ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY updated_at DESC LIMIT 500`).all(...values);
  return (rows as Record<string, unknown>[]).map(mapNote);
}

/** Attaching to a task also attaches to its project. */
function owner(ctx: Ctx, projectId: string | null | undefined, taskId: string | null | undefined) {
  if (taskId) return { projectId: getTask(ctx, taskId).projectId, taskId };
  if (projectId) return { projectId: getProjectRow(ctx, projectId).id, taskId: null };
  return { projectId: null, taskId: null };
}

export function createNote(ctx: Ctx, input: { title?: string; body?: string; projectId?: string | null; taskId?: string | null }): Note {
  const title = (input.title ?? '').trim();
  const body = (input.body ?? '').trim();
  if (!title && !body) throw new RuleError('note_empty', 'Write something first.');
  const o = owner(ctx, input.projectId, input.taskId);
  const id = ctx.id();
  const now = ctx.now();
  ctx.db
    .prepare(`INSERT INTO notes (id, title, body, project_id, task_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, title, body, o.projectId, o.taskId, now, now);
  if (o.projectId) logActivity(ctx, { entity: 'note', entityId: id, action: 'note_added', projectId: o.projectId, taskId: o.taskId, after: { title: title || body.slice(0, 80) } });
  return getNote(ctx, id);
}

export function updateNote(ctx: Ctx, id: string, patch: { title?: string; body?: string; projectId?: string | null; taskId?: string | null }): Note {
  const n = getNote(ctx, id);
  const title = patch.title === undefined ? n.title : patch.title.trim();
  const body = patch.body === undefined ? n.body : patch.body.trim();
  if (!title && !body) throw new RuleError('note_empty', 'A note cannot be empty; delete it instead.');
  const o =
    patch.projectId === undefined && patch.taskId === undefined
      ? { projectId: n.projectId, taskId: n.taskId }
      : owner(ctx, patch.projectId === undefined ? n.projectId : patch.projectId, patch.taskId === undefined ? n.taskId : patch.taskId);
  ctx.db
    .prepare(`UPDATE notes SET title = ?, body = ?, project_id = ?, task_id = ?, updated_at = ? WHERE id = ?`)
    .run(title, body, o.projectId, o.taskId, ctx.now(), id);
  return getNote(ctx, id);
}

export function deleteNote(ctx: Ctx, id: string): { deleted: string } {
  getNote(ctx, id);
  ctx.db.prepare(`DELETE FROM notes WHERE id = ?`).run(id);
  return { deleted: id };
}

/**
 * Turns a note into a task: the title (or first line) becomes the name, the rest the description.
 * A note on a task becomes its subtask. The note is removed once the task exists.
 */
export function noteToTask(ctx: Ctx, id: string, opts: { projectId?: string; planBucket?: 'backlog' | 'this_week' | 'today' } = {}) {
  const n = getNote(ctx, id);
  const projectId = opts.projectId ?? n.projectId;
  if (!projectId) throw new RuleError('note_needs_project', 'Choose a project for the task.');
  const lines = n.body.split('\n');
  const name = (n.title || lines[0] || '').trim().slice(0, 500);
  const description = (n.title ? n.body : lines.slice(1).join('\n')).trim() || null;
  return ctx.db.transaction(() => {
    const task = createTask(ctx, {
      projectId,
      parentId: projectId === n.projectId ? n.taskId : null,
      name,
      description,
      planBucket: opts.planBucket ?? 'backlog',
    });
    ctx.db.prepare(`DELETE FROM notes WHERE id = ?`).run(id);
    return task;
  })();
}
