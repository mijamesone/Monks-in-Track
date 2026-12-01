/**
 * Version 0.2.0: fixes and changes from the first real workdays.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIGRATIONS } from '../src/db/migrations.ts';
import { openDatabase } from '../src/db/index.ts';
import { Database } from '../src/db/sqlite.ts';
import { HULY, MIN, at, harness, seedRealProjects } from './helpers.ts';

const task = async (h: any, projectId: string, name: string, extra: Record<string, unknown> = {}) => (await h.send('POST', '/api/tasks', { projectId, name, ...extra })).body;

describe('check-in time', () => {
  it('cannot be moved later than now (the 09:10 check-in at 07:50 bug)', async () => {
    const h = harness(at(1, 7, 45));
    const wd = (await h.send('POST', '/api/workday/start', {})).body.workday;
    const r = await h.send('PATCH', `/api/workday/${wd.id}/check-in`, { checkInAt: at(1, 9, 10) });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('checkin_in_future');
    // Earlier is still fine.
    expect((await h.send('PATCH', `/api/workday/${wd.id}/check-in`, { checkInAt: at(1, 7, 30) })).status).toBe(200);
  });

  it('reports the first entry so the app can offer to move check-in back to it', async () => {
    const h = harness(at(1, 7, 49));
    const { dm } = await seedRealProjects(h);
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null });
    const s = (await h.get('/api/workday')).body.workday;
    expect(s.firstEntryAt).toBe(at(1, 7, 49));
  });
});

describe('End Workday review: everything you touched', () => {
  it('lists project time (Track project time) and tasks you changed, but not tasks you only moved', async () => {
    const h = harness(at(1, 8, 0));
    const { dm, mingle, status } = await seedRealProjects(h);
    const changed = await task(h, mingle.id, 'Onboarding screens', { hulyUrl: `${HULY}FREEL-548` });
    const moved = await task(h, dm.id, 'Only moved', { planBucket: 'backlog' });
    const parent = await task(h, dm.id, 'Blog cover');
    const wd = (await h.send('POST', '/api/workday/start', {})).body.workday;
    h.set(at(1, 9, 0));
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null }); // project-level time, no task
    h.set(at(1, 9, 30));
    await h.send('POST', '/api/timer/stop', {});
    await h.send('PATCH', `/api/tasks/${changed.id}`, { statusId: status('in_review') });
    await h.send('PATCH', `/api/tasks/${moved.id}`, { planBucket: 'this_week' });
    await h.send('POST', '/api/tasks', { projectId: dm.id, parentId: parent.id, name: 'Export sizes' });

    const r = (await h.get(`/api/workday/${wd.id}/review`)).body;
    const ids = r.inProgress.map((t: any) => t.id);
    expect(ids).toContain(changed.id);
    expect(ids).toContain(parent.id);
    expect(ids).not.toContain(moved.id);
    expect(r.projectWork).toEqual([{ projectId: dm.id, name: 'DM Blog', trackedMs: 30 * MIN }]);

    // The evening message follows the review, and what you remove leaves it.
    const all = (await h.send('POST', '/api/reports/generate', { type: 'evening', at: at(1, 17, 0) })).body.text;
    expect(all).toContain(`${HULY}FREEL-548`);
    expect(all).toContain('DM Blog');
    const trimmed = (await h.send('POST', '/api/reports/generate', { type: 'evening', at: at(1, 17, 0), excludeTaskIds: [changed.id], excludeProjectIds: [mingle.id] })).body.text;
    expect(trimmed).not.toContain('FREEL-548');
    expect(trimmed).not.toContain('Mingle');
  });

  it('a task added by hand joins the evening message', async () => {
    const h = harness(at(1, 9, 0));
    const { mingle } = await seedRealProjects(h);
    const t = await task(h, mingle.id, 'Planned only', { hulyUrl: `${HULY}FREEL-600` });
    await h.send('POST', '/api/workday/start', {});
    const without = (await h.send('POST', '/api/reports/generate', { type: 'evening', at: at(1, 17, 0) })).body.text;
    expect(without).not.toContain('FREEL-600');
    const withIt = (await h.send('POST', '/api/reports/generate', { type: 'evening', at: at(1, 17, 0), includeTaskIds: [t.id] })).body.text;
    expect(withIt).toContain(`${HULY}FREEL-600`);
  });
});

describe('leaving early and making it up', () => {
  it('writes the leave-early note, saves the plan, and it can be ticked off', async () => {
    const h = harness(at(1, 9, 0));
    const wd = (await h.send('POST', '/api/workday/start', {})).body.workday;
    h.set(at(1, 16, 0)); // 7 h of a 9 h day
    const makeUp = { minutes: 120, when: 'tonight', reason: "Doctor's appointment" };
    const preview = (await h.send('POST', '/api/reports/generate', { type: 'evening', at: at(1, 16, 0), makeUp })).body.text;
    expect(preview.split('\n')[0]).toBe("**Ending my day** (Leaving early due to doctor's appointment, will cover 2 hrs tonight.)");

    const ended = (await h.send('POST', '/api/workday/end', { makeUp })).body;
    expect(ended.note).toBe("Leaving early due to doctor's appointment, will cover 2 hrs tonight.");
    const list = (await h.get('/api/makeup')).body;
    expect(list.owedMinutes).toBe(120);
    expect(list.plans[0]).toMatchObject({ workdayId: wd.id, minutes: 120, due: 'tonight', reason: "Doctor's appointment", doneAt: null });

    const after = (await h.send('PATCH', `/api/makeup/${list.plans[0].id}`, { done: true })).body;
    expect(after.owedMinutes).toBe(0);
    expect(after.plans).toHaveLength(0);
  });
});

describe('breaks', () => {
  it('a short break takes its own length and reason', async () => {
    const h = harness(at(1, 9, 0));
    await h.send('POST', '/api/workday/start', {});
    h.set(at(1, 11, 0));
    const r = (await h.send('POST', '/api/breaks/start', { kind: 'break', minutes: 15, reason: 'Taking a break for 15 mins' })).body;
    expect(r.entry.note).toBe('Taking a break for 15 mins');
    expect((await h.get('/api/timer')).body.breakPlannedEnd).toBe(at(1, 11, 15));
  });

  it('cancelling a break started by mistake removes it and the paused work carries on as one entry', async () => {
    const h = harness(at(1, 9, 0));
    const { dm } = await seedRealProjects(h);
    await h.send('POST', '/api/workday/start', {});
    const work = (await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null })).body;
    h.set(at(1, 10, 0));
    await h.send('POST', '/api/breaks/start', { kind: 'lunch' });
    h.set(at(1, 10, 1));
    const r = (await h.send('POST', '/api/breaks/cancel', {})).body;
    expect(r.resumed.id).toBe(work.id);
    const t = (await h.get('/api/timer')).body;
    expect(t.break).toBeNull();
    expect(t.running.id).toBe(work.id);
    expect(t.running.startedAt).toBe(at(1, 9, 0));
    expect(h.db.prepare(`SELECT COUNT(*) n FROM time_entries WHERE kind = 'lunch'`).get()).toEqual({ n: 0 });
    expect(t.lunchTaken).toBe(false);
  });

  it('break messages can be saved to history', async () => {
    const h = harness(at(1, 9, 0));
    const wd = (await h.send('POST', '/api/workday/start', {})).body.workday;
    const r = await h.send('POST', '/api/reports', { type: 'break_start', workdayId: wd.id, generatedText: 'Unavailable for 1 hr', finalText: 'Unavailable for 1 hr', via: 'copy' });
    expect(r.status).toBe(201);
  });
});

describe('pause and resume', () => {
  it('the timer shows today’s total on the task, so it continues after a pause; paused state is reported', async () => {
    const h = harness(at(1, 9, 0));
    const { dm } = await seedRealProjects(h);
    const t = await task(h, dm.id, 'Fix image');
    await h.send('POST', '/api/workday/start', {});
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: t.id });
    h.set(at(1, 9, 42));
    await h.send('POST', '/api/timer/stop', {});
    const paused = (await h.get('/api/timer')).body;
    expect(paused.paused).toBe(true);
    expect(paused.lastStoppedContext.todayPriorMs).toBe(0);
    h.set(at(1, 10, 0));
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: t.id });
    const resumed = (await h.get('/api/timer')).body;
    expect(resumed.paused).toBe(false);
    expect(resumed.runningContext.todayPriorMs).toBe(42 * MIN);
  });
});

describe('database upgrade', () => {
  it('a version 0.1 database upgrades and keeps its message history', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'mt-mig-')), 'old.sqlite');
    const old = new Database(file);
    old.exec(MIGRATIONS[0]!);
    old.exec('PRAGMA user_version = 1');
    old.prepare(`INSERT INTO reports (id, type, generated_text, final_text, locked, created_at) VALUES ('r1', 'morning', 'a', 'b', 1, 1)`).run();
    old.close();
    const db = openDatabase(file);
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
    expect(db.prepare(`SELECT final_text FROM reports WHERE id = 'r1'`).get()).toEqual({ final_text: 'b' });
    db.close();
  });
});
