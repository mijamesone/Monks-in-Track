import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AppShell } from './components/AppShell.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Placeholder } from './pages/Placeholder.tsx';
import { ProjectDetail } from './pages/ProjectDetail.tsx';
import { Calendar } from './pages/Calendar.tsx';
import { Notes } from './pages/Notes.tsx';
import { Plan } from './pages/Plan.tsx';
import { Projects } from './pages/Projects.tsx';
import { Reports } from './pages/Reports.tsx';
import { Settings } from './pages/Settings.tsx';
import { Time } from './pages/Time.tsx';

const rootRoute = createRootRoute({ component: AppShell });

const page = (path: string, title: string, milestone: string, text: string) =>
  createRoute({ getParentRoute: () => rootRoute, path, component: () => <Placeholder title={title} milestone={milestone}>{text}</Placeholder> });

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: Dashboard }),
  createRoute({ getParentRoute: () => rootRoute, path: '/plan', component: Plan }),
  createRoute({ getParentRoute: () => rootRoute, path: '/projects', component: Projects }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/projects/$projectId',
    component: ProjectDetail,
    // From Plan and Home: /projects/<id>?task=<id> opens the project with that task highlighted.
    validateSearch: (s: Record<string, unknown>): { task?: string } => ({ task: typeof s.task === 'string' && s.task ? s.task : undefined }),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/time',
    component: Time,
    // Links from Reports: /time?week=<Monday ms>&projectId=<id>
    validateSearch: (s: Record<string, unknown>): { week?: number; projectId?: string } => ({
      week: Number.isFinite(Number(s.week)) && s.week !== undefined ? Number(s.week) : undefined,
      projectId: typeof s.projectId === 'string' && s.projectId ? s.projectId : undefined,
    }),
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/calendar', component: Calendar }),
  createRoute({ getParentRoute: () => rootRoute, path: '/notes', component: Notes }),
  createRoute({ getParentRoute: () => rootRoute, path: '/reports', component: Reports }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    component: Settings,
    validateSearch: (s: Record<string, unknown>): { section?: string } => ({ section: typeof s.section === 'string' ? s.section : undefined }),
  }),
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
