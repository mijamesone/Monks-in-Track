import { Archive, ArchiveRestore, CheckCircle2, Clock3, FolderInput, MessageSquareText, Pencil, PlusCircle, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { dueLabel, duration, timeOfDay, MINUTE } from '../lib/format.ts';
import { useActivity, useCatalog, useProjects, type Activity } from '../lib/queries.ts';
import { openTaskPanel } from './TaskPanel.tsx';
import { EmptyState } from './ui.tsx';

const FIELD: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  statusId: 'Status',
  priority: 'Priority',
  dueDate: 'Due date',
  plannedDate: 'Scheduled for',
  startDate: 'Start date',
  estimateMinutes: 'Estimate',
  hulyUrl: 'Huly link',
  hulyKey: 'Huly key',
  companyId: 'Company',
  reportName: 'Name in reports',
  reportGroupId: 'Report group',
  typeId: 'Project type',
  categoryId: 'Category',
  deadline: 'Deadline',
  assignedBy: 'Assigned by',
  clientName: 'Client',
  notes: 'Notes',
  title: 'Title',
  status: 'Status',
};

const ICON: Record<Activity['action'], typeof Pencil> = {
  created: PlusCircle,
  changed: Pencil,
  archived: Archive,
  unarchived: ArchiveRestore,
  completed: CheckCircle2,
  moved: FolderInput,
  revision_added: RotateCcw,
  revision_changed: RotateCcw,
  note_added: MessageSquareText,
  time_added: Clock3,
  time_changed: Clock3,
  time_deleted: Clock3,
};

/** Activity of a project or a task, newest first, grouped by day. */
export function ActivityFeed({ projectId, taskId, compact = false }: { projectId?: string; taskId?: string; compact?: boolean }) {
  const activity = useActivity({ projectId, taskId });
  const catalog = useCatalog();
  const projects = useProjects();
  const name = (field: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return 'empty';
    const c = catalog.data;
    if (field === 'statusId') return c?.statuses.find((s) => s.id === v)?.name ?? '?';
    if (field === 'categoryId') return c?.categories.find((s) => s.id === v)?.name ?? '?';
    if (field === 'companyId') return c?.companies.find((s) => s.id === v)?.name ?? '?';
    if (field === 'typeId') return c?.projectTypes.find((s) => s.id === v)?.name ?? '?';
    if (field === 'reportGroupId') return c?.reportGroups.find((s) => s.id === v)?.label ?? '?';
    if (field === 'projectId') return projects.data?.find((p) => p.id === v)?.name ?? 'another project';
    if (field === 'estimateMinutes') return duration(Number(v) * MINUTE);
    if (field === 'status') return String(v).replace('_', ' ');
    if (['dueDate', 'plannedDate', 'startDate', 'deadline'].includes(field)) return dueLabel(String(v));
    const s = String(v);
    return s.length > 60 ? `${s.slice(0, 60)}…` : s;
  };

  const list = activity.data ?? [];
  if (activity.isLoading) return <div className="h-24 animate-pulse rounded-field bg-sunken" />;
  if (list.length === 0)
    return (
      <EmptyState title="No activity yet">
        Changes to {taskId ? 'this task' : 'this project and its tasks'} show up here from now on: status, estimate, dates, completed tasks, notes and edited time.
      </EmptyState>
    );

  const days = new Map<string, Activity[]>();
  for (const a of list) {
    const d = new Date(a.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(d, [...(days.get(d) ?? []), a]);
  }

  const taskLink = (a: Activity): ReactNode =>
    !taskId && a.taskId && a.taskName ? (
      <button type="button" onClick={() => a.projectId && openTaskPanel({ taskId: a.taskId!, projectId: a.projectId })} className="font-medium text-text hover:text-accent-ink hover:underline">
        {a.taskName}
      </button>
    ) : null;

  const sentence = (a: Activity): ReactNode => {
    const t = taskLink(a);
    const on = t ? <> on {t}</> : null;
    switch (a.action) {
      case 'created':
        return a.entity === 'project' ? <>Created the project</> : <>Created {t ?? 'this task'}</>;
      case 'completed':
        return <>Completed {t ?? 'this task'}</>;
      case 'archived':
        return <>Archived {t ?? (a.entity === 'project' ? 'the project' : 'this task')}</>;
      case 'unarchived':
        return <>Unarchived {t ?? (a.entity === 'project' ? 'the project' : 'this task')}</>;
      case 'moved':
        return (
          <>
            Moved {t ?? 'this task'}
            {a.before?.projectId !== a.after?.projectId ? <> from {name('projectId', a.before?.projectId)}</> : a.after?.parentId ? ' under another task' : ' to the top level'}
          </>
        );
      case 'revision_added':
        return (
          <>
            Revision round {String(a.after?.number ?? '')} requested: <span className="text-text">{String(a.after?.title ?? '')}</span>
          </>
        );
      case 'revision_changed':
        return (
          <>
            Revision round {String(a.after?.number ?? '')}: {changes(a)}
          </>
        );
      case 'note_added':
        return (
          <>
            Added a note{on}: <span className="text-text">“{String(a.after?.title ?? '')}”</span>
          </>
        );
      case 'time_added':
        return (
          <>
            Added {span(a.after)} of time{on}
          </>
        );
      case 'time_changed':
        return (
          <>
            Edited time{on}: {span(a.before)} → {span(a.after)}
          </>
        );
      case 'time_deleted':
        return (
          <>
            Deleted {span(a.before)} of time{on}
          </>
        );
      default:
        return (
          <>
            {changes(a)}
            {on}
          </>
        );
    }
  };
  const span = (r: Record<string, unknown> | null) => {
    if (!r) return '';
    const s = Number(r.startedAt);
    const e = Number(r.endedAt);
    return `${duration(e - s)} (${timeOfDay(s)}–${timeOfDay(e)})`;
  };
  const changes = (a: Activity) => {
    const keys = Object.keys(a.after ?? {}).filter((k) => k !== 'number');
    return keys.map((k, i) => (
      <span key={k}>
        {i > 0 && '; '}
        {FIELD[k] ?? k}: <span className="text-text-3 line-through decoration-text-4">{name(k, a.before?.[k])}</span> → <span className="font-medium text-text">{name(k, a.after?.[k])}</span>
      </span>
    ));
  };

  return (
    <div className={`flex flex-col ${compact ? 'gap-3' : 'gap-5'}`} aria-label="Activity">
      {[...days.entries()].map(([day, items]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-1">
          <h3 className="m-0 pb-1 text-xs font-semibold text-text-3">{day}</h3>
          <ol className="m-0 flex list-none flex-col p-0">
            {items.map((a) => {
              const Icon = ICON[a.action] ?? Pencil;
              return (
                <li key={a.id} className="relative flex gap-3 py-1.5 pl-0 text-[13px] text-text-2">
                  <span
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                    style={{ background: a.action === 'completed' ? 'var(--mt-tag-green-bg)' : 'var(--mt-sunken)', color: a.action === 'completed' ? 'var(--mt-success)' : 'var(--mt-text-3)' }}
                  >
                    <Icon size={13} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 pt-0.5 leading-snug">{sentence(a)}</span>
                  <span className="num shrink-0 pt-0.5 text-xs text-text-3">{timeOfDay(a.at)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
