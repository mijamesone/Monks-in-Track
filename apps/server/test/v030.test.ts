/**
 * Version 0.3.0: reset data, Discord-style messages by default.
 */
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HULY, at, harness, seedRealProjects } from './helpers.ts';

async function withWork(h: any) {
  const folder = mkdtempSync(join(tmpdir(), 'mt-reset-'));
  await h.send('PATCH', '/api/settings', { backup: { folder, keepDays: 30, time: '12:00' } });
  const { dm } = await seedRealProjects(h);
  await h.send('POST', '/api/quick-add', { text: HULY + 'BLOG_-653', planBucket: 'today' });
  await h.send('POST', '/api/workday/start', {});
  await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null });
  await h.send('PATCH', '/api/companies/' + (await h.catalog()).companies[0].id, { name: 'Designmonks Ltd' });
  return folder;
}
const count = (h: any, table: string) => (h.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('reset data', () => {
  it('refuses without typing RESET', async () => {
    const h = harness(at(1, 9));
    const r = await h.send('POST', '/api/reset', { scope: 'work', confirm: 'reset' });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('reset_confirm');
  });

  it('work data: removes projects, tasks, time and workdays, keeps your lists and settings, and saves a restorable copy first', async () => {
    const h = harness(at(1, 9));
    const folder = await withWork(h);
    const r = (await h.send('POST', '/api/reset', { scope: 'work', confirm: 'RESET' })).body;
    expect(existsSync(r.safetyCopy)).toBe(true);
    for (const t of ['projects', 'tasks', 'time_entries', 'workdays']) expect(count(h, t)).toBe(0);
    const cat = await h.catalog();
    expect(cat.companies.map((c: any) => c.name)).toContain('Designmonks Ltd');
    expect(cat.settings.backup.folder).toBe(folder);
    expect((await h.get('/api/timer')).body.running).toBeNull();

    // The safety copy is listed and brings everything back.
    const name = basename(r.safetyCopy);
    expect((await h.get('/api/backups')).body.map((b: any) => b.name)).toContain(name);
    await h.send('POST', '/api/backups/restore', { name });
    expect(count(h, 'projects')).toBe(3);
  });

  it('everything: back to a fresh install, but the backup folder and PIN stay', async () => {
    const h = harness(at(1, 9));
    const folder = await withWork(h);
    await h.send('POST', '/api/auth/pin', { pin: '2468' });
    const cookie = (await h.send('POST', '/api/auth/unlock', { pin: '2468' })).headers.get('set-cookie')!.split(';')[0]!;
    const r = await h.send('POST', '/api/reset', { scope: 'everything', confirm: 'RESET' }, { cookie });
    expect(r.status).toBe(200);
    expect(count(h, 'projects')).toBe(0);
    const cat = (await h.send('GET', '/api/catalog', undefined, { cookie })).body;
    expect(cat.companies.map((c: any) => c.name)).toEqual(['Designmonks', 'Devmonks']);
    expect(cat.settings.backup.folder).toBe(folder);
    expect((await h.get('/api/health')).body.pinSet).toBe(true);
  });
});

describe('messages', () => {
  it('use Discord formatting unless you choose plain text', async () => {
    const h = harness(at(1, 9));
    await seedRealProjects(h);
    await h.send('POST', '/api/quick-add', { text: HULY + 'FREEL-548', planBucket: 'today' });
    await h.send('POST', '/api/workday/start', {});
    const discord = (await h.send('POST', '/api/reports/generate', { type: 'morning' })).body.text;
    expect(discord).toContain('**Started my day**');
    expect(discord).toContain('> (MP) Mingle `In progress 🔃`');
    expect(discord).toContain(`> ${HULY}FREEL-548`);
    expect(discord.endsWith('**Blocker:** None')).toBe(true);
    await h.send('PATCH', '/api/settings', { report: { includeFocusLine: true, mergeGroups: true, revisionsSection: false, style: 'plain' } });
    const plain = (await h.send('POST', '/api/reports/generate', { type: 'morning' })).body.text;
    expect(plain.split('\n')[0]).toBe('Started my day');
    expect(plain).toContain('(MP) Mingle 🔃 In progress');
  });
});

describe('lunch (0.3.1)', () => {
  it('a mis-clicked lunch of under 5 minutes does not count as taken, and lunch can always be started again', async () => {
    const h = harness(at(1, 9));
    await h.send('POST', '/api/workday/start', {});
    h.set(at(1, 9, 52));
    await h.send('POST', '/api/breaks/start', { kind: 'lunch' });
    h.set(at(1, 9, 53));
    await h.send('POST', '/api/breaks/end', {});
    expect((await h.get('/api/timer')).body.lunchTaken).toBe(false);

    h.set(at(1, 13, 30));
    expect((await h.send('POST', '/api/breaks/start', { kind: 'lunch' })).status).toBe(201);
    h.set(at(1, 14, 15));
    await h.send('POST', '/api/breaks/end', {});
    const t = (await h.get('/api/timer')).body;
    expect(t.lunchTaken).toBe(true);
    expect(t.lunchTodayMs).toBe(46 * 60_000);
    expect((await h.send('POST', '/api/breaks/start', { kind: 'lunch' })).status).toBe(201);
  });
});
