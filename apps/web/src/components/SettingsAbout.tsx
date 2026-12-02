import { CheckCircle2, Download, RefreshCw, RotateCw } from 'lucide-react';
import { APP_VERSION, useDesktopUpdate } from '../lib/desktop.ts';
import { timeOfDay } from '../lib/format.ts';
import { Button, Card } from './ui.tsx';

/** Settings › About: the version you run and its updates. */
export function SettingsAbout() {
  const u = useDesktopUpdate();
  const s = u.state;
  return (
    <Card className="flex flex-col gap-4 p-5" label="Version and updates">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-[12px] mt-gradient text-lg font-bold text-white">M</span>
        <div className="flex flex-col">
          <span className="text-[15px] font-semibold">MonksTracker {s?.current ?? APP_VERSION}</span>
          <span className="text-xs text-text-3">{u.available ? 'Windows app' : 'Running in a browser'}</span>
        </div>
      </div>
      {!u.available ? (
        <p className="m-0 text-sm text-text-2">The Windows app updates itself. In a browser, the version is whatever the local server serves.</p>
      ) : (
        <div className="flex flex-col gap-3 border-t border-divider pt-4">
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm">
            {s?.status === 'ready' ? (
              <>
                <Download size={16} className="text-accent-ink" aria-hidden="true" />
                <span>
                  Version <b>{s.version}</b> is downloaded and ready.
                </span>
              </>
            ) : s?.status === 'downloading' ? (
              <>
                <Download size={16} className="text-accent-ink" aria-hidden="true" />
                <span>
                  Downloading {s.version}… {s.percent ?? 0}%
                </span>
              </>
            ) : s?.status === 'checking' ? (
              <>
                <RefreshCw size={16} className="animate-spin text-text-3" aria-hidden="true" />
                <span>Checking for updates…</span>
              </>
            ) : s?.status === 'none' ? (
              <>
                <CheckCircle2 size={16} className="text-success" aria-hidden="true" />
                <span>You have the latest version{s.checkedAt ? ` (checked at ${timeOfDay(s.checkedAt)})` : ''}.</span>
              </>
            ) : s?.status === 'error' ? (
              <span className="text-danger">Could not check for updates: {s.message}</span>
            ) : s?.status === 'dev' ? (
              <span className="text-text-3">{s.message}</span>
            ) : (
              <span className="text-text-3">Checks for updates by itself every hour and when you open the window.</span>
            )}
          </div>
          {s?.status === 'downloading' && (
            <div className="h-1.5 max-w-sm rounded-full bg-bar">
              <div className="h-1.5 rounded-full bg-accent transition-[width]" style={{ width: `${s.percent ?? 0}%` }} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {s?.status === 'ready' ? (
              <Button variant="brand" onClick={u.install}>
                <RotateCw size={14} aria-hidden="true" /> Restart and update now
              </Button>
            ) : (
              <Button onClick={() => void u.check()} disabled={s?.status === 'checking' || s?.status === 'downloading' || s?.status === 'dev'}>
                <RefreshCw size={14} aria-hidden="true" /> Check for updates
              </Button>
            )}
          </div>
          <p className="m-0 text-xs text-text-3">Your data stays in its folder through every update. A restart takes a few seconds; a running timer keeps going.</p>
        </div>
      )}
    </Card>
  );
}
