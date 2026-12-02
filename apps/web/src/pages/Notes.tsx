import { Search } from 'lucide-react';
import { useState } from 'react';
import { NotesPanel } from '../components/NotesPanel.tsx';

/** Notes (Phase 2): every quick note, newest first, with search. Notes on projects and tasks show where they belong. */
export function Notes() {
  const [q, setQ] = useState('');
  return (
    <div className="mx-auto flex max-w-[820px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.01em]">Notes</h1>
          <p className="m-0 text-[13px] text-text-3">Quick notes on their own or attached to a project or task. Any note can become a task.</p>
        </div>
        <label className="flex min-h-[34px] items-center gap-1.5 rounded-field border border-line bg-surface px-2.5 text-text-3 focus-within:border-accent">
          <Search size={14} aria-hidden="true" />
          <input
            aria-label="Search notes"
            placeholder="Search notes"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-56 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
          />
        </label>
      </div>
      <NotesPanel showOwner query={q.trim()} />
    </div>
  );
}
