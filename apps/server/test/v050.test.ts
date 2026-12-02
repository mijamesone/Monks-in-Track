/**
 * Version 0.5.0 (Phase 2, part A): activity log and notes.
 */
import { describe, expect, it } from 'vitest';
import { at, harness, seedRealProjects } from './helpers.ts';

describe('activity', () => {
  it('records task creation, field changes, completion and project edits, newest first', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const cat = await h.catalog();
    const review = cat.statuses.find((s: any) => s.key === 'in_review').id;
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Hero image' })).body;
    await h.send('PATCH', `/api/tasks/${t.id}`, { statusId: review, estimateMinutes: 90 });
    await h.send('PATCH', `/api/tasks/${t.id}`, { planBucket: 'today' }); // plan moves are not logged
    await h.send('POST', `/api/tasks/${t.id}/complete`, {});
    await h.send('PATCH', `/api/projects/${dm.id}`, { clientName: 'Acme' });
    const list = (await h.get(`/api/activity?projectId=${dm.id}`)).body as any[];
    const mine = list.filter((a) => a.taskId === t.id || (a.entity === 'project' && a.action === 'changed'));
    expect(mine.map((a) => a.action)).toEqual(['changed', 'completed', 'changed', 'created']);
    expect(mine[0].after).toEqual({ clientName: 'Acme' });
    expect(mine[2].before).toEqual({ statusId: t.statusId, estimateMinutes: null });
    expect(mine[2].after).toEqual({ statusId: review, estimateMinutes: 90 });
    expect(mine[3].taskName).toBe('Hero image');
    const forTask = (await h.get(`/api/activity?taskId=${t.id}`)).body as any[];
    expect(forTask).toHaveLength(3);
  });
});

describe('notes', () => {
  it('creates, filters, edits and deletes notes; a note on a task belongs to its project too', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Hero image' })).body;
    const loose = (await h.send('POST', '/api/notes', { body: 'Ask about fonts' })).body;
    const onTask = (await h.send('POST', '/api/notes', { title: 'Client wants blue', body: 'Use #3898EC', taskId: t.id })).body;
    expect(onTask.projectId).toBe(dm.id);
    expect((await h.get(`/api/notes?projectId=${dm.id}`)).body).toHaveLength(1);
    expect((await h.get(`/api/notes?taskId=${t.id}`)).body[0].id).toBe(onTask.id);
    expect((await h.get('/api/notes?q=fonts')).body[0].id).toBe(loose.id);
    expect((await h.send('POST', '/api/notes', { body: '  ' })).status).toBe(422);
    const edited = (await h.send('PATCH', `/api/notes/${loose.id}`, { body: 'Ask about fonts and sizes' })).body;
    expect(edited.body).toBe('Ask about fonts and sizes');
    await h.send('DELETE', `/api/notes/${loose.id}`);
    expect((await h.get('/api/notes')).body).toHaveLength(1);
  });

  it('turns a note into a task (a subtask when the note was on a task) and removes the note', async () => {
    const h = harness(at(1, 9));
    const { dm } = await seedRealProjects(h);
    const t = (await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Hero image' })).body;
    const n = (await h.send('POST', '/api/notes', { body: 'Export retina sizes 30m\nfor the blog header', taskId: t.id })).body;
    const task = (await h.send('POST', `/api/notes/${n.id}/to-task`, { planBucket: 'today' })).body;
    expect(task.name).toBe('Export retina sizes');
    expect(task.estimateMinutes).toBe(30);
    expect(task.parentId).toBe(t.id);
    expect(task.planBucket).toBe('today');
    expect(task.description).toBe('for the blog header');
    expect((await h.get('/api/notes')).body).toHaveLength(0);
    const loose = (await h.send('POST', '/api/notes', { body: 'Something' })).body;
    expect((await h.send('POST', `/api/notes/${loose.id}/to-task`, {})).status).toBe(422);
  });
});
