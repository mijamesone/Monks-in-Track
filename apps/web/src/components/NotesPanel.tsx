import { Link } from '@tanstack/react-router';
import { ListPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useDraftState } from '../lib/drafts.ts';
import { useCatalog, useMutate, useNotes, useProjects, type Note } from '../lib/queries.ts';
import type { Bucket } from '../lib/types.ts';
import { openTaskPanel } from './TaskPanel.tsx';
import { Button, EmptyState, projectColor } from './ui.tsx';

/** Notes of a project, a task, or all of them; with a composer at the top. */
export function NotesPanel({ projectId, taskId, showOwner = false, query = '' }: { projectId?: string; taskId?: string; showOwner?: boolean; query?: string }) {
  const notes = useNotes({ projectId, taskId, q: query || undefined });
  const list = notes.data ?? [];
  return (
    <div className="flex flex-col gap-3">
      <NoteComposer projectId={projectId} taskId={taskId} />
      {notes.isLoading ? (
        <div className="h-20 animate-pulse rounded-field bg-sunken" />
      ) : list.length === 0 ? (
        <EmptyState title={query ? 'No notes match' : 'No notes yet'}>
          {query ? 'Try another word.' : 'Jot down feedback, ideas or anything to remember. A note can become a task later.'}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Notes">
          {list.map((n) => (
            <NoteItem key={n.id} note={n} showOwner={showOwner} />
          ))}
        </ul>
      )}
    </div>
  );
}

function NoteComposer({ projectId, taskId }: { projectId?: string; taskId?: string }) {
  const key = `note.${taskId ?? projectId ?? 'loose'}`;
  const [text, setText] = useDraftState(key, '');
  const [owner, setOwner] = useState('');
  const projects = useProjects();
  const create = useMutate<{ body: string; projectId?: string | null; taskId?: string | null }>('POST', () => '/api/notes');
  const free = !projectId && !taskId;
  const submit = () => {
    if (!text.trim()) return;
    create.mutate({ body: text.trim(), taskId: taskId ?? null, projectId: taskId ? undefined : (projectId ?? (owner || null)) }, { onSuccess: () => setText('') });
  };
  return (
    <div className="flex flex-col gap-2 rounded-field border border-line bg-surface p-2.5 focus-within:border-accent">
      <textarea
        aria-label="New note"
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), submit());
        }}
        placeholder="Write a note… (Ctrl Enter to save)"
        className="w-full resize-y border-0 bg-transparent p-0.5 text-sm text-text outline-none placeholder:text-text-3 focus-visible:shadow-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        {free && (
          <select
            aria-label="Note for project"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="min-h-8 max-w-[240px] rounded-field border border-line bg-surface px-2 text-[13px] text-text"
          >
            <option value="">No project</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {create.error && <span className="text-xs text-danger">{create.error.message}</span>}
        <Button size="sm" variant="primary" className="ml-auto" onClick={submit} disabled={!text.trim() || create.isPending}>
          Add note
        </Button>
      </div>
    </div>
  );
}

function NoteItem({ note, showOwner }: { note: Note; showOwner: boolean }) {
  const projects = useProjects();
  const catalog = useCatalog();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [converting, setConverting] = useState(false);
  const [bucket, setBucket] = useState<Bucket>('backlog');
  const [target, setTarget] = useState(note.projectId ?? '');
  const save = useMutate<{ body: string }>('PATCH', () => `/api/notes/${note.id}`, (v) => ({ title: '', body: v.body }));
  const remove = useMutate<Record<string, never>>('DELETE', () => `/api/notes/${note.id}`);
  const toTask = useMutate<{ projectId?: string; planBucket: Bucket }>('POST', () => `/api/notes/${note.id}/to-task`);
  const project = projects.data?.find((p) => p.id === note.projectId);
  const full = note.title ? `${note.title}\n${note.body}`.trim() : note.body;
  const edited = note.updatedAt - note.createdAt > 1000;
  void catalog;

  return (
    <li aria-label={full.split('\n')[0]} className="group flex flex-col gap-2 rounded-field border border-line bg-surface px-3.5 py-3">
      {showOwner && project && (
        <Link to="/projects/$projectId" params={{ projectId: project.id }} className="inline-flex w-fit items-center gap-1.5 text-xs text-text-3 no-underline hover:text-text">
          <span aria-hidden="true" className="h-2 w-2 rounded-[2px]" style={{ background: projectColor(project.id) }} />
          {project.name}
        </Link>
      )}
      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="Edit note"
            autoFocus
            rows={Math.min(10, Math.max(2, text.split('\n').length))}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-field border border-accent bg-surface p-2 text-sm text-text outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => save.mutate({ body: text.trim() }, { onSuccess: () => setEditing(false) })}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="m-0 text-sm whitespace-pre-wrap text-text">
          {note.title && <strong className="block font-semibold">{note.title}</strong>}
          {note.body}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1 text-xs text-text-3">
        <span className="num">
          {new Date(note.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          {edited ? ' · edited' : ''}
        </span>
        {note.taskId && project && (
          <button type="button" onClick={() => openTaskPanel({ taskId: note.taskId!, projectId: project.id })} className="rounded px-1 text-text-3 hover:text-accent-ink hover:underline">
            · on a task
          </button>
        )}
        <span className="ml-auto flex gap-0.5 opacity-70 group-focus-within:opacity-100 group-hover:opacity-100">
          <button type="button" onClick={() => (setText(full), setEditing(true))} className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 hover:bg-hover hover:text-text">
            <Pencil size={12} aria-hidden="true" /> Edit
          </button>
          <button type="button" onClick={() => setConverting(!converting)} aria-expanded={converting} className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 hover:bg-hover hover:text-text">
            <ListPlus size={12} aria-hidden="true" /> Make task
          </button>
          <button
            type="button"
            onClick={() => window.confirm('Delete this note?') && remove.mutate({})}
            aria-label="Delete note"
            className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 size={12} aria-hidden="true" />
          </button>
        </span>
      </div>
      {converting && (
        <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-2.5 text-[13px]">
          <span className="text-text-3">{note.taskId ? 'Becomes a subtask, planned for' : 'New task in'}</span>
          {!note.taskId && (
            <select aria-label="Task project" value={target} onChange={(e) => setTarget(e.target.value)} className="min-h-8 max-w-[220px] rounded-field border border-line bg-surface px-2 text-[13px] text-text">
              <option value="">Choose a project</option>
              {(projects.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Plan the task for" value={bucket} onChange={(e) => setBucket(e.target.value as Bucket)} className="min-h-8 rounded-field border border-line bg-surface px-2 text-[13px] text-text">
            <option value="today">Today</option>
            <option value="this_week">This week</option>
            <option value="backlog">Backlog</option>
          </select>
          <Button
            size="sm"
            variant="primary"
            disabled={(!note.taskId && !target) || toTask.isPending}
            onClick={() => toTask.mutate({ projectId: note.taskId ? undefined : target, planBucket: bucket })}
          >
            Create task
          </Button>
          {toTask.error && <span className="w-full text-xs text-danger">{toTask.error.message}</span>}
        </div>
      )}
    </li>
  );
}
