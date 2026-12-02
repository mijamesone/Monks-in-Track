import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  FolderKanban,
  FolderPlus,
  Home,
  ListTodo,
  NotebookPen,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  SquarePen,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { openQuickAdd } from './QuickAdd.tsx';
import { useCompany } from '../lib/company.tsx';
import { useCatalog, useDashboard, useMutate, usePlanBoard, useProjects } from '../lib/queries.ts';
import type { ProjectSummary } from '../lib/types.ts';
import { CompanyDot, ProjectTile, companyColor, projectColor } from './ui.tsx';

/** The black icon rail (Option A). Labels sit under the icons so nothing needs a tooltip. */
const RAIL = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/plan', label: 'Plan', icon: ListTodo },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/time', label: 'Time', icon: Clock3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/notes', label: 'Notes', icon: NotebookPen },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
] as const;

export function Rail() {
  return (
    <nav aria-label="Main" className="sticky top-0 flex h-screen w-[68px] shrink-0 flex-col items-center gap-1 bg-rail py-3.5">
      <Link to="/" aria-label="MonksTracker home" className="mb-2.5 flex h-[34px] w-[34px] items-center justify-center rounded-[10px] mt-gradient text-[15px] font-bold text-white">
        M
      </Link>
      {RAIL.map((item) => (
        <RailLink key={item.to} {...item} />
      ))}
      <span className="flex-1" />
      <RailLink to="/settings" label="Settings" icon={Settings} />
    </nav>
  );
}

function RailLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Home }) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: to === '/' }}
      className="flex w-14 flex-col items-center gap-1 rounded-[10px] py-2 text-[var(--mt-rail-fg)] no-underline transition-colors hover:bg-[var(--mt-rail-active)] hover:text-white"
      activeProps={{ className: '!bg-[var(--mt-rail-active)] !text-[var(--mt-rail-active-fg)]', 'aria-current': 'page' }}
    >
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
      <span className="text-[10px] font-semibold">{label}</span>
    </Link>
  );
}

const TOP_N = 5;
const FOLD_KEY = 'mt.sidebar.folded';
const readFolded = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
};

/** The white workspace sidebar: company switcher, Create, focus links, and your projects. */
export function Sidebar() {
  const { data } = useCatalog();
  const { companyId, setCompanyId } = useCompany();
  const navigate = useNavigate();
  const companies = (data?.companies ?? []).filter((c) => c.archivedAt === null);
  const selectedIndex = companies.findIndex((c) => c.id === companyId);
  const projects = useProjects();
  const board = usePlanBoard(companyId === 'all' ? undefined : companyId);
  const dash = useDashboard(companyId === 'all' ? undefined : companyId);
  const pin = useMutate<{ id: string; pinned: boolean }>('PATCH', (v) => `/api/projects/${v.id}`, (v) => ({ pinned: v.pinned }));
  const [find, setFind] = useState('');
  const [folded, setFolded] = useState(readFolded);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hash = useRouterState({ select: (s) => s.location.hash });

  useEffect(() => {
    try {
      localStorage.setItem(FOLD_KEY, JSON.stringify(folded));
    } catch {
      /* not remembered */
    }
  }, [folded]);

  const q = find.trim().toLowerCase();
  const all = useMemo(() => (projects.data ?? []).filter((p) => companyId === 'all' || p.companyId === companyId), [projects.data, companyId]);
  const matches = (p: ProjectSummary) => !q || `${p.name} ${p.reportName ?? ''}`.toLowerCase().includes(q);
  const pinned = all.filter((p) => p.pinnedAt && matches(p)).sort((a, b) => (a.pinnedAt ?? 0) - (b.pinnedAt ?? 0));
  const byActivity = (a: ProjectSummary, b: ProjectSummary) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0) || a.name.localeCompare(b.name);

  // Open tasks only, same as the Plan groups.
  const statuses = new Map((data?.statuses ?? []).map((s) => [s.id, s]));
  const openCount = (tasks: { statusId: string }[] | undefined) =>
    (tasks ?? []).filter((t) => !statuses.get(t.statusId)?.isDone && !statuses.get(t.statusId)?.isRejected).length;
  const focusCount = openCount(board.data?.columns.today);
  const weekCount = openCount(board.data?.columns.this_week);
  const revisionsCount = dash.data?.revisionsDue.length ?? 0;

  const row = (p: ProjectSummary, tile: boolean) => {
    const active = path === `/projects/${p.id}`;
    return (
      <li key={p.id} className="group relative">
        <Link
          to="/projects/$projectId"
          params={{ projectId: p.id }}
          className={`flex min-h-8 items-center gap-2 rounded-[6px] py-1.5 pr-8 pl-2.5 text-[13px] no-underline ${active ? 'bg-accent-soft font-semibold text-accent-ink' : 'text-text-2 hover:bg-hover hover:text-text'}`}
        >
          {tile ? <ProjectTile name={p.name} color={projectColor(p.id)} /> : <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: projectColor(p.id) }} />}
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
          {(p.openTasks ?? 0) > 0 && <span className="num text-xs text-text-3 group-hover:invisible">{p.openTasks}</span>}
        </Link>
        <button
          type="button"
          aria-label={p.pinnedAt ? `Unpin ${p.name}` : `Pin ${p.name}`}
          title={p.pinnedAt ? 'Unpin' : 'Pin to the top'}
          onClick={() => pin.mutate({ id: p.id, pinned: !p.pinnedAt })}
          className="absolute top-1/2 right-1 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[5px] text-text-3 group-focus-within:flex group-hover:flex hover:bg-surface hover:text-text"
        >
          {p.pinnedAt ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
        </button>
      </li>
    );
  };

  const shownCompanies = companies.filter((c) => companyId === 'all' || c.id === companyId);

  return (
    <aside aria-label="Workspace" className="mt-themed sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-3 border-r border-line bg-surface px-3 py-3.5 lg:flex">
      <div className="flex items-center gap-2">
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">Company</span>
          <span className="pointer-events-none absolute left-2">
            <CompanyDot color={selectedIndex >= 0 ? companyColor(companies[selectedIndex], selectedIndex) : 'var(--mt-text-3)'} />
          </span>
          <select
            aria-label="Company"
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            className="min-h-[34px] w-full min-w-0 appearance-none truncate rounded-field border border-line bg-surface pr-6 pl-6 text-[13px] font-semibold text-text hover:bg-hover"
          >
            <option value="all">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-2 text-text-3" />
        </label>
        <CreateMenu
          open={createOpen}
          setOpen={setCreateOpen}
          onTask={openQuickAdd}
          onProject={() => {
            void navigate({ to: '/projects' }).then(openNewProject);
          }}
        />
      </div>

      <div className="flex flex-col gap-0.5">
        <FocusLink to="/" hash="" label="Today's focus" count={focusCount} active={path === '/' && !hash} />
        <FocusLink to="/plan" hash="" label="This week" count={weekCount} active={path === '/plan'} />
        <FocusLink to="/" hash="revisions-due" label="Revisions due" count={revisionsCount} badge active={path === '/' && hash === 'revisions-due'} />
      </div>

      <label className="flex min-h-8 items-center gap-1.5 rounded-field border border-line bg-surface-2 px-2.5 text-[13px] text-text-3 focus-within:border-accent">
        <Search size={13} aria-hidden="true" />
        <input
          aria-label="Find a project"
          placeholder="Find a project…"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
        />
      </label>

      <div className="mt-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
        {pinned.length > 0 && (
          <>
            <span className="px-2.5 pb-1 text-[11px] font-semibold text-text-3">Pinned</span>
            <ul aria-label="Pinned projects" className="m-0 mb-2 flex list-none flex-col gap-0.5 p-0">
              {pinned.map((p) => row(p, true))}
            </ul>
          </>
        )}
        {shownCompanies.map((c) => {
          const list = all.filter((p) => p.companyId === c.id && !p.pinnedAt && matches(p)).sort(byActivity);
          const total = all.filter((p) => p.companyId === c.id).length;
          if (q && !list.length) return null;
          const isFolded = !q && folded[c.id];
          const showAll = q || expanded[c.id];
          const visible = showAll ? list : list.slice(0, TOP_N);
          return (
            <section key={c.id} aria-label={`${c.name} projects`} className="flex flex-col gap-0.5">
              <button
                type="button"
                aria-expanded={!isFolded}
                onClick={() => setFolded({ ...folded, [c.id]: !folded[c.id] })}
                className="mt-1.5 flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-left text-[11px] font-semibold text-text-3 hover:bg-hover hover:text-text"
              >
                {isFolded ? <ChevronRight size={11} strokeWidth={3} aria-hidden="true" /> : <ChevronDown size={11} strokeWidth={3} aria-hidden="true" />}
                <span className="truncate">{c.name}</span>
                <span className="num ml-auto font-medium">{total}</span>
              </button>
              {!isFolded && (
                <>
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{visible.map((p) => row(p, false))}</ul>
                  {!q && list.length > TOP_N && (
                    <button
                      type="button"
                      onClick={() => setExpanded({ ...expanded, [c.id]: !expanded[c.id] })}
                      className="self-start rounded-[6px] px-2.5 py-1 text-[13px] font-medium text-accent-ink hover:bg-hover"
                    >
                      {expanded[c.id] ? 'Show less' : `Show ${list.length - TOP_N} more`}
                    </button>
                  )}
                  {!list.length && <span className="px-2.5 py-1 text-xs text-text-3">No projects yet</span>}
                </>
              )}
            </section>
          );
        })}
        {q && !pinned.length && shownCompanies.every((c) => !all.some((p) => p.companyId === c.id && matches(p))) && (
          <span className="px-2.5 py-2 text-[13px] text-text-3">No project matches “{find.trim()}”.</span>
        )}
      </div>

      <button type="button" onClick={openQuickAdd} className="flex min-h-[34px] items-center gap-2 rounded-field border border-line bg-surface px-2.5 text-[13px] font-medium text-text hover:bg-hover">
        <Plus size={15} aria-hidden="true" /> Quick add
        <kbd className="ml-auto rounded-[4px] bg-sunken px-1.5 font-sans text-[11px] text-text-3">Q</kbd>
      </button>
    </aside>
  );
}

function FocusLink({ to, hash, label, count, badge, active }: { to: '/' | '/plan'; hash: string; label: string; count: number; badge?: boolean; active: boolean }) {
  return (
    <Link
      to={to}
      hash={hash || undefined}
      className={`flex min-h-8 items-center justify-between rounded-[6px] px-2.5 text-[13px] no-underline ${active ? 'bg-nav-active font-semibold text-on-nav-active' : 'text-text-2 hover:bg-hover hover:text-text'}`}
    >
      {label}
      {badge && count > 0 ? (
        <span className="num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-badge px-1 text-[11px] font-semibold text-white">{count}</span>
      ) : (
        <span className={`num text-xs ${active ? '' : 'text-text-3'}`}>{count}</span>
      )}
    </Link>
  );
}

/** "+ Create": a task (same as Quick add) or a project. */
function CreateMenu({ open, setOpen, onTask, onProject }: { open: boolean; setOpen: (v: boolean) => void; onTask: () => void; onProject: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open, setOpen]);
  const item = 'flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left text-[13px] text-text hover:bg-hover';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-[34px] items-center gap-1 rounded-field bg-ink px-2 text-[13px] font-medium whitespace-nowrap text-on-ink hover:opacity-90"
      >
        <Plus size={14} aria-hidden="true" /> Create
      </button>
      {open && (
        <div role="menu" aria-label="Create" className="absolute top-full right-0 z-30 mt-1 w-48 rounded-[10px] border border-line bg-surface p-1 shadow-[var(--mt-shadow-pop)]">
          <button type="button" role="menuitem" className={item} onClick={() => (setOpen(false), onTask())}>
            <SquarePen size={15} aria-hidden="true" className="text-text-3" /> Task
            <kbd className="ml-auto rounded-[4px] bg-sunken px-1.5 font-sans text-[11px] text-text-3">Q</kbd>
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => (setOpen(false), onProject())}>
            <FolderPlus size={15} aria-hidden="true" className="text-text-3" /> Project
          </button>
        </div>
      )}
    </div>
  );
}

/** Opens the New project dialog on the Projects page, even when it is not mounted yet. */
let pendingNewProject = false;
export function openNewProject() {
  pendingNewProject = true;
  window.dispatchEvent(new Event('mt:new-project'));
}
export function takePendingNewProject(): boolean {
  const v = pendingNewProject;
  pendingNewProject = false;
  return v;
}
