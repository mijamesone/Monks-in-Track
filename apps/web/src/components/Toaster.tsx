import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ToastTone } from '../lib/toast.ts';

interface Item {
  id: number;
  text: string;
  tone: ToastTone;
  undo?: () => Promise<unknown> | void;
}

/**
 * Dark toasts (ClickUp style), bottom left so they never cover the lunch reminder. Each stays 5 seconds,
 * or 8 when it offers Undo; Ctrl Z undoes the newest one while it is on screen.
 */
export function Toaster() {
  const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>([]);
  const latest = useRef<Item[]>([]);
  latest.current = items;

  const runUndo = async (t: Item) => {
    setItems((cur) => cur.filter((x) => x.id !== t.id));
    await t.undo?.();
  };

  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const { text, tone, undo } = (e as CustomEvent<Omit<Item, 'id'>>).detail;
      const id = ++n;
      setItems((cur) => [...cur.slice(-2), { id, text, tone, undo }]);
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== id)), undo ? 8000 : 5000);
    };
    const refresh = () => void qc.invalidateQueries();
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
      if (typing || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const last = [...latest.current].reverse().find((t) => t.undo);
      if (last) {
        e.preventDefault();
        void runUndo(last);
      }
    };
    window.addEventListener('mt:toast', on);
    window.addEventListener('mt:refresh', refresh);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mt:toast', on);
      window.removeEventListener('mt:refresh', refresh);
      window.removeEventListener('keydown', onKey);
    };
  }, [qc]);

  const Icon = { success: CheckCircle2, info: Info, error: XCircle };
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-6 left-6 z-40 lg:left-[340px] flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {items.map((t) => {
          const I = Icon[t.tone];
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-[10px] bg-[#0a0a0a] py-2 pr-2 pl-3.5 text-[13px] font-medium text-[#fafafa] shadow-[0_12px_32px_rgba(10,10,10,0.3)]"
            >
              <I size={16} aria-hidden="true" className={t.tone === 'success' ? 'text-[#4ade80]' : t.tone === 'error' ? 'text-[#ff8a80]' : 'text-[#c3a7ff]'} />
              <span className="py-1">{t.text}</span>
              {t.undo && (
                <button type="button" onClick={() => void runUndo(t)} className="ml-2 inline-flex items-center gap-2 rounded-[6px] px-2 py-1 font-semibold hover:bg-[#262626]">
                  Undo <kbd className="rounded-[4px] border border-[#404040] px-1.5 font-sans text-[11px] font-normal text-[#a3a3a3]">Ctrl Z</kbd>
                </button>
              )}
              <button type="button" aria-label="Dismiss message" onClick={() => setItems((cur) => cur.filter((x) => x.id !== t.id))} className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[#a3a3a3] hover:bg-[#262626] hover:text-white">
                <X size={13} aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
