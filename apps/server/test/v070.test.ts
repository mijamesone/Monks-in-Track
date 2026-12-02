/**
 * Version 0.7.0 (Phase 2, part C): task start dates and the Gantt timeline.
 */
import { describe, expect, it } from 'vitest';
import { at, harness, seedRealProjects } from './helpers.ts';

describe('task start date', () => {
  it('is set on create and by PATCH, appears in Activity, and does not count as working on the task', async () => {
    const h = harness(at(2, 9));
    const { dm } = await seedRealProjects(h);
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Hero', startDate: '2026-11-03', dueDate: '2026-11-06' })).body;
    expect(t.startDate).toBe('2026-11-03');
    const moved = (await h.send('PATCH', `/api/tasks/${t.id}`, { startDate: '2026-11-04' })).body;
    expect(moved.startDate).toBe('2026-11-04');
    const act = (await h.get(`/api/activity?taskId=${t.id}`)).body as any[];
    expect(act[0].after).toEqual({ startDate: '2026-11-04' });
    const row = h.db.prepare(`SELECT touched_at FROM tasks WHERE id = ?`).get(t.id) as { touched_at: number | null };
    expect(row.touched_at).toBeNull();
  });
});

describe('timeline', () => {
  it('returns projects and tasks with dates and the days time was tracked', async () => {
    const h = harness(at(2, 9));
    const { dm } = await seedRealProjects(h);
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Hero', startDate: '2026-11-02', dueDate: '2026-11-04' })).body;
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: t.id });
    h.set(at(2, 10, 30));
    await h.send('POST', '/api/timer/stop', {});
    const r = (await h.get(`/api/timeline?from=2026-11-01&to=2026-11-30&projectId=${dm.id}`)).body;
    expect(r.projects).toHaveLength(1);
    const task = r.tasks.find((x: any) => x.id === t.id);
    expect(task.startDate).toBe('2026-11-02');
    expect(task.dueDate).toBe('2026-11-04');
    expect(task.firstTracked).toBe('2026-11-02');
    expect(task.trackedDays).toEqual([{ date: '2026-11-02', ms: 90 * 60_000 }]);
    expect(r.projects[0].trackedDays.find((d: any) => d.date === '2026-11-02').ms).toBeGreaterThanOrEqual(90 * 60_000);
    const other = (await h.get(`/api/timeline?from=2026-12-01&to=2026-12-31&projectId=${dm.id}`)).body;
    expect(other.tasks.find((x: any) => x.id === t.id).trackedDays).toEqual([]);
  });
});
