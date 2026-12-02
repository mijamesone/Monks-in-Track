/**
 * Google Calendar (Phase 3): sign in with Google (OAuth for desktop apps, with PKCE and a loopback
 * redirect to this server), then read your meetings, read-only, into the local `meetings` table.
 *
 * Your own Google Cloud OAuth client (Client ID and secret) is entered in Settings; the tokens and the
 * client live in app_state on this computer only.
 */
import { createHash, randomBytes } from 'node:crypto';
import { RuleError } from '@monkstracker/core';
import type { Ctx } from '../lib/context.ts';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.readonly'];
export const CALLBACK_PATH = '/oauth/google/callback';
const DAY = 86_400_000;

/** Swappable for tests. */
let http: typeof fetch = (...a) => fetch(...a);
export function setGoogleFetch(f: typeof fetch) {
  http = f;
}

interface GoogleState {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  accessToken?: string;
  accessExpiresAt?: number;
  email?: string | null;
  /** Calendars to read; empty = your main calendar. */
  calendars?: string[];
  pending?: { state: string; verifier: string; redirectUri: string; at: number };
  lastSyncAt?: number;
  lastError?: { at: number; message: string } | null;
}

function load(ctx: Ctx): GoogleState {
  const r = ctx.db.prepare(`SELECT value FROM app_state WHERE key = 'google'`).get() as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as GoogleState) : {};
}
function save(ctx: Ctx, s: GoogleState) {
  ctx.db.prepare(`INSERT INTO app_state (key, value) VALUES ('google', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(s));
}

export function googleStatus(ctx: Ctx) {
  const s = load(ctx);
  return {
    configured: !!(s.clientId && s.clientSecret),
    clientId: s.clientId ?? null,
    connected: !!s.refreshToken,
    email: s.email ?? null,
    calendars: s.calendars ?? [],
    lastSyncAt: s.lastSyncAt ?? null,
    lastError: s.lastError ?? null,
  };
}

export function setClient(ctx: Ctx, input: { clientId: string; clientSecret: string }) {
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  if (!/\.apps\.googleusercontent\.com$/.test(clientId)) throw new RuleError('google_client_id', 'The Client ID ends with .apps.googleusercontent.com. Copy it again from Google Cloud.');
  if (clientSecret.length < 10) throw new RuleError('google_client_secret', 'Paste the Client secret too.');
  const s = load(ctx);
  // A different client cannot use the old tokens.
  const changed = s.clientId && s.clientId !== clientId;
  save(ctx, { ...s, clientId, clientSecret, ...(changed ? { refreshToken: undefined, accessToken: undefined, email: null } : {}) });
  return googleStatus(ctx);
}

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Step 1: the address to open in your browser. `origin` is this server, e.g. http://127.0.0.1:4545. */
export function authUrl(ctx: Ctx, origin: string): { url: string } {
  const s = load(ctx);
  if (!s.clientId || !s.clientSecret) throw new RuleError('google_not_configured', 'Enter your Google Client ID and secret first.');
  const verifier = b64url(randomBytes(48));
  const state = b64url(randomBytes(24));
  const redirectUri = `${origin}${CALLBACK_PATH}`;
  save(ctx, { ...s, pending: { state, verifier, redirectUri, at: ctx.now() } });
  const q = new URLSearchParams({
    client_id: s.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    code_challenge: b64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
    state,
  });
  return { url: `${AUTH}?${q}` };
}

async function tokenRequest(body: Record<string, string>) {
  const res = await http(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new RuleError('google_token', `Google said: ${String(json.error_description ?? json.error ?? res.status)}`);
  return json as { access_token: string; expires_in: number; refresh_token?: string; id_token?: string };
}

function emailFromIdToken(idToken?: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(idToken!.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}

/** Step 2: Google sends you back to this server with a one-time code; trade it for tokens. */
export async function finishAuth(ctx: Ctx, q: { code?: string; state?: string; error?: string }) {
  const s = load(ctx);
  if (q.error) throw new RuleError('google_denied', q.error === 'access_denied' ? 'You did not allow access.' : `Google said: ${q.error}`);
  const p = s.pending;
  if (!p || !q.state || q.state !== p.state || ctx.now() - p.at > 15 * 60_000) throw new RuleError('google_state', 'This sign-in link is old or not from MonksTracker. Press Connect again.');
  if (!q.code) throw new RuleError('google_code', 'Google did not send a code. Press Connect again.');
  const t = await tokenRequest({
    code: q.code,
    client_id: s.clientId!,
    client_secret: s.clientSecret!,
    redirect_uri: p.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: p.verifier,
  });
  if (!t.refresh_token && !s.refreshToken) throw new RuleError('google_no_refresh', 'Google did not give a lasting sign-in. Remove MonksTracker at myaccount.google.com/permissions and connect again.');
  save(ctx, {
    ...s,
    pending: undefined,
    refreshToken: t.refresh_token ?? s.refreshToken,
    accessToken: t.access_token,
    accessExpiresAt: ctx.now() + (t.expires_in - 60) * 1000,
    email: emailFromIdToken(t.id_token),
    lastError: null,
  });
  return googleStatus(ctx);
}

async function accessToken(ctx: Ctx): Promise<string> {
  const s = load(ctx);
  if (!s.refreshToken || !s.clientId || !s.clientSecret) throw new RuleError('google_not_connected', 'Google Calendar is not connected.');
  if (s.accessToken && (s.accessExpiresAt ?? 0) > ctx.now()) return s.accessToken;
  const t = await tokenRequest({ refresh_token: s.refreshToken, client_id: s.clientId, client_secret: s.clientSecret, grant_type: 'refresh_token' });
  save(ctx, { ...load(ctx), accessToken: t.access_token, accessExpiresAt: ctx.now() + (t.expires_in - 60) * 1000 });
  return t.access_token;
}

async function get<T>(ctx: Ctx, path: string): Promise<T> {
  const token = await accessToken(ctx);
  const res = await http(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new RuleError('google_api', `Google Calendar said: ${json.error?.message ?? res.status}`);
  return json;
}

export async function listCalendars(ctx: Ctx) {
  const r = await get<{ items?: { id: string; summary: string; primary?: boolean; backgroundColor?: string; accessRole?: string }[] }>(ctx, '/users/me/calendarList?minAccessRole=reader');
  const chosen = load(ctx).calendars ?? [];
  return (r.items ?? []).map((c) => ({
    id: c.id,
    name: c.summary,
    primary: !!c.primary,
    color: c.backgroundColor ?? null,
    selected: chosen.length ? chosen.includes(c.id) : !!c.primary,
  }));
}

export function setCalendars(ctx: Ctx, ids: string[]) {
  save(ctx, { ...load(ctx), calendars: ids });
  return googleStatus(ctx);
}

interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  recurringEventId?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  eventType?: string;
}

/** The video link: Google Meet, or a Zoom / Teams link in the place or description. */
export function joinUrl(e: Pick<GEvent, 'hangoutLink' | 'conferenceData' | 'location' | 'description'>): string | null {
  const video = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri;
  if (video) return video;
  if (e.hangoutLink) return e.hangoutLink;
  const text = `${e.location ?? ''} ${e.description ?? ''}`;
  const m = text.match(/https:\/\/[\w.-]*(zoom\.us\/j\/|teams\.microsoft\.com\/l\/meetup-join\/|meet\.google\.com\/)[^\s"<>]+/);
  return m ? m[0] : null;
}

const localDate = (s: string) => new Date(`${s}T00:00:00`).getTime();

/** Reads the chosen calendars from a week ago to five weeks ahead into `meetings`. */
export async function syncMeetings(ctx: Ctx): Promise<{ count: number }> {
  const s = load(ctx);
  if (!s.refreshToken) return { count: 0 };
  const now = ctx.now();
  const from = now - 7 * DAY;
  const to = now + 35 * DAY;
  try {
    const calendars = s.calendars?.length ? s.calendars : ['primary'];
    const rows: { calendarId: string; e: GEvent }[] = [];
    for (const cal of calendars) {
      let pageToken: string | undefined;
      do {
        const q = new URLSearchParams({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
        if (pageToken) q.set('pageToken', pageToken);
        const r = await get<{ items?: GEvent[]; nextPageToken?: string }>(ctx, `/calendars/${encodeURIComponent(cal)}/events?${q}`);
        for (const e of r.items ?? []) rows.push({ calendarId: cal, e });
        pageToken = r.nextPageToken;
      } while (pageToken);
    }
    ctx.db.transaction(() => {
      ctx.db.prepare(`DELETE FROM meetings WHERE end_at >= ? AND start_at <= ?`).run(from, to);
      const ins = ctx.db.prepare(
        `INSERT OR REPLACE INTO meetings (id, calendar_id, event_id, series_id, title, start_at, end_at, all_day, join_url, html_link, location, response, synced_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const { calendarId, e } of rows) {
        if (e.status === 'cancelled' || e.eventType === 'workingLocation' || e.eventType === 'outOfOffice' || e.eventType === 'focusTime') continue;
        const allDay = !e.start?.dateTime;
        const start = e.start?.dateTime ? Date.parse(e.start.dateTime) : e.start?.date ? localDate(e.start.date) : NaN;
        const end = e.end?.dateTime ? Date.parse(e.end.dateTime) : e.end?.date ? localDate(e.end.date) : start;
        if (!Number.isFinite(start)) continue;
        ins.run(
          `${calendarId}:${e.id}`,
          calendarId,
          e.id,
          e.recurringEventId ?? e.id,
          (e.summary ?? '(No title)').slice(0, 300),
          start,
          end,
          allDay ? 1 : 0,
          joinUrl(e),
          e.htmlLink ?? null,
          e.location?.slice(0, 300) ?? null,
          e.attendees?.find((a) => a.self)?.responseStatus ?? null,
          now,
        );
      }
    })();
    save(ctx, { ...load(ctx), lastSyncAt: now, lastError: null });
    return { count: rows.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    save(ctx, { ...load(ctx), lastError: { at: now, message } });
    throw err;
  }
}

export async function disconnect(ctx: Ctx) {
  const s = load(ctx);
  if (s.refreshToken) {
    try {
      await http(`${REVOKE}?token=${encodeURIComponent(s.refreshToken)}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    } catch {
      /* offline: the token is forgotten here anyway */
    }
  }
  save(ctx, { clientId: s.clientId, clientSecret: s.clientSecret, calendars: s.calendars });
  ctx.db.prepare(`DELETE FROM meetings`).run();
  return googleStatus(ctx);
}

export interface Meeting {
  id: string;
  calendarId: string;
  seriesId: string;
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  joinUrl: string | null;
  htmlLink: string | null;
  location: string | null;
  response: string | null;
  /** The project this meeting's series is tracked to, remembered from the last time. */
  projectId: string | null;
  trackedMs: number;
}

export function listMeetings(ctx: Ctx, range: { from: number; to: number }): Meeting[] {
  const now = ctx.now();
  const rows = ctx.db
    .prepare(
      `SELECT m.*, mp.project_id AS project_id,
              (SELECT COALESCE(SUM(COALESCE(e.ended_at, ?) - e.started_at), 0) FROM time_entries e WHERE e.meeting_id = m.id) AS tracked_ms
       FROM meetings m LEFT JOIN meeting_projects mp ON mp.series_id = m.series_id
       WHERE m.end_at >= ? AND m.start_at <= ? ORDER BY m.all_day DESC, m.start_at`,
    )
    .all(now, range.from, range.to) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    calendarId: String(r.calendar_id),
    seriesId: String(r.series_id),
    title: String(r.title),
    startAt: Number(r.start_at),
    endAt: Number(r.end_at),
    allDay: r.all_day === 1,
    joinUrl: (r.join_url as string | null) ?? null,
    htmlLink: (r.html_link as string | null) ?? null,
    location: (r.location as string | null) ?? null,
    response: (r.response as string | null) ?? null,
    projectId: (r.project_id as string | null) ?? null,
    trackedMs: Number(r.tracked_ms),
  }));
}

/** Remembers which project a meeting (and the rest of its series) counts toward. */
export function setMeetingProject(ctx: Ctx, meetingId: string, projectId: string | null) {
  const m = ctx.db.prepare(`SELECT series_id FROM meetings WHERE id = ?`).get(meetingId) as { series_id: string } | undefined;
  if (!m) throw new RuleError('meeting_not_found', 'That meeting is no longer in your calendar.');
  if (projectId === null) ctx.db.prepare(`DELETE FROM meeting_projects WHERE series_id = ?`).run(m.series_id);
  else ctx.db.prepare(`INSERT INTO meeting_projects (series_id, project_id) VALUES (?, ?) ON CONFLICT(series_id) DO UPDATE SET project_id = excluded.project_id`).run(m.series_id, projectId);
  return { seriesId: m.series_id, projectId };
}

export function meetingRow(ctx: Ctx, id: string) {
  return ctx.db.prepare(`SELECT id, title FROM meetings WHERE id = ?`).get(id) as { id: string; title: string } | undefined;
}

/** The page your browser shows after Google sends you back. */
export function callbackPage(ok: boolean, message: string) {
  const color = ok ? '#167a4a' : '#c42b24';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MonksTracker · Google Calendar</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fafafa;font-family:Inter,system-ui,sans-serif;color:#0a0a0a}
.card{max-width:440px;padding:32px;border:1px solid #e5e5e5;border-radius:16px;background:#fff;text-align:center}
.m{width:44px;height:44px;margin:0 auto 14px;border-radius:12px;background:linear-gradient(135deg,#592db5,#7d40ff 45%,#ff6558 80%,#f7bb48);color:#fff;font-weight:700;font-size:20px;display:grid;place-items:center}
h1{font-size:20px;margin:0 0 8px;color:${color}}p{margin:0;color:#525252;line-height:1.5}</style></head>
<body><div class="card"><div class="m">M</div><h1>${ok ? 'Google Calendar connected' : 'Could not connect'}</h1><p>${message.replace(/[<>&]/g, '')}</p></div></body></html>`;
}
