import { useEffect, useRef, useState } from 'react';
import { post } from '../lib/api.ts';
import { duration, timeOfDay } from '../lib/format.ts';
import { refreshAll } from '../lib/toast.ts';
import { useCatalog, useTimer } from '../lib/queries.ts';
import { chime } from '../lib/sound.ts';
import { Dialog } from './Dialog.tsx';
import { Button } from './ui.tsx';

/**
 * Idle detection (Phase 2). The Windows app reports the computer's idle seconds every 15 s
 * ('mt:system-idle'). If a timer ran while you were away longer than Settings › Workday › "Away counts
 * after", you are asked on your return whether to keep that time.
 * In a plain browser there is no reliable idle signal (you work in other apps), so nothing is asked.
 */
export function IdleWatcher() {
  const catalog = useCatalog();
  const timer = useTimer();
  const [away, setAway] = useState<{ from: number; to: number } | null>(null);
  const idleFrom = useRef<number | null>(null);
  const settings = catalog.data?.settings;
  const enabled = settings?.idleDetection !== false;
  const limitMs = (settings?.idleMinutes ?? 10) * 60_000;
  const running = timer.data?.running ?? null;
  const live = useRef({ enabled, limitMs, running });
  live.current = { enabled, limitMs, running };

  useEffect(() => {
    const on = (e: Event) => {
      const seconds = Number((e as CustomEvent<number>).detail) || 0;
      const { enabled: en, limitMs: limit, running: r } = live.current;
      const now = Date.now();
      if (!en || !r) {
        idleFrom.current = null;
        return;
      }
      if (seconds * 1000 >= limit) {
        // Still away: remember when it started (the earliest report wins).
        const from = now - seconds * 1000;
        idleFrom.current = idleFrom.current === null ? from : Math.min(idleFrom.current, from);
      } else if (idleFrom.current !== null && seconds < 60) {
        // Back: ask, from when you left until your first input.
        const from = Math.max(idleFrom.current, r.startedAt);
        idleFrom.current = null;
        if (now - seconds * 1000 - from >= limit) {
          setAway({ from, to: now - seconds * 1000 });
          chime();
        }
      }
    };
    window.addEventListener('mt:system-idle', on);
    return () => window.removeEventListener('mt:system-idle', on);
  }, []);

  const resolve = async (action: 'keep' | 'remove' | 'remove_stop') => {
    if (!away) return;
    try {
      if (action !== 'keep') await post('/api/timer/idle', { idleFrom: away.from, action });
    } finally {
      setAway(null);
      refreshAll();
    }
  };

  const name = timer.data?.runningContext?.taskName ?? timer.data?.runningContext?.projectName ?? 'your task';
  return (
    <Dialog open={!!away} onClose={() => void resolve('keep')} title="You were away" width={500}>
      {away && (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-sm text-text-2">
            Your computer was idle from <strong className="text-text">{timeOfDay(away.from)}</strong> to <strong className="text-text">{timeOfDay(away.to)}</strong> (
            {duration(away.to - away.from)}) while the timer ran on <strong className="text-text">{name}</strong>.
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={() => void resolve('remove')}>
              Remove {duration(away.to - away.from)} and keep working
            </Button>
            <Button onClick={() => void resolve('remove_stop')}>Remove it and stop the timer</Button>
            <Button variant="quiet" onClick={() => void resolve('keep')}>
              Keep it, I was working away from the computer
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
