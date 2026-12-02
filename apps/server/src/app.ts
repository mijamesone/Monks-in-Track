/**
 * HTTP API. JSON in, JSON out, every input validated.
 *
 * Local-only safety:
 *  - The server binds to 127.0.0.1 (see index.ts) and rejects any other Host header (DNS-rebinding guard).
 *  - Every state-changing request must send `X-MonksTracker: 1`. Browsers will not let another website add
 *    that header without a CORS preflight, which this server never approves, so other sites cannot write here.
 *  - With a PIN set, /api requires an unlocked session cookie.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import { MINUTE, RuleError } from '@monkstracker/core';
import { ConflictError, NotFoundError, type Ctx } from './lib/context.ts';
import { Sessions, clearPin, pinIsSet, setPin, verifyPin } from './lib/auth.ts';
import * as S from './services/structure.ts';
import * as T from './services/time.ts';
import * as W from './services/workday.ts';
import * as R from './services/reports.ts';
import * as P from './services/plan.ts';
import * as C from './services/catalog.ts';
import * as A from './services/activity.ts';
import * as N from './services/notes.ts';
import * as K from './services/calendar.ts';
import * as G from './services/timeline.ts';
import * as GC from './services/google.ts';
import { analytics } from './services/analytics.ts';
import { backupNow, listBackups, resetData, restoreBackup, suggestBackupFolders } from './services/backup.ts';

const id = z.string().min(1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.number().int().nonnegative();
const bucket = z.enum(['backlog', 'this_week', 'today']);
const kind = z.enum(['work', 'revision', 'meeting', 'break', 'lunch']);
const nullableText = z.string().max(20_000).nullable();

const companyInput = z.object({ name: z.string().min(1).max(120), shortName: z.string().max(20).nullable().optional(), color: z.string().max(32).nullable().optional(), logoPath: z.string().max(500).nullable().optional() });
const projectFields = {
  reportName: z.string().max(200).nullable().optional(),
  reportGroupId: id.nullable().optional(),
  typeId: id.nullable().optional(),
  categoryId: id.optional(),
  statusId: id.optional(),
  priority: z.number().int().min(-10).max(10).optional(),
  startDate: date.nullable().optional(),
  deadline: date.nullable().optional(),
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  assignedBy: z.string().max(200).nullable().optional(),
  clientName: z.string().max(200).nullable().optional(),
  hulyUrl: z.string().url().max(1000).nullable().optional(),
  description: nullableText.optional(),
  notes: nullableText.optional(),
};
const projectCreate = z.object({ companyId: id, name: z.string().min(1).max(200), ...projectFields });
const projectPatch = z.object({
  companyId: id.optional(),
  name: z.string().min(1).max(200).optional(),
  archived: z.boolean().optional(),
  pinned: z.boolean().optional(),
  ...projectFields,
});
const taskFields = {
  description: nullableText.optional(),
  statusId: id.optional(),
  priority: z.number().int().min(-10).max(10).optional(),
  planBucket: bucket.optional(),
  plannedDate: date.nullable().optional(),
  startDate: date.nullable().optional(),
  dueDate: date.nullable().optional(),
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  hulyUrl: z.string().url().max(1000).nullable().optional(),
  hulyKey: z.string().max(100).nullable().optional(),
};
const taskCreate = z.object({ projectId: id, parentId: id.nullable().optional(), name: z.string().min(1).max(500), ...taskFields });
const taskPatch = z.object({ name: z.string().min(1).max(500).optional(), sortOrder: z.number().optional(), archived: z.boolean().optional(), ...taskFields });
const target = z.object({
  projectId: id.nullable(),
  taskId: id.nullable(),
  kind: z.enum(['work', 'revision', 'meeting']).default('work'),
  revisionRoundId: id.nullable().optional(),
  meetingId: z.string().max(600).nullable().optional(),
});

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
};

export interface AppOptions {
  /** Hostnames accepted in the Host header. */
  allowedHosts?: string[];
  /** Folder of the built web app; when set, it is served at / with a single-page-app fallback. */
  webRoot?: string;
}

export function createApp(ctx: Ctx, opts: AppOptions = {}) {
  const app = new Hono();
  const hosts = new Set(opts.allowedHosts ?? ['127.0.0.1', 'localhost']);
  const anyHost = hosts.has('*');
  const sessions = new Sessions(() => S.getSettings(ctx).autoLockMinutes * MINUTE);

  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: { code: 'invalid_input', message: 'Some fields are invalid.', issues: err.issues } }, 400);
    if (err instanceof RuleError) return c.json({ error: { code: err.code, message: err.message } }, 422);
    if (err instanceof ConflictError) return c.json({ error: { code: err.code, message: err.message } }, 409);
    if (err instanceof NotFoundError) return c.json({ error: { code: 'not_found', message: err.message } }, 404);
    const sqliteCode = (err as { code?: string }).code;
    if (sqliteCode?.startsWith('SQLITE_CONSTRAINT')) return c.json({ error: { code: 'constraint', message: 'That change breaks a data rule.' } }, 409);
    console.error(err);
    return c.json({ error: { code: 'internal', message: 'Something went wrong. Nothing was saved.' } }, 500);
  });

  app.use('*', async (c, next) => {
    const host = (c.req.header('host') ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    if (!anyHost && !hosts.has(host)) return c.json({ error: { code: 'bad_host', message: 'Unknown host.' } }, 403);
    const method = c.req.method;
    if (method !== 'GET' && method !== 'HEAD' && c.req.header('x-monkstracker') !== '1') {
      return c.json({ error: { code: 'missing_header', message: 'Requests that change data must send X-MonksTracker: 1.' } }, 403);
    }
    await next();
  });

  // ── health and lock ──
  app.get('/api/health', (c) => c.json({ ok: true, pinSet: pinIsSet(ctx) }));
  app.post('/api/auth/unlock', async (c) => {
    const { pin } = z.object({ pin: z.string().max(16) }).parse(await c.req.json());
    if (!verifyPin(ctx, pin)) return c.json({ error: { code: 'pin_wrong', message: 'Wrong PIN.' } }, 401);
    setCookie(c, 'mt_session', sessions.issue(ctx.now()), { httpOnly: true, sameSite: 'Strict', path: '/' });
    return c.json({ unlocked: true });
  });
  app.post('/api/auth/lock', (c) => {
    sessions.revoke(getCookie(c, 'mt_session'));
    deleteCookie(c, 'mt_session', { path: '/' });
    return c.json({ locked: true });
  });
  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/health' || c.req.path.startsWith('/api/auth/')) return next();
    if (pinIsSet(ctx) && !sessions.check(getCookie(c, 'mt_session'), ctx.now())) {
      return c.json({ error: { code: 'locked', message: 'MonksTracker is locked. Enter your PIN.' } }, 401);
    }
    await next();
  });
  app.post('/api/auth/pin', async (c) => {
    if (pinIsSet(ctx) && !sessions.check(getCookie(c, 'mt_session'), ctx.now())) return c.json({ error: { code: 'locked', message: 'Unlock first.' } }, 401);
    const body = z.object({ pin: z.string(), currentPin: z.string().optional() }).parse(await c.req.json());
    setPin(ctx, body.pin, body.currentPin);
    return c.json({ pinSet: true });
  });
  app.delete('/api/auth/pin', async (c) => {
    if (pinIsSet(ctx) && !sessions.check(getCookie(c, 'mt_session'), ctx.now())) return c.json({ error: { code: 'locked', message: 'Unlock first.' } }, 401);
    const body = z.object({ currentPin: z.string() }).parse(await c.req.json().catch(() => ({})));
    clearPin(ctx, body.currentPin);
    return c.json({ pinSet: false });
  });

  const body = async <T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.infer<T>> => schema.parse(await c.req.json().catch(() => ({})));

  // ── catalog and settings ──
  app.get('/api/catalog', (c) => c.json(S.getCatalog(ctx)));
  app.patch('/api/settings', async (c) => c.json(S.updateSettings(ctx, (await body(c, z.record(z.string(), z.unknown()))) as never)));

  // ── companies ──
  app.post('/api/companies', async (c) => c.json(S.createCompany(ctx, await body(c, companyInput)), 201));
  app.patch('/api/companies/:id', async (c) => c.json(S.updateCompany(ctx, c.req.param('id'), await body(c, companyInput.partial().extend({ archived: z.boolean().optional() })))));

  // ── projects ──
  app.get('/api/projects', (c) => c.json(S.listProjects(ctx, { companyId: c.req.query('companyId'), includeArchived: c.req.query('archived') === '1' })));
  app.post('/api/projects', async (c) => c.json(S.createProject(ctx, await body(c, projectCreate)), 201));
  app.get('/api/projects/:id', (c) => c.json(S.getProject(ctx, c.req.param('id'))));
  app.patch('/api/projects/:id', async (c) => c.json(S.updateProject(ctx, c.req.param('id'), await body(c, projectPatch))));
  app.get('/api/projects/:id/tasks', (c) => c.json(S.listProjectTasks(ctx, c.req.param('id'))));
  app.get('/api/projects/:id/revisions', (c) => c.json(S.listRevisions(ctx, c.req.param('id'))));

  // ── activity and notes (Phase 2) ──
  app.get('/api/activity', (c) =>
    c.json(A.listActivity(ctx, { projectId: c.req.query('projectId'), taskId: c.req.query('taskId'), limit: Number(c.req.query('limit')) || undefined })),
  );
  app.get('/api/notes', (c) => c.json(N.listNotes(ctx, { projectId: c.req.query('projectId'), taskId: c.req.query('taskId'), q: c.req.query('q') })));
  const noteFields = { title: z.string().max(300).optional(), body: z.string().max(20_000).optional(), projectId: id.nullable().optional(), taskId: id.nullable().optional() };
  app.post('/api/notes', async (c) => c.json(N.createNote(ctx, await body(c, z.object(noteFields))), 201));
  app.patch('/api/notes/:id', async (c) => c.json(N.updateNote(ctx, c.req.param('id'), await body(c, z.object(noteFields)))));
  app.delete('/api/notes/:id', (c) => c.json(N.deleteNote(ctx, c.req.param('id'))));
  app.post('/api/notes/:id/to-task', async (c) =>
    c.json(N.noteToTask(ctx, c.req.param('id'), await body(c, z.object({ projectId: id.optional(), planBucket: bucket.optional() })))),
  );
  app.post('/api/projects/:id/revisions', async (c) =>
    c.json(S.createRevision(ctx, c.req.param('id'), await body(c, z.object({ title: z.string().min(1).max(300), description: nullableText.optional(), taskId: id.nullable().optional(), requestedBy: z.string().max(200).nullable().optional(), requestedAt: instant.optional() }))), 201),
  );
  app.patch('/api/revisions/:id', async (c) =>
    c.json(S.updateRevision(ctx, c.req.param('id'), await body(c, z.object({ title: z.string().min(1).max(300).optional(), description: nullableText.optional(), status: z.enum(['requested', 'in_progress', 'done']).optional() })))),
  );
  app.put('/api/huly-codes/:code', async (c) => c.json(S.setHulyCode(ctx, c.req.param('code'), (await body(c, z.object({ projectId: id.nullable() }))).projectId)));

  // ── tasks ──
  const planBucket = z.enum(['backlog', 'this_week', 'today']);
  app.get('/api/plan', (c) => c.json(P.planBoard(ctx, c.req.query('companyId') || undefined)));
  app.post('/api/plan/move', async (c) =>
    c.json(P.movePlan(ctx, await body(c, z.object({ taskIds: z.array(id).min(1).max(200), bucket: planBucket, index: z.number().int().min(0).optional(), beforeTaskId: id.nullable().optional(), withSubtasks: z.boolean().optional() })))),
  );
  app.get('/api/dashboard', (c) => c.json(P.dashboard(ctx, c.req.query('companyId') || undefined)));
  app.get('/api/plan/:bucket', (c) => c.json(S.listBucket(ctx, bucket.parse(c.req.param('bucket')), c.req.query('companyId'))));
  app.post('/api/tasks', async (c) => c.json(S.createTask(ctx, await body(c, taskCreate)), 201));
  app.patch('/api/tasks/:id', async (c) => c.json(S.updateTask(ctx, c.req.param('id'), await body(c, taskPatch))));
  app.post('/api/tasks/:id/move', async (c) => c.json(S.moveTask(ctx, c.req.param('id'), await body(c, z.object({ projectId: id, parentId: id.nullable() })))));
  app.post('/api/tasks/:id/complete', async (c) => c.json(T.completeTask(ctx, c.req.param('id'), await body(c, z.object({ completeSubtasks: z.boolean().optional() })))));
  app.get('/api/tasks/:id/open-subtasks', (c) => c.json(S.openSubtaskIds(ctx, c.req.param('id'))));
  app.post('/api/quick-add', async (c) =>
    c.json(S.quickAdd(ctx, await body(c, z.object({ text: z.string().min(1).max(5000), projectId: id.optional(), planBucket: bucket.optional(), parentId: id.nullable().optional() })))),
  );

  // ── timer ──
  app.get('/api/timer', (c) => c.json(T.timerState(ctx)));
  app.post('/api/timer/start', async (c) => {
    const b = await body(c, target.extend({ startWorkday: z.boolean().optional() }));
    const { startWorkday, ...t } = b;
    return c.json(T.startTimer(ctx, t, { startWorkday }), 201);
  });
  app.post('/api/timer/stop', (c) => c.json(T.stopTimer(ctx)));

  // ── Google Calendar (Phase 3) ──
  app.get('/api/google/status', (c) => c.json(GC.googleStatus(ctx)));
  app.put('/api/google/client', async (c) => c.json(GC.setClient(ctx, await body(c, z.object({ clientId: z.string().max(300), clientSecret: z.string().max(300) })))));
  app.post('/api/google/connect', (c) =>
    // Back to this same server: 127.0.0.1 and its port, as the Host header names it (checked above).
    c.json(GC.authUrl(ctx, `http://${c.req.header('host') ?? new URL(c.req.url).host}`)),
  );
  app.post('/api/google/disconnect', async (c) => c.json(await GC.disconnect(ctx)));
  app.post('/api/google/sync', async (c) => c.json(await GC.syncMeetings(ctx)));
  app.get('/api/google/calendars', async (c) => c.json(await GC.listCalendars(ctx)));
  app.put('/api/google/calendars', async (c) => {
    const r = GC.setCalendars(ctx, (await body(c, z.object({ ids: z.array(z.string().max(300)).max(50) }))).ids);
    await GC.syncMeetings(ctx).catch(() => undefined);
    return c.json(r);
  });
  app.get('/api/meetings', (c) =>
    c.json(GC.listMeetings(ctx, { from: z.coerce.number().int().parse(c.req.query('from')), to: z.coerce.number().int().parse(c.req.query('to')) })),
  );
  app.put('/api/meetings/:id/project', async (c) => c.json(GC.setMeetingProject(ctx, c.req.param('id'), (await body(c, z.object({ projectId: id.nullable() }))).projectId)));
  // Google sends the browser back here after you allow access. A plain GET from the browser, so it is
  // checked by the one-time `state` it carries instead of the X-MonksTracker header.
  app.get(GC.CALLBACK_PATH, async (c) => {
    try {
      const s = await GC.finishAuth(ctx, { code: c.req.query('code'), state: c.req.query('state'), error: c.req.query('error') });
      await GC.syncMeetings(ctx).catch(() => undefined);
      return c.html(GC.callbackPage(true, `Signed in${s.email ? ` as ${s.email}` : ''}. You can close this tab and go back to MonksTracker.`));
    } catch (err) {
      return c.html(GC.callbackPage(false, err instanceof Error ? err.message : 'Something went wrong.'), 400);
    }
  });
  app.post('/api/timer/idle', async (c) =>
    c.json(T.resolveIdle(ctx, await body(c, z.object({ idleFrom: z.number().int(), action: z.enum(['keep', 'remove', 'remove_stop']) })))),
  );
  app.get('/api/timeline', (c) =>
    c.json(
      G.timeline(ctx, {
        from: date.parse(c.req.query('from')),
        to: date.parse(c.req.query('to')),
        companyId: c.req.query('companyId') || undefined,
        projectId: c.req.query('projectId') || undefined,
      }),
    ),
  );
  app.get('/api/calendar', (c) => c.json(K.calendar(ctx, { from: date.parse(c.req.query('from')), to: date.parse(c.req.query('to')) })));
  app.post('/api/timer/discard', (c) => c.json(T.discardTimer(ctx)));
  app.patch('/api/timer/start-time', async (c) => c.json(T.adjustRunningStart(ctx, (await body(c, z.object({ startedAt: instant }))).startedAt)));
  app.post('/api/timer/review', async (c) =>
    c.json(T.resolveTimerReview(ctx, await body(c, z.discriminatedUnion('action', [z.object({ action: z.literal('keep_all') }), z.object({ action: z.literal('discard_unattended') }), z.object({ action: z.literal('keep_until'), until: instant })])))),
  );
  app.post('/api/heartbeat', async (c) => c.json(T.heartbeat(ctx, (await body(c, z.object({ interaction: z.boolean().optional() }))).interaction ?? false)));
  app.post('/api/breaks/start', async (c) => {
    const b = await body(c, z.object({ kind: z.enum(['break', 'lunch']), minutes: z.number().int().min(1).max(480).optional(), reason: z.string().max(300).nullable().optional() }));
    return c.json(T.startBreak(ctx, b.kind, undefined, { minutes: b.minutes, reason: b.reason }), 201);
  });
  app.post('/api/breaks/cancel', (c) => c.json(T.cancelBreak(ctx)));
  app.post('/api/breaks/extend', async (c) => c.json(T.extendBreak(ctx, (await body(c, z.object({ minutes: z.number().int().min(1).max(120) }))).minutes)));
  app.post('/api/breaks/end', async (c) => c.json(T.endBreak(ctx, await body(c, z.object({ resume: z.boolean().optional() })))));

  // ── entries ──
  app.get('/api/entries', (c) => {
    const q = z
      .object({ from: z.coerce.number().int(), to: z.coerce.number().int(), projectId: id.optional(), kind: kind.optional(), context: z.enum(['1']).optional() })
      .parse(c.req.query());
    const list = T.listEntries(ctx, q);
    return c.json(q.context ? list.map((e) => ({ ...e, context: T.entryContext(ctx, e) })) : list);
  });
  app.post('/api/entries', async (c) =>
    c.json(T.addManualEntry(ctx, await body(c, z.object({ projectId: id.nullable(), taskId: id.nullable(), kind, revisionRoundId: id.nullable().optional(), startedAt: instant, endedAt: instant, note: z.string().max(2000).nullable().optional() }))), 201),
  );
  app.patch('/api/entries/:id', async (c) =>
    c.json(T.updateEntry(ctx, c.req.param('id'), await body(c, z.object({ projectId: id.nullable().optional(), taskId: id.nullable().optional(), kind: kind.optional(), revisionRoundId: id.nullable().optional(), startedAt: instant.optional(), endedAt: instant.nullable().optional(), note: z.string().max(2000).nullable().optional() })))),
  );
  app.delete('/api/entries/:id', (c) => c.json(T.deleteEntry(ctx, c.req.param('id'))));
  app.post('/api/entries/:id/split', async (c) => c.json(T.splitEntry(ctx, c.req.param('id'), (await body(c, z.object({ at: instant }))).at)));
  app.post('/api/entries/:id/restart', async (c) => c.json(T.restartEntry(ctx, c.req.param('id'), await body(c, z.object({ startWorkday: z.boolean().optional() }))), 201));

  // ── workday ──
  const makeUp = z.object({ minutes: z.number().int().min(1).max(24 * 60), when: z.enum(['tonight', 'tomorrow', 'later']), reason: z.string().max(300).nullable().optional() });
  app.get('/api/workday', (c) => {
    const wd = W.currentWorkday(ctx);
    return c.json({ workday: wd ? W.workdaySummary(ctx, wd.id) : null, carryOver: wd ? [] : W.carryOverSuggestions(ctx) });
  });
  app.post('/api/workday/start', async (c) =>
    c.json(W.startWorkday(ctx, await body(c, z.object({ checkInAt: instant.optional(), dropTaskIds: z.array(id).optional(), focusTaskIds: z.array(id).optional(), blocker: z.string().max(500).nullable().optional() }))), 201),
  );
  app.post('/api/workday/focus', async (c) => c.json(W.setFocus(ctx, await body(c, z.object({ focusTaskIds: z.array(id).max(200), dropTaskIds: z.array(id).max(200).optional() })))));
  app.patch('/api/workday/:id/blocker', async (c) => {
    const b = await body(c, z.object({ which: z.enum(['morning', 'evening']), blocker: z.string().max(500).nullable() }));
    return c.json(W.setBlocker(ctx, c.req.param('id'), b.which, b.blocker));
  });
  app.get('/api/workday/:id/review', (c) => c.json(W.workdayReview(ctx, c.req.param('id'))));
  app.patch('/api/workday/:id/check-in', async (c) => c.json(W.editCheckIn(ctx, c.req.param('id'), (await body(c, z.object({ checkInAt: instant }))).checkInAt)));
  app.post('/api/workday/end', async (c) =>
    c.json(
      W.endWorkday(
        ctx,
        await body(
          c,
          z.object({
            at: instant.optional(),
            running: z.discriminatedUnion('action', [z.object({ action: z.literal('stop_now') }), z.object({ action: z.literal('stop_at'), at: instant }), z.object({ action: z.literal('keep') })]).optional(),
            blocker: z.string().max(500).nullable().optional(),
            makeUp: makeUp.nullable().optional(),
          }),
        ),
      ),
    ),
  );
  app.post('/api/workday/:id/reopen', (c) => c.json(W.reopenWorkday(ctx, c.req.param('id'))));
  app.get('/api/makeup', (c) => c.json(W.listMakeUp(ctx, { includeDone: c.req.query('all') === '1' })));
  app.patch('/api/makeup/:id', async (c) => c.json(W.setMakeUpDone(ctx, c.req.param('id'), (await body(c, z.object({ done: z.boolean() }))).done)));

  // ── reports ──
  const reportType = z.enum(['morning', 'evening', 'lunch_start', 'lunch_end', 'break_start', 'break_end']);
  app.post('/api/reports/generate', async (c) => {
    const b = await body(
      c,
      z.object({
        type: reportType,
        workdayId: id.optional(),
        blocker: z.string().max(500).optional(),
        focusTaskIds: z.array(id).max(200).optional(),
        mergeGroups: z.boolean().optional(),
        includeNote: z.boolean().optional(),
        at: instant.optional(),
        includeTaskIds: z.array(id).max(200).optional(),
        excludeTaskIds: z.array(id).max(200).optional(),
        excludeProjectIds: z.array(id).max(200).optional(),
        makeUp: makeUp.nullable().optional(),
      }),
    );
    return c.json(R.buildReport(ctx, b.type, b));
  });
  app.post('/api/reports', async (c) =>
    c.json(R.recordReport(ctx, await body(c, z.object({ type: reportType, workdayId: id.nullable(), generatedText: z.string().max(50_000), finalText: z.string().max(50_000), via: z.enum(['copy', 'discord']) }))), 201),
  );
  app.get('/api/reports', (c) => {
    const q = z.object({ limit: z.coerce.number().int().optional(), workdayId: id.optional(), type: reportType.optional() }).parse(c.req.query());
    return c.json(R.reportHistory(ctx, q));
  });

  // ── editable lists (Settings) ──
  const named = z.object({ name: z.string().min(1).max(120) });
  const archivable = z.object({ name: z.string().min(1).max(120).optional(), archived: z.boolean().optional() });
  const ids = z.object({ ids: z.array(id).min(1) });
  app.post('/api/categories', async (c) => c.json(C.createCategory(ctx, await body(c, named)), 201));
  app.patch('/api/categories/:id', async (c) => c.json(C.updateCategory(ctx, c.req.param('id'), await body(c, archivable))));
  app.put('/api/categories/order', async (c) => c.json(C.reorderCategories(ctx, (await body(c, ids)).ids)));
  const statusFields = {
    emoji: z.string().max(16).optional(),
    reportText: z.string().max(60).optional(),
    color: z.string().max(32).nullable().optional(),
    isDone: z.boolean().optional(),
    isRejected: z.boolean().optional(),
  };
  app.post('/api/statuses', async (c) => c.json(C.createStatus(ctx, await body(c, z.object({ name: z.string().min(1).max(60), ...statusFields }))), 201));
  app.patch('/api/statuses/:id', async (c) => c.json(C.updateStatus(ctx, c.req.param('id'), await body(c, z.object({ name: z.string().min(1).max(60).optional(), ...statusFields })))));
  app.put('/api/statuses/order', async (c) => c.json(C.reorderStatuses(ctx, (await body(c, ids)).ids)));
  app.delete('/api/statuses/:id', (c) => c.json(C.deleteStatus(ctx, c.req.param('id'))));
  app.post('/api/project-types', async (c) => c.json(C.createProjectType(ctx, await body(c, named)), 201));
  app.patch('/api/project-types/:id', async (c) => c.json(C.updateProjectType(ctx, c.req.param('id'), await body(c, archivable))));
  app.post('/api/tags', async (c) => c.json(C.createTag(ctx, await body(c, named.extend({ color: z.string().max(32).nullable().optional() }))), 201));
  app.patch('/api/tags/:id', async (c) => c.json(C.updateTag(ctx, c.req.param('id'), await body(c, z.object({ name: z.string().min(1).max(120).optional(), color: z.string().max(32).nullable().optional() })))));
  app.delete('/api/tags/:id', (c) => c.json(C.deleteTag(ctx, c.req.param('id'))));
  const tagNames = z.object({ names: z.array(z.string().max(120)).max(50) });
  app.put('/api/projects/:id/tags', async (c) => c.json(C.setTags(ctx, { kind: 'project', id: c.req.param('id') }, (await body(c, tagNames)).names)));
  app.put('/api/tasks/:id/tags', async (c) => c.json(C.setTags(ctx, { kind: 'task', id: c.req.param('id') }, (await body(c, tagNames)).names)));
  app.get('/api/projects/:id/tags', (c) => c.json(C.tagsOf(ctx, { kind: 'project', id: c.req.param('id') })));
  app.get('/api/tasks/:id/tags', (c) => c.json(C.tagsOf(ctx, { kind: 'task', id: c.req.param('id') })));
  app.post('/api/report-groups', async (c) => c.json(C.createReportGroup(ctx, await body(c, z.object({ label: z.string().min(1).max(120), projectIds: z.array(id).optional() }))), 201));
  app.patch('/api/report-groups/:id', async (c) => c.json(C.updateReportGroup(ctx, c.req.param('id'), await body(c, z.object({ label: z.string().min(1).max(120).optional() })))));
  app.delete('/api/report-groups/:id', (c) => c.json(C.deleteReportGroup(ctx, c.req.param('id'))));
  const leaveType = z.enum(['sick', 'annual', 'alter', 'earned']);
  app.get('/api/leave', (c) => c.json(C.listLeave(ctx, { from: c.req.query('from'), to: c.req.query('to') })));
  app.post('/api/leave', async (c) => c.json(C.addLeave(ctx, await body(c, z.object({ from: date, to: date.optional(), type: leaveType, halfDay: z.boolean().optional(), note: z.string().max(500).nullable().optional() }))), 201));
  app.delete('/api/leave/:date', (c) => c.json(C.removeLeave(ctx, date.parse(c.req.param('date')))));
  app.get('/api/leave/usage', (c) => {
    const year = z.coerce.number().int().min(2000).max(2100).parse(c.req.query('year') ?? new Date(ctx.now()).getFullYear());
    return c.json(C.leaveUsage(ctx, year, S.getSettings(ctx).leaveAllowance));
  });

  // ── analytics and backup ──
  app.get('/api/analytics', (c) => {
    const q = z
      .object({ from: z.coerce.number().int(), to: z.coerce.number().int(), companyId: id.optional(), projectId: id.optional(), categoryId: id.optional(), tagId: id.optional() })
      .refine((v) => v.to > v.from && v.to - v.from <= 400 * 86_400_000, 'The period must be positive and at most about a year.')
      .parse(c.req.query());
    return c.json(analytics(ctx, q));
  });
  app.post('/api/backup', async (c) => c.json(await backupNow(ctx)));
  app.get('/api/backups', (c) => c.json(listBackups(ctx)));
  app.get('/api/backups/suggest-folders', (c) => c.json(suggestBackupFolders()));
  app.post('/api/reset', async (c) => {
    const b = await body(c, z.object({ scope: z.enum(['work', 'everything']), confirm: z.string().max(20) }));
    return c.json(await resetData(ctx, b.scope, b.confirm));
  });
  app.post('/api/backups/restore', async (c) => c.json(await restoreBackup(ctx, (await body(c, z.object({ name: z.string().min(1).max(200) }))).name)));

  if (opts.webRoot) {
    const root = opts.webRoot;
    const index = join(root, 'index.html');
    app.get('*', async (c, next) => {
      if (c.req.path.startsWith('/api/')) return next();
      const rel = normalize(decodeURIComponent(c.req.path)).replace(/^([/\\])+/, '');
      const file = join(root, rel);
      // Never serve anything outside the web folder.
      const safe = file.startsWith(root) && existsSync(file) && statSync(file).isFile();
      const target = safe ? file : index;
      if (!existsSync(target)) return next();
      const type = MIME[extname(target).toLowerCase()] ?? 'application/octet-stream';
      const cache = target === index ? 'no-cache' : 'public, max-age=31536000, immutable';
      return c.body(readFileSync(target), 200, { 'content-type': type, 'cache-control': cache });
    });
  }

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'No such endpoint.' } }, 404));
  return app;
}
