/**
 * The Windows app's bridge (apps/desktop/src/preload.ts): version and updates.
 * In a plain browser `window.monksDesktop` does not exist and these return nothing.
 */
import { useEffect, useState } from 'react';

declare const __APP_VERSION__: string;
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'none' | 'error' | 'dev';
  current: string;
  version?: string;
  percent?: number;
  message?: string;
  checkedAt?: number;
}
interface Bridge {
  getUpdate(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  installUpdate(): Promise<void>;
  onUpdate(cb: (s: UpdateState) => void): () => void;
}

export const desktop = (): Bridge | null => (window as unknown as { monksDesktop?: Bridge }).monksDesktop ?? null;

/** Live update state from the Windows app; null in a browser. */
export function useDesktopUpdate() {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    const d = desktop();
    if (!d) return;
    void d.getUpdate().then(setState);
    return d.onUpdate(setState);
  }, []);
  return {
    state,
    available: !!desktop(),
    check: async () => {
      const d = desktop();
      if (d) setState(await d.checkForUpdates());
    },
    install: () => void desktop()?.installUpdate(),
  };
}
