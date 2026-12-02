/**
 * Version 0.6.0 (Phase 2, part B): calendar data, idle time, new settings.
 */
import { describe, expect, it } from 'vitest';
import { at, harness, seedRealProjects } from './helpers.ts';

describe('calendar', () => {
  it('returns tasks by due or scheduled date, project deadlines, leave and worked days in the range', async () => {
    const h = harness(at(2, 9));
    const { dm } = await seedRealProjects(h);
    await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Due soon', dueDate: '2026-11-05' });
    await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Scheduled', plannedDate: '2026-11-06' });
    await h.send('POST', '/api/tasks', { projectId: dm.id, name: 'Next month', dueDate: '2026-12-15' });
    await h.send('PATCH', `/api/projects/${dm.id}`, { deadline: '2026-11-20' });
    await h.send('POST', '/api/leave', { from: '2026-11-10', type: 'annual' });
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null });
    h.set(at(2, 11));
    const c = (await h.get('/api/calendar?from=2026-11-01&to=2026-11-30')).body;
    expect(c.tasks.map((t: any) => t.name).sort()).toEqual(['Due soon', 'Scheduled']);
    expect(c.projects.find((p: any) => p.id === dm.id).deadline).toBe('2026-11-20');
    expect(c.leave).toEqual([{ date: '2026-11-10', type: 'annual', halfDay: false, note: null }]);
    expect(c.workdays).toHaveLength(1);
    expect(c.workdays[0].trackedMs).toBe(2 * 3_600_000);
    expect((await h.get('/api/calendar?from=nope&to=2026-11-30')).status).toBeGreaterThanOrEqual(400);
  });
});

describe('idle time while a timer ran', () => {
  async function running() {
    const h = harness(at(2, 9));
    const { dm } = await seedRealProjects(h);
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null });
    h.set(at(2, 11));
    return { h, dm };
  }
  it('remove: ends the entry when you went idle and starts the same work again now', async () => {
    const { h, dm } = await running();
    const r = (await h.send('POST', '/api/timer/idle', { idleFrom: at(2, 10, 15), action: 'remove' })).body;
    expect(r.stoppedAt).toBe(at(2, 10, 15));
    expect(r.restarted.projectId).toBe(dm.id);
    expect(r.restarted.startedAt).toBe(at(2, 11));
    const entries = (await h.get(`/api/entries?from=0&to=${at(3, 0)}`)).body as any[];
    expect(entries.filter((e: any) => e.kind === 'work').map((e: any) => [e.startedAt, e.endedAt])).toEqual(
      expect.arrayContaining([
        [at(2, 9), at(2, 10, 15)],
        [at(2, 11), null],
      ]),
    );
  });
  it('remove_stop: ends it at the idle time and nothing runs; keep changes nothing', async () => {
    const { h } = await running();
    await h.send('POST', '/api/timer/idle', { idleFrom: at(2, 10), action: 'keep' });
    expect((await h.get('/api/timer')).body.running).not.toBeNull();
    await h.send('POST', '/api/timer/idle', { idleFrom: at(2, 10), action: 'remove_stop' });
    expect((await h.get('/api/timer')).body.running).toBeNull();
    expect((await h.send('POST', '/api/timer/idle', { idleFrom: at(2, 10), action: 'keep' })).status).toBe(422);
  });
});

describe('settings added in 0.6.0', () => {
  it('have defaults and can be changed', async () => {
    const h = harness(at(2, 9));
    const s = (await h.catalog()).settings;
    expect(s.sounds).toBe(true);
    expect(s.celebrations).toBe(true);
    expect(s.idleDetection).toBe(true);
    expect(s.pomodoro.longEvery).toBe(4);
    const next = (await h.send('PATCH', '/api/settings', { sounds: false, fullDayMinutes: 480 })).body;
    expect(next.sounds).toBe(false);
    expect(next.fullDayMinutes).toBe(480);
  });
});
