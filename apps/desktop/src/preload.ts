/**
 * The one bridge between the MonksTracker page and the Windows app: version and updates.
 * The page sees `window.monksDesktop`; nothing else of Electron or Node is exposed.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

export interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'none' | 'error' | 'dev';
  current: string;
  version?: string;
  percent?: number;
  message?: string;
  checkedAt?: number;
}

contextBridge.exposeInMainWorld('monksDesktop', {
  getUpdate: (): Promise<UpdateState> => ipcRenderer.invoke('update:get'),
  checkForUpdates: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('update:install'),
  onUpdate: (cb: (s: UpdateState) => void) => {
    const handler = (_e: IpcRendererEvent, s: UpdateState) => cb(s);
    ipcRenderer.on('update:state', handler);
    return () => ipcRenderer.removeListener('update:state', handler);
  },
});
