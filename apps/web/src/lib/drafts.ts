import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
/**
 * Unfinished text you typed but did not add or discard, kept on this computer so it survives
 * leaving the page or restarting. One draft per place (e.g. "new task in project X").
 */
const PREFIX = 'mt.draft.';

export function readDraft(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

export function writeDraft(key: string, text: string): void {
  try {
    if (text.trim()) localStorage.setItem(PREFIX + key, text);
    else localStorage.removeItem(PREFIX + key);
  } catch {
    /* private mode: the draft lives only while the page is open */
  }
}

export const taskDraftKey = (projectId: string, parentId: string | null) => `task.${projectId}.${parentId ?? 'top'}`;

// ───────────────────────── form drafts ─────────────────────────


const FORM = `${PREFIX}form.`;

function readJSON<T>(key: string): { found: boolean; value?: T } {
  try {
    const raw = localStorage.getItem(FORM + key);
    return raw === null ? { found: false } : { found: true, value: JSON.parse(raw) as T };
  } catch {
    return { found: false };
  }
}

/**
 * useState that is also kept on this computer, so a dialog closed by an accidental click outside
 * (or a restart) opens again with what you had entered. `key` null = not kept.
 * Keys look like "end.<workday>.blocker"; clear a whole dialog with clearDrafts("end.<workday>.").
 */
export function useDraftState<T>(key: string | null, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    if (key) {
      const r = readJSON<T>(key);
      if (r.found) return r.value as T;
    }
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    (v) =>
      setValue((prev) => {
        const next = typeof v === 'function' ? (v as (p: T) => T)(prev) : v;
        if (key) {
          try {
            localStorage.setItem(FORM + key, JSON.stringify(next));
          } catch {
            /* kept only while the page is open */
          }
        }
        return next;
      }),
    [key],
  );
  return [value, set];
}

/** Is anything kept for this dialog? */
export function hasDrafts(prefix: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)?.startsWith(FORM + prefix)) return true;
  } catch {
    /* none */
  }
  return false;
}

/** Forgets everything kept for a dialog (after it is done, or on Start over). */
export function clearDrafts(prefix: string): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(FORM + prefix)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* nothing to clear */
  }
}
