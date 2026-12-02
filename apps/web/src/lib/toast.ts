/** Short messages at the edge of the screen: toast('Saved'). Shown by <Toaster /> in the app shell. */
import { patch } from './api.ts';
import { celebrate } from '../components/Celebration.tsx';

export type ToastTone = 'success' | 'info' | 'error';

export function toast(text: string, tone: ToastTone = 'info', undo?: () => Promise<unknown> | void) {
  window.dispatchEvent(new CustomEvent('mt:toast', { detail: { text, tone, undo } }));
}

/** Asks every screen to refetch (after an Undo that bypassed the usual mutation hooks). */
export const refreshAll = () => window.dispatchEvent(new Event('mt:refresh'));

/**
 * Completing a task replies with a note such as "Finished 20m early" (acceptance criterion) and the
 * statuses the tasks had before, which the toast's Undo puts back.
 */
export function announce(result: unknown) {
  const r = result as { completionNote?: unknown; previous?: { id: string; statusId: string }[] } | null;
  const note = typeof r?.completionNote === 'string' && r.completionNote ? r.completionNote : null;
  const previous = Array.isArray(r?.previous) ? r.previous : [];
  if (!note && !previous.length) return;
  if (previous.length) celebrate('task');
  const undo = previous.length
    ? async () => {
        for (const p of previous) await patch(`/api/tasks/${p.id}`, { statusId: p.statusId });
        refreshAll();
      }
    : undefined;
  toast(note ?? (previous.length > 1 ? `${previous.length} tasks done` : 'Task done'), 'success', undo);
}
