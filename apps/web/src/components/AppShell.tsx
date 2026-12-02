import { Outlet, useRouterState } from '@tanstack/react-router';
import { MotionConfig, motion } from 'motion/react';
import { setClockStyle } from '../lib/format.ts';
import { useCatalog, useHeartbeat, useTimer } from '../lib/queries.ts';
import { useTimeOfDayTheme } from '../lib/theme.ts';
import { Rail, Sidebar } from './Sidebar.tsx';
import { LunchFlow } from './LunchFlow.tsx';
import { QuickAdd } from './QuickAdd.tsx';
import { useEffect } from 'react';
import { setSoundsEnabled, unlockAudioOnFirstInteraction } from '../lib/sound.ts';
import { TimerBar } from './TimerBar.tsx';
import { WorkdayFlowsProvider } from './WorkdayFlows.tsx';
import { Toaster } from './Toaster.tsx';
import { LockScreen } from './LockScreen.tsx';
import { TaskPanel } from './TaskPanel.tsx';
import { Celebration } from './Celebration.tsx';
import { FocusMode } from './FocusMode.tsx';
import { IdleWatcher } from './IdleWatcher.tsx';
import { MeetingReminder } from './Meetings.tsx';
import { CommandPalette } from './Search.tsx';

export function AppShell() {
  const catalog = useCatalog();
  // Every time on screen follows the clock setting; set it before anything below renders.
  setClockStyle(catalog.data?.settings.clock);
  setSoundsEnabled(catalog.data?.settings.sounds);
  const timer = useTimer();
  useTimeOfDayTheme(catalog.data?.settings.theme);
  useHeartbeat();
  useEffect(unlockAudioOnFirstInteraction, []);
  const path = useRouterState({ select: (s) => s.location.pathname.split('/').slice(0, 3).join('/') });
  const offline = catalog.isError && timer.isError && (catalog.error as { code?: string } | null)?.code !== 'locked';

  return (
    <MotionConfig reducedMotion="user">
      <WorkdayFlowsProvider>
      <div className="flex min-h-full bg-canvas">
        <Rail />
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TimerBar />
          {offline && (
            <div role="alert" className="mx-7 mt-4 rounded-card bg-danger-soft px-4 py-3 text-sm text-danger">
              Cannot reach the MonksTracker server on this computer. Your data is safe; start the server and this page reconnects by itself.
            </div>
          )}
          {/* Enter animation only: an exit animation would show the next page inside the leaving one and then
              mount it a second time, losing anything typed in the first moments. */}
          <motion.main
            key={path}
            className="min-w-0 flex-1 px-5 py-6 lg:px-7"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] } }}
          >
            <Outlet />
          </motion.main>
        </div>
      </div>
      <QuickAdd />
      <TaskPanel />
      <CommandPalette />
      <FocusMode />
      <IdleWatcher />
      <MeetingReminder />
      <Celebration enabled={catalog.data?.settings.celebrations !== false} />
      <LunchFlow />
      <Toaster />
      <LockScreen />
      </WorkdayFlowsProvider>
    </MotionConfig>
  );
}
