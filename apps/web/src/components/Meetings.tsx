import { Link } from '@tanstack/react-router';
import { CalendarClock, Play, Video, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStartTimer } from '../lib/actions.ts';
import { duration, timeOfDay } from '../lib/format.ts';
import { useCatalog, useGoogleStatus, useMeetings, useMutate, useNow, useProjects, useTimer, type Meeting } from '../lib/queries.ts';
import { chime, notify } from '../lib/sound.ts';
import { Button, Card } from './ui.tsx';

const startOfDay = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();

/** Opens the call and starts a meeting timer on it (counted to the project its series is set to). */
export function useJoinAndTrack() {
  const { start } = useStartTimer();
  return {
    join: (m: Meeting) => m.joinUrl && window.open(m.joinUrl, '_blank', 'noopener'),
    track: (m: Meeting) => start({ projectId: m.projectId, taskId: null, kind: 'meeting', meetingId: m.id }),
    joinAndTrack(m: Meeting) {
      this.join(m);
      this.track(m);
    },
  };
}

/** Today's meetings for Home (Phase 3). Shows how to connect when Google Calendar is not connected. */
export function MeetingsCard() {
  const status = useGoogleStatus();
  const timer = useTimer();
  const now = useNow(timer.data?.now);
  const day = startOfDay(now);
  const meetings = useMeetings(day, day + 86_400_000 - 1, !!status.data?.connected);
  const projects = useProjects();
  const setProject = useMutate<{ id: string; projectId: string | null }>('PUT', (v) => `/api/meetings/${encodeURIComponent(v.id)}/project`, (v) => ({ projectId: v.projectId }));
  const jt = useJoinAndTrack();
  const runningMeeting = (timer.data?.runningContext as { meetingId?: string | null } | null)?.meetingId ?? null;

  const list = (meetings.data ?? []).filter((m) => m.response !== 'declined');
  return (
    <Card className="px-5 pt-4 pb-3" label="Today's meetings">
      <div className="flex items-center justify-between gap-2 pb-2">
        <h2 className="m-0 text-[15px] font-semibold">
          Today's meetings {list.length > 0 && <span className="num font-medium text-text-3">{list.length}</span>}
        </h2>
        {status.data?.connected && <CalendarClock size={15} aria-hidden="true" className="text-text-3" />}
      </div>
      {!status.data?.connected ? (
        <p className="m-0 py-1 text-sm text-text-3">
          Connect Google Calendar in{' '}
          <Link to="/settings" search={{ section: 'google' }} className="font-medium">
            Settings › Google Calendar
          </Link>{' '}
          to see your meetings here with a Join button.
        </p>
      ) : list.length === 0 ? (
        <p className="m-0 py-1 text-sm text-text-3">No meetings today.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {list.map((m) => {
            const live = !m.allDay && now >= m.startAt && now < m.endAt;
            const past = !m.allDay && now >= m.endAt;
            const soon = !m.allDay && m.startAt > now && m.startAt - now <= 15 * 60_000;
            return (
              <li key={m.id} aria-label={m.title} className={`flex flex-col gap-1.5 border-t border-divider py-2.5 first:border-t-0 ${past ? 'opacity-60' : ''}`}>
                <div className="flex items-center gap-2.5 text-sm">
                  <span className={`num w-[74px] shrink-0 text-[13px] ${live ? 'font-semibold text-accent-ink' : 'text-text-2'}`}>{m.allDay ? 'All day' : timeOfDay(m.startAt)}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
                  {live && <span className="rounded-chip bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-on-accent uppercase">Now</span>}
                  {soon && <span className="rounded-chip px-1.5 py-0.5 text-[10px] font-semibold uppercase" style={{ background: 'var(--mt-tag-amber-bg)', color: 'var(--mt-tag-amber-fg)' }}>Soon</span>}
                  {m.response === 'needsAction' && <span className="text-[11px] text-text-3">not answered</span>}
                </div>
                {!m.allDay && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-[84px]">
                    <span className="num text-xs text-text-3">
                      {duration(m.endAt - m.startAt)}
                      {m.trackedMs > 0 ? ` · tracked ${duration(m.trackedMs)}` : ''}
                    </span>
                    <select
                      aria-label={`Project for ${m.title}`}
                      value={m.projectId ?? ''}
                      onChange={(e) => setProject.mutate({ id: m.id, projectId: e.target.value || null })}
                      className="min-h-7 max-w-[160px] rounded-[6px] border border-line bg-surface px-1.5 text-xs text-text-2"
                      title="Which project this meeting (and its repeats) counts toward"
                    >
                      <option value="">No project</option>
                      {(projects.data ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="flex-1" />
                    {runningMeeting === m.id ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink">
                        <span className="mt-live-dot" aria-hidden="true" /> Tracking
                      </span>
                    ) : (
                      !past && (
                        <>
                          {m.joinUrl && (
                            <Button size="sm" variant="brand" className="!min-h-7 text-xs" onClick={() => jt.joinAndTrack(m)}>
                              <Video size={13} aria-hidden="true" /> Join & track
                            </Button>
                          )}
                          <Button size="sm" className="!min-h-7 text-xs" onClick={() => jt.track(m)} aria-label={`Track ${m.title}`}>
                            <Play size={12} aria-hidden="true" /> Track
                          </Button>
                        </>
                      )
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/**
 * A few minutes before a meeting (Settings › Google Calendar), a chime, a Windows notification and a card
 * with Join & track. Each meeting reminds once.
 */
export function MeetingReminder() {
  const status = useGoogleStatus();
  const catalog = useCatalog();
  const now = useNow();
  const day = startOfDay(now);
  const meetings = useMeetings(day, day + 2 * 86_400_000, !!status.data?.connected);
  const lead = (catalog.data?.settings.meetingReminderMinutes ?? 5) * 60_000;
  const [shown, setShown] = useState<Meeting | null>(null);
  const done = useRef(new Set<string>());
  const jt = useJoinAndTrack();

  const next = useMemo(
    () => (meetings.data ?? []).find((m) => !m.allDay && m.response !== 'declined' && !done.current.has(m.id) && m.startAt - now <= lead && now < m.startAt + 60_000),
    [meetings.data, now, lead],
  );
  useEffect(() => {
    if (!lead || !next || shown) return;
    done.current.add(next.id);
    setShown(next);
    chime();
    notify(`${next.title} at ${timeOfDay(next.startAt)}`, next.joinUrl ? 'Open MonksTracker to join and track it.' : 'Starting soon.');
  }, [next, shown, lead]);

  if (!shown) return null;
  const mins = Math.max(0, Math.round((shown.startAt - now) / 60_000));
  return (
    <div role="alert" aria-label="Meeting reminder" className="mt-themed fixed top-[70px] right-6 z-40 flex w-[340px] flex-col gap-2.5 rounded-[12px] border border-accent-line bg-surface p-4 shadow-[var(--mt-shadow-pop)]">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-field bg-accent-soft text-accent-ink">
          <Video size={16} aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{shown.title}</span>
          <span className="text-xs text-text-3">
            {mins > 0 ? `in ${mins} minute${mins > 1 ? 's' : ''}` : 'starting now'} · {timeOfDay(shown.startAt)}–{timeOfDay(shown.endAt)}
          </span>
        </div>
        <button type="button" aria-label="Dismiss reminder" onClick={() => setShown(null)} className="rounded-[6px] p-1 text-text-3 hover:bg-hover hover:text-text">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="flex gap-2">
        {shown.joinUrl && (
          <Button size="sm" variant="brand" onClick={() => (jt.joinAndTrack(shown), setShown(null))}>
            <Video size={13} aria-hidden="true" /> Join & track
          </Button>
        )}
        <Button size="sm" onClick={() => (jt.track(shown), setShown(null))}>
          <Play size={12} aria-hidden="true" /> Track only
        </Button>
      </div>
    </div>
  );
}
