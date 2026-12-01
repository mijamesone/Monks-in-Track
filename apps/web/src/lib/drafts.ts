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
