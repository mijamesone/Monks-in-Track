/**
 * Version 0.8.0: Google Calendar. Google itself is replaced by a fake that answers like the real APIs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { joinUrl, setGoogleFetch } from '../src/services/google.ts';
import { at, harness, seedRealProjects } from './helpers.ts';

const CLIENT = { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret-value' };
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;

function fakeGoogle(events: Record<string, unknown>[]) {
  const calls: { url: string; body?: string; auth?: string }[] = [];
  setGoogleFetch((async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? String(init.body) : undefined, auth: (init?.headers as Record<string, string> | undefined)?.authorization });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const p = new URLSearchParams(String(init?.body));
      if (p.get('grant_type') === 'authorization_code') {
        if (p.get('code') !== 'good-code' || !p.get('code_verifier')) return json({ error: 'invalid_grant' }, 400);
        return json({ access_token: 'at-1', expires_in: 3600, refresh_token: 'rt-1', id_token: idToken('designer@example.com') });
      }
      return json({ access_token: 'at-2', expires_in: 3600 });
    }
    if (url.startsWith('https://oauth2.googleapis.com/revoke')) return json({});
    if (url.includes('/users/me/calendarList')) return json({ items: [{ id: 'me@example.com', summary: 'Me', primary: true }, { id: 'team', summary: 'Team' }] });
    if (url.includes('/events')) return json({ items: events });
    return json({ error: { message: 'unknown' } }, 404);
  }) as typeof fetch);
  return calls;
}

afterEach(() => setGoogleFetch((...a) => fetch(...a)));

async function connected(events: Record<string, unknown>[] = []) {
  const h = harness(at(2, 9));
  const calls = fakeGoogle(events);
  await h.send('PUT', '/api/google/client', CLIENT);
  const { url } = (await h.send('POST', '/api/google/connect', {})).body;
  const state = new URL(url).searchParams.get('state');
  const r = await h.get(`/oauth/google/callback?code=good-code&state=${state}`);
  return { h, calls, url, callback: r };
}

describe('Google Calendar sign-in', () => {
  it('checks the client, builds a PKCE sign-in link back to this server, and stores the tokens from the callback', async () => {
    const h = harness(at(2, 9));
    fakeGoogle([]);
    expect((await h.send('PUT', '/api/google/client', { clientId: 'nope', clientSecret: 'x' })).status).toBe(422);
    const { h: h2, url, callback, calls } = await connected();
    void h;
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(u.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:4545\/oauth\/google\/callback$/);
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('access_type')).toBe('offline');
    expect(u.searchParams.get('scope')).toContain('calendar.readonly');
    expect(callback.status).toBe(200);
    const s = (await h2.get('/api/google/status')).body;
    expect(s).toMatchObject({ configured: true, connected: true, email: 'designer@example.com' });
    expect(calls.some((c) => c.body?.includes('code_verifier='))).toBe(true);
  });

  it('refuses a callback with a wrong state, and stays disconnected', async () => {
    const h = harness(at(2, 9));
    fakeGoogle([]);
    await h.send('PUT', '/api/google/client', CLIENT);
    await h.send('POST', '/api/google/connect', {});
    const r = await h.get('/oauth/google/callback?code=good-code&state=forged');
    expect(r.status).toBe(400);
    expect((await h.get('/api/google/status')).body.connected).toBe(false);
  });

  it('disconnect revokes the token and removes the meetings', async () => {
    const { h, calls } = await connected([{ id: 'e1', summary: 'Standup', start: { dateTime: new Date(at(2, 10)).toISOString() }, end: { dateTime: new Date(at(2, 10, 15)).toISOString() } }]);
    expect((await h.get(`/api/meetings?from=${at(2, 0)}&to=${at(3, 0)}`)).body).toHaveLength(1);
    await h.send('POST', '/api/google/disconnect', {});
    expect(calls.some((c) => c.url.startsWith('https://oauth2.googleapis.com/revoke'))).toBe(true);
    expect((await h.get('/api/google/status')).body).toMatchObject({ connected: false, configured: true });
    expect((await h.get(`/api/meetings?from=${at(2, 0)}&to=${at(3, 0)}`)).body).toHaveLength(0);
  });
});

describe('meetings', () => {
  const iso = (t: number) => new Date(t).toISOString();
  const events = [
    {
      id: 'standup_1',
      recurringEventId: 'standup',
      summary: 'Daily standup',
      start: { dateTime: iso(at(2, 10)) },
      end: { dateTime: iso(at(2, 10, 15)) },
      hangoutLink: 'https://meet.google.com/abc-defg-hij',
      attendees: [{ self: true, responseStatus: 'accepted' }],
    },
    { id: 'cancelled', status: 'cancelled', summary: 'Gone', start: { dateTime: iso(at(2, 12)) }, end: { dateTime: iso(at(2, 13)) } },
    { id: 'wl', eventType: 'workingLocation', summary: 'Home', start: { date: '2026-11-02' }, end: { date: '2026-11-03' } },
    { id: 'review', summary: 'Design review', location: 'https://us02web.zoom.us/j/123456?pwd=x', start: { dateTime: iso(at(2, 15)) }, end: { dateTime: iso(at(2, 16)) } },
    { id: 'holiday', summary: 'Victory Day', start: { date: '2026-11-02' }, end: { date: '2026-11-03' } },
  ];

  it('are read with join links, without cancelled events and working-location markers', async () => {
    const { h } = await connected(events);
    const list = (await h.get(`/api/meetings?from=${at(2, 0)}&to=${at(3, 0)}`)).body as any[];
    expect(list.map((m) => m.title)).toEqual(['Victory Day', 'Daily standup', 'Design review']);
    expect(list[0].allDay).toBe(true);
    expect(list[1]).toMatchObject({ joinUrl: 'https://meet.google.com/abc-defg-hij', response: 'accepted', seriesId: 'standup' });
    expect(list[2].joinUrl).toBe('https://us02web.zoom.us/j/123456?pwd=x');
  });

  it('track a meeting: the timer shows its title, the time counts on the meeting, and the series remembers its project', async () => {
    const { h } = await connected(events);
    const { dm } = await seedRealProjects(h);
    const m = ((await h.get(`/api/meetings?from=${at(2, 0)}&to=${at(3, 0)}`)).body as any[]).find((x) => x.title === 'Daily standup');
    await h.send('PUT', `/api/meetings/${encodeURIComponent(m.id)}/project`, { projectId: dm.id });
    await h.send('POST', '/api/workday/start', {});
    h.set(at(2, 10));
    await h.send('POST', '/api/timer/start', { projectId: dm.id, taskId: null, kind: 'meeting', meetingId: m.id });
    const t = (await h.get('/api/timer')).body;
    expect(t.runningContext.taskName).toBe('Daily standup');
    h.set(at(2, 10, 20));
    const after = ((await h.get(`/api/meetings?from=${at(2, 0)}&to=${at(3, 0)}`)).body as any[]).find((x) => x.title === 'Daily standup');
    expect(after.trackedMs).toBe(20 * 60_000);
    expect(after.projectId).toBe(dm.id);
  });

  it('joinUrl prefers the video entry point, then Meet, then a link in the text', () => {
    expect(joinUrl({ conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://meet.google.com/x' }] } })).toBe('https://meet.google.com/x');
    expect(joinUrl({ description: 'Join: https://teams.microsoft.com/l/meetup-join/abc thanks' })).toBe('https://teams.microsoft.com/l/meetup-join/abc');
    expect(joinUrl({ location: 'Office' })).toBeNull();
  });
});
