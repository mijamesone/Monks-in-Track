import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, post, type ApiError } from './api.ts';
import { announce } from './toast.ts';
import type { Catalog, Entry, MakeUpPlan, ProjectSummary, ReportType, SavedReport, Task, TimerState, WorkdayReview, WorkdaySummary } from './types.ts';

export const keys = {
  catalog: ['catalog'] as const,
  timer: ['timer'] as const,
  workday: ['workday'] as const,
  today: ['plan', 'today'] as const,
  projects: (companyId?: string) => ['projects', companyId ?? 'all'] as const,
};

export const useCatalog = () => useQuery({ queryKey: keys.catalog, queryFn: () => api<Catalog>('/api/catalog'), staleTime: 60_000 });

/** Polls every 15 s as a safety net; the display ticks locally every second (see useNow). */
export const useTimer = () => useQuery({ queryKey: keys.timer, queryFn: () => api<TimerState>('/api/timer'), refetchInterval: 15_000 });

export const useWorkday = () =>
  useQuery({
    queryKey: keys.workday,
    queryFn: () => api<{ workday: WorkdaySummary | null; carryOver: Task[] }>('/api/workday'),
    refetchInterval: 60_000,
  });

export const useToday = () => useQuery({ queryKey: keys.today, queryFn: () => api<Task[]>('/api/plan/today') });

export const usePlan = (bucket: 'backlog' | 'this_week' | 'today', enabled = true) =>
  useQuery({ queryKey: ['plan', bucket] as const, queryFn: () => api<Task[]>(`/api/plan/${bucket}`), enabled });

export interface PlanBoard {
  columns: Record<'backlog' | 'this_week' | 'today', Task[]>;
  parents: Record<string, string>;
  subtaskCounts: Record<string, number>;
}
export const usePlanBoard = (companyId?: string) =>
  useQuery({ queryKey: ['plan', 'board', companyId ?? 'all'] as const, queryFn: () => api<PlanBoard>(`/api/plan${companyId ? `?companyId=${companyId}` : ''}`) });

export interface DashboardData {
  revisionsDue: { id: string; projectId: string; projectName: string; number: number; title: string; status: string; taskId: string | null }[];
  recentTasks: (Task & { lastTrackedAt: number })[];
  deadlines: { kind: 'task' | 'project'; id: string; name: string; projectName: string; projectId: string; date: string; overdue: boolean }[];
  completedToday: Task[];
  productivity: { todayTrackedMs: number; weekTrackedMs: number; completedToday: number };
  alerts: { overlapsToday: number; todayEstimateMinutes: number; overdue: number };
}
export const useDashboard = (companyId?: string) =>
  useQuery({ queryKey: ['plan', 'dashboard', companyId ?? 'all'] as const, queryFn: () => api<DashboardData>(`/api/dashboard${companyId ? `?companyId=${companyId}` : ''}`), refetchInterval: 60_000 });

export const useWorkdayReview = (workdayId: string | null) =>
  useQuery({ queryKey: ['workday-review', workdayId] as const, queryFn: () => api<WorkdayReview>(`/api/workday/${workdayId}/review`), enabled: !!workdayId });

/** Saved messages, newest first. */
export const useReports = (filter: { workdayId?: string | null; type?: ReportType; limit?: number } = {}, enabled = true) => {
  const q = new URLSearchParams();
  if (filter.workdayId) q.set('workdayId', filter.workdayId);
  if (filter.type) q.set('type', filter.type);
  if (filter.limit) q.set('limit', String(filter.limit));
  return useQuery({ queryKey: ['reports', filter.workdayId ?? null, filter.type ?? null, filter.limit ?? null] as const, queryFn: () => api<SavedReport[]>(`/api/reports?${q}`), enabled });
};

export const useProjects = (companyId?: string) =>
  useQuery({
    queryKey: keys.projects(companyId),
    queryFn: () => api<ProjectSummary[]>(`/api/projects${companyId ? `?companyId=${companyId}` : ''}`),
  });

/** A clock that ticks every second, corrected by the server's clock so a wrong PC clock can't skew timers. */
export function useNow(serverNow?: number): number {
  const offset = useRef(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (serverNow !== undefined) offset.current = serverNow - Date.now();
  }, [serverNow]);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return Date.now() + offset.current;
}

/** Every write refreshes what it can affect: timer, workday, plan and projects. */
export function useAction<TBody, TResult>(path: string | ((b: TBody) => string), opts: { onError?: (e: ApiError) => void } = {}) {
  const qc = useQueryClient();
  return useMutation<TResult, ApiError, TBody>({
    mutationFn: (body: TBody) => post<TResult>(typeof path === 'function' ? path(body) : path, body ?? {}),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.timer });
      void qc.invalidateQueries({ queryKey: keys.workday });
      void qc.invalidateQueries({ queryKey: ['plan'] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: opts.onError,
    onSuccess: announce,
  });
}

/** Tells the server the app is open (every 30 s) and whether you interacted, for the forgotten-timer check. */
export function useHeartbeat() {
  const qc = useQueryClient();
  const touched = useRef(false);
  useEffect(() => {
    const mark = () => (touched.current = true);
    window.addEventListener('pointerdown', mark);
    window.addEventListener('keydown', mark);
    const beat = async () => {
      try {
        const res = await post<{ review: unknown }>('/api/heartbeat', { interaction: touched.current });
        touched.current = false;
        if (res.review) void qc.invalidateQueries({ queryKey: keys.timer });
      } catch {
        /* the offline banner covers this */
      }
    };
    void beat();
    const id = setInterval(beat, 30_000);
    return () => {
      clearInterval(id);
      window.removeEventListener('pointerdown', mark);
      window.removeEventListener('keydown', mark);
    };
  }, [qc]);
}

export interface ProjectDetail extends ProjectSummary {
  typeId: string | null;
  reportGroupId: string | null;
  priority: number;
  startDate: string | null;
  deadline: string | null;
  estimateMinutes: number | null;
  assignedBy: string | null;
  clientName: string | null;
  description: string | null;
  notes: string | null;
  archivedAt: number | null;
  createdAt: number;
  totals: { total: number; direct: number; revision: number; meeting: number };
  estimate: { estimate: number | null; actual: number; remaining: number | null; overBudget: number | null };
  taskEstimateMinutes: number;
}

export interface TaskWithTime extends Task {
  sortOrder: number;
  description: string | null;
  dueDate: string | null;
  archivedAt: number | null;
  time: { own: number; total: number };
}

export interface Revision {
  id: string;
  number: number;
  title: string;
  status: 'requested' | 'in_progress' | 'done';
  requestedBy: string | null;
  requestedAt: number;
  taskId: string | null;
  timeMs: number;
}

/** Time you said you would make up and have not ticked off. */
export const useMakeUp = () =>
  useQuery({ queryKey: ['makeup'] as const, queryFn: () => api<{ plans: MakeUpPlan[]; owedMinutes: number; runningBalanceMinutes: number }>('/api/makeup') });

export const useProject = (id: string) => useQuery({ queryKey: ['projects', 'detail', id], queryFn: () => api<ProjectDetail>(`/api/projects/${id}`) });
export const useProjectTasks = (id: string) =>
  useQuery({ queryKey: ['projects', 'tasks', id], queryFn: () => api<TaskWithTime[]>(`/api/projects/${id}/tasks`), enabled: !!id });
export const useRevisions = (id: string) =>
  useQuery({ queryKey: ['projects', 'revisions', id], queryFn: () => api<Revision[]>(`/api/projects/${id}/revisions`), enabled: !!id });
export const useProjectEntries = (id: string) =>
  useQuery({ queryKey: ['projects', 'entries', id], queryFn: () => api<Entry[]>(`/api/entries?from=0&to=${Date.now() + 86_400_000}&projectId=${id}`) });

/** Any write (POST, PATCH, PUT, DELETE). Refreshes everything that can depend on it. */
export function useMutate<TVars>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: (v: TVars) => string, body: (v: TVars) => unknown = (v) => v) {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, TVars>({
    mutationFn: (v: TVars) => api(path(v), { method, body: method === 'DELETE' ? undefined : body(v) }),
    onSuccess: announce,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void qc.invalidateQueries({ queryKey: ['plan'] });
      void qc.invalidateQueries({ queryKey: keys.timer });
      void qc.invalidateQueries({ queryKey: keys.workday });
      void qc.invalidateQueries({ queryKey: keys.catalog });
    },
  });
}

// ── Phase 2: activity and notes ──

export interface Activity {
  id: string;
  entity: 'project' | 'task' | 'entry' | 'note' | 'revision';
  entityId: string;
  action: 'created' | 'changed' | 'archived' | 'unarchived' | 'completed' | 'moved' | 'revision_added' | 'revision_changed' | 'note_added' | 'time_added' | 'time_changed' | 'time_deleted';
  projectId: string | null;
  taskId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  at: number;
  taskName: string | null;
}

export const useActivity = (filter: { projectId?: string; taskId?: string }) => {
  const q = new URLSearchParams();
  if (filter.projectId) q.set('projectId', filter.projectId);
  if (filter.taskId) q.set('taskId', filter.taskId);
  return useQuery({
    queryKey: ['projects', 'activity', filter.projectId ?? null, filter.taskId ?? null] as const,
    queryFn: () => api<Activity[]>(`/api/activity?${q}`),
    enabled: !!(filter.projectId || filter.taskId),
  });
};

export interface Note {
  id: string;
  title: string;
  body: string;
  projectId: string | null;
  taskId: string | null;
  createdAt: number;
  updatedAt: number;
}

export const useNotes = (filter: { projectId?: string; taskId?: string; q?: string } = {}) => {
  const q = new URLSearchParams();
  if (filter.projectId) q.set('projectId', filter.projectId);
  if (filter.taskId) q.set('taskId', filter.taskId);
  if (filter.q) q.set('q', filter.q);
  // Under 'projects' so every write (useMutate) refreshes notes too.
  return useQuery({ queryKey: ['projects', 'notes', filter.projectId ?? null, filter.taskId ?? null, filter.q ?? ''] as const, queryFn: () => api<Note[]>(`/api/notes?${q}`) });
};

// ── Phase 3: Google Calendar ──

export interface GoogleStatus {
  configured: boolean;
  clientId: string | null;
  connected: boolean;
  email: string | null;
  calendars: string[];
  lastSyncAt: number | null;
  lastError: { at: number; message: string } | null;
}
export const useGoogleStatus = (poll = false) =>
  useQuery({ queryKey: ['google', 'status'] as const, queryFn: () => api<GoogleStatus>('/api/google/status'), refetchInterval: poll ? 2000 : false });

export interface Meeting {
  id: string;
  calendarId: string;
  seriesId: string;
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  joinUrl: string | null;
  htmlLink: string | null;
  location: string | null;
  response: string | null;
  projectId: string | null;
  trackedMs: number;
}
/** Meetings from Google Calendar between two instants. Refreshes every 5 minutes. */
export const useMeetings = (from: number, to: number, enabled = true) =>
  useQuery({
    queryKey: ['google', 'meetings', from, to] as const,
    queryFn: () => api<Meeting[]>(`/api/meetings?from=${from}&to=${to}`),
    enabled,
    refetchInterval: 5 * 60_000,
  });
