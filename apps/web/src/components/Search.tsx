import { useNavigate } from '@tanstack/react-router';
import { FolderKanban, Search, SquareCheck, CornerDownLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlanBoard, useProjects } from '../lib/queries.ts';
import { projectColor } from './ui.tsx';

type Hit = { kind: 'page' | 'project' | 'task'; id: string; label: string; hint?: string; go: () => void };

const PAGES = [
  { to: '/', label: 'Home' },
  { to: '/plan', label: 'Plan' },
  { to: '/projects', label: 'Projects' },
  { to: '/time', label: 'Time' },
  { to: '/reports', label: 'Reports' },
  { to: '/settings', label: 'Settings' },
] as const;

/** Top-bar search (Ctrl K): pages, projects and open tasks. Enter opens the first match. */
export function SearchBox() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const projects = useProjects();
  const board = usePlanBoard();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const names = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
    const out: Hit[] = [];
    for (const p of PAGES) if (p.label.toLowerCase().startsWith(s)) out.push({ kind: 'page', id: p.to, label: p.label, hint: 'Page', go: () => void navigate({ to: p.to }) });
    for (const p of projects.data ?? [])
      if (`${p.name} ${p.reportName ?? ''}`.toLowerCase().includes(s))
        out.push({ kind: 'project', id: p.id, label: p.name, hint: 'Project', go: () => void navigate({ to: '/projects/$projectId', params: { projectId: p.id } }) });
    const cols = board.data?.columns;
    if (cols)
      for (const t of [...cols.today, ...cols.this_week, ...cols.backlog])
        if (`${t.name} ${t.hulyKey ?? ''}`.toLowerCase().includes(s))
          out.push({ kind: 'task', id: t.id, label: t.name, hint: names.get(t.projectId), go: () => void navigate({ to: '/projects/$projectId', params: { projectId: t.projectId } }) });
    return out.slice(0, 12);
  }, [q, projects.data, board.data, navigate]);

  const pick = (h: Hit | undefined) => {
    if (!h) return;
    h.go();
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  return (
    <div ref={box} className="relative mx-auto flex min-w-[120px] flex-[1_1_0px] justify-center">
      <label className="flex min-h-[34px] w-full max-w-[420px] items-center gap-2 rounded-field border border-line bg-surface-2 px-3 text-[13px] text-text-3 focus-within:border-accent focus-within:bg-surface">
        <Search size={15} aria-hidden="true" />
        <input
          ref={input}
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="mt-search-results"
          aria-label="Search"
          placeholder="Search"
          value={q}
          onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0))}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, hits.length - 1)));
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
            else if (e.key === 'Enter') (e.preventDefault(), pick(hits[active]));
            else if (e.key === 'Escape') (setOpen(false), input.current?.blur());
          }}
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
        />
        <kbd className="rounded-[4px] border border-line bg-surface px-1.5 font-sans text-[11px] whitespace-nowrap text-text-3">Ctrl K</kbd>
      </label>
      {open && q.trim() && (
        <ul
          id="mt-search-results"
          role="listbox"
          aria-label="Search results"
          className="absolute top-full z-40 m-0 mt-1 w-full min-w-[380px] max-w-[440px] list-none rounded-[10px] border border-line bg-surface p-1 shadow-[var(--mt-shadow-pop)]"
        >
          {hits.length === 0 && <li className="px-3 py-2.5 text-[13px] text-text-3">Nothing matches “{q.trim()}”.</li>}
          {hits.map((h, i) => (
            <li
              key={`${h.kind}-${h.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => (e.preventDefault(), pick(h))}
              className={`flex cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] ${i === active ? 'bg-hover' : ''}`}
            >
              {h.kind === 'project' ? (
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: projectColor(h.id) }} />
              ) : h.kind === 'task' ? (
                <SquareCheck size={14} aria-hidden="true" className="shrink-0 text-text-3" />
              ) : (
                <FolderKanban size={14} aria-hidden="true" className="shrink-0 text-text-3" />
              )}
              <span className="min-w-0 flex-1 truncate text-text">{h.label}</span>
              {h.hint && <span className="max-w-[40%] truncate text-xs text-text-3">{h.hint}</span>}
              {i === active && <CornerDownLeft size={12} aria-hidden="true" className="text-text-3" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
