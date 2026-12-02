import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FolderOpen, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { post } from '../lib/api.ts';
import { useCompany } from '../lib/company.tsx';
import { useCatalog, useProjects } from '../lib/queries.ts';
import type { Bucket, ProjectSummary, Task } from '../lib/types.ts';
import { Button, ProjectTile, projectColor } from './ui.tsx';

/**
 * Projects with no open task yet (a new project, or one whose tasks are all finished), not done or
 * rejected themselves. Plan and Start Workday list them as cards, so a new project is never invisible.
 */
export function useTasklessProjects(opts: { company?: boolean; query?: string } = {}) {
  const projects = useProjects();
  const catalog = useCatalog();
  const { companyId } = useCompany();
  return useMemo(() => {
    const statuses = new Map((catalog.data?.statuses ?? []).map((s) => [s.id, s]));
    const q = (opts.query ?? '').trim().toLowerCase();
    return (projects.data ?? []).filter((p) => {
      const st = statuses.get(p.statusId);
      if (st?.isDone || st?.isRejected) return false;
      if ((p.openTasks ?? 0) > 0) return false;
      if (opts.company && companyId !== 'all' && p.companyId !== companyId) return false;
      return !q || `${p.name} ${p.reportName ?? ''}`.toLowerCase().includes(q);
    });
  }, [projects.data, catalog.data, companyId, opts.company, opts.query]);
}

/** Makes the project's first task (named like the project) in a plan group, and returns it. */
export function usePlanProject() {
  const qc = useQueryClient();
  return async (p: ProjectSummary, bucket: Bucket): Promise<Task> => {
    const task = await post<Task>('/api/tasks', { projectId: p.id, name: p.name, planBucket: bucket });
    void qc.invalidateQueries({ queryKey: ['plan'] });
    void qc.invalidateQueries({ queryKey: ['projects'] });
    return task;
  };
}

/** A project card in Plan's To Do group. */
export function PlanProjectCard({ project, board = false }: { project: ProjectSummary; board?: boolean }) {
  const plan = usePlanProject();
  const [busy, setBusy] = useState(false);
  const go = async (bucket: Bucket) => {
    setBusy(true);
    try {
      await plan(project, bucket);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li
      aria-label={`Project ${project.name}`}
      className={`flex flex-wrap items-center gap-2.5 text-sm ${board ? 'rounded-field border border-dashed border-line bg-surface px-3 py-2.5' : 'min-h-11 border-b border-divider px-2 py-1.5'}`}
    >
      <ProjectTile name={project.name} color={projectColor(project.id)} size={22} />
      <span className="flex min-w-0 flex-1 flex-col">
        <Link to="/projects/$projectId" params={{ projectId: project.id }} className="truncate font-medium text-text no-underline hover:text-accent-ink hover:underline">
          {project.name}
        </Link>
        <span className="text-xs text-text-3">Project · no open tasks yet</span>
      </span>
      <span className="flex shrink-0 gap-1">
        <Button size="sm" variant="brand" className="!min-h-7 text-xs" disabled={busy} onClick={() => void go('today')} aria-label={`Plan ${project.name} for Today`}>
          <Plus size={12} aria-hidden="true" /> Today
        </Button>
        <Button size="sm" className="!min-h-7 text-xs" disabled={busy} onClick={() => void go('this_week')} aria-label={`Plan ${project.name} for This Week`}>
          This Week
        </Button>
        <Link
          to="/projects/$projectId"
          params={{ projectId: project.id }}
          className="inline-flex min-h-7 items-center gap-1 rounded-field border border-line bg-surface px-2 text-xs font-medium text-text no-underline hover:bg-hover"
          title="Open the project to add its tasks"
        >
          <FolderOpen size={12} aria-hidden="true" /> Add tasks
        </Link>
      </span>
    </li>
  );
}
