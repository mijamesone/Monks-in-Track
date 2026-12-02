/**
 * Pomodoro (Phase 2): focus rounds and breaks on a clock that survives a reload.
 * It only times and reminds; the work timer itself is started and paused as usual.
 */
import { useSyncExternalStore } from 'react';

export type Phase = 'focus' | 'short' | 'long';
export interface PomodoroState {
  phase: Phase;
  /** 1-based focus round in the current set. */
  round: number;
  endsAt: number;
  /** True once the phase's time is up and it waits for you. */
  due: boolean;
}

const KEY = 'mt.pomodoro';
let state: PomodoroState | null = read();
const listeners = new Set<() => void>();

function read(): PomodoroState | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? (JSON.parse(v) as PomodoroState) : null;
  } catch {
    return null;
  }
}
function write(next: PomodoroState | null) {
  state = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* not remembered across reloads */
  }
  for (const l of listeners) l();
}

export const usePomodoro = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

export interface Lengths {
  focus: number;
  shortBreak: number;
  longBreak: number;
  longEvery?: number;
}

export function startPomodoro(l: Lengths, round = 1) {
  write({ phase: 'focus', round, endsAt: Date.now() + l.focus * 60_000, due: false });
}
export function stopPomodoro() {
  write(null);
}
export function markDue() {
  if (state && !state.due) write({ ...state, due: true });
}
/** After a focus round: a short break, or a long one every `longEvery` rounds. */
export function startBreakPhase(l: Lengths) {
  if (!state) return;
  const long = state.round % (l.longEvery ?? 4) === 0;
  write({ phase: long ? 'long' : 'short', round: state.round, endsAt: Date.now() + (long ? l.longBreak : l.shortBreak) * 60_000, due: false });
}
export function nextFocus(l: Lengths) {
  if (!state) return;
  startPomodoro(l, state.phase === 'focus' ? state.round + 1 : (state.round % (l.longEvery ?? 4)) + 1);
}
export const phaseName = (p: Phase) => (p === 'focus' ? 'Focus' : p === 'short' ? 'Short break' : 'Long break');
