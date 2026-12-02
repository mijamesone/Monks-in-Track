/**
 * Version 0.4.0: pinned projects and the activity data the sidebar sorts by.
 */
import { describe, expect, it } from 'vitest';
import { at, harness, seedRealProjects } from './helpers.ts';

describe('pinned projects', () => {
  it('pins and unpins without counting as an edit', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const before = (await h.get('/api/projects/' + dm.id)).body;
    expect(before.pinnedAt).toBeNull();
    const pinned = (await h.send('PATCH', '/api/projects/' + dm.id, { pinned: true })).body;
    expect(typeof pinned.pinnedAt).toBe('number');
    expect(pinned.updatedAt).toBe(before.updatedAt);
    const list = (await h.get('/api/projects')).body as any[];
    expect(list.find((p) => p.id === dm.id).pinnedAt).toBe(pinned.pinnedAt);
    const unpinned = (await h.send('PATCH', '/api/projects/' + dm.id, { pinned: false })).body;
    expect(unpinned.pinnedAt).toBeNull();
  });

  it('reports open tasks and when the project last saw work', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const p0 = (await h.get('/api/projects/' + dm.id)).body;
    await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'One more' });
    const p1 = (await h.get('/api/projects/' + dm.id)).body;
    expect(p1.openTasks).toBe(p0.openTasks + 1);
    expect(p1.lastActiveAt).toBeGreaterThanOrEqual(p0.lastActiveAt);
  });
});

describe('undo a completed task', () => {
  it('returns the previous statuses, and setting them back reopens the task', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Undo me' })).body;
    const r = (await h.send('POST', `/api/tasks/${t.id}/complete`, {})).body;
    expect(r.previous).toEqual([{ id: t.id, statusId: t.statusId }]);
    const back = (await h.send('PATCH', `/api/tasks/${t.id}`, { statusId: t.statusId })).body;
    expect(back.completedAt).toBeNull();
    expect(back.statusId).toBe(t.statusId);
  });
});

describe('starting a timer on a To Do task', () => {
  it('moves it to In Progress, and leaves other statuses alone', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const cat = await h.catalog();
    const st = (key: string) => cat.statuses.find((s: any) => s.key === key).id;
    const a = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Fresh' })).body;
    const b = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'In review', statusId: st('in_review') })).body;
    expect(a.statusId).toBe(st('todo'));
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: a.id });
    const statusOf = async (id: string) => ((await h.get(`/api/projects/${dm.id}/tasks`)).body as any[]).find((t) => t.id === id).statusId;
    expect(await statusOf(a.id)).toBe(st('in_progress'));
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: b.id });
    expect(await statusOf(b.id)).toBe(st('in_review'));
  });
});
