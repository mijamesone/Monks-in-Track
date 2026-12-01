import { RotateCcw } from 'lucide-react';

/** "Draft restored" line at the top of a dialog that reopened with what you had entered. */
export function DraftNotice({ onStartOver }: { onStartOver: () => void }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-field bg-surface-2 px-3 py-2 text-sm text-text-2">
      <span className="min-w-0 flex-1">Draft · continuing where you left off.</span>
      <button type="button" onClick={onStartOver} className="inline-flex items-center gap-1 font-semibold text-accent-ink underline-offset-2 hover:underline">
        <RotateCcw size={13} aria-hidden="true" /> Start over
      </button>
    </div>
  );
}
