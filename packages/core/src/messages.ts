/**
 * Small office messages: blockers and breaks.
 */
import { humanMinutes } from './workday.ts';

export type BlockerLevel = 'Mild' | 'Moderate' | 'Severe';
export const BLOCKER_LEVELS: readonly BlockerLevel[] = ['Mild', 'Moderate', 'Severe'];

export interface BlockerPreset {
  label: string;
  /** Asks Mild / Moderate / Severe when chosen (Fever, Headache, Cold). */
  levels: boolean;
}

export const DEFAULT_BLOCKER_PRESETS: readonly BlockerPreset[] = [
  { label: 'Fever', levels: true },
  { label: 'Headache', levels: true },
  { label: 'Cold', levels: true },
];

export interface BlockerItem {
  label: string;
  level?: BlockerLevel | null;
}

/**
 * The text after "Blocker:". One sentence, first word capitalised, the rest as written
 * (preset names lower-cased so it reads naturally):
 *   []                                        → "None"
 *   [{Fever, Mild}]                           → "Mild fever"
 *   [{Fever, Mild}, {Headache}]               → "Mild fever, headache"
 *   [{Cold, Severe}, {Electricity outage}]    → "Severe cold, Electricity outage"
 */
export function formatBlockers(items: readonly BlockerItem[], presets: readonly BlockerPreset[] = DEFAULT_BLOCKER_PRESETS): string {
  const isPreset = (label: string) => presets.some((p) => p.label.toLowerCase() === label.toLowerCase());
  const parts = items
    .filter((i) => i.label.trim())
    .map((i) => {
      const label = i.label.trim();
      const name = isPreset(label) ? label.toLowerCase() : label;
      return i.level ? `${i.level} ${name}` : name;
    });
  if (!parts.length) return 'None';
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Reads a saved blocker text back into choices, so the picker shows what you chose this morning. */
export function parseBlockers(text: string | null | undefined, presets: readonly BlockerPreset[] = DEFAULT_BLOCKER_PRESETS): BlockerItem[] {
  const t = (text ?? '').trim();
  if (!t || /^none$/i.test(t)) return [];
  return t
    .split(/\s*,\s*/)
    .filter(Boolean)
    .map((part) => {
      const level = BLOCKER_LEVELS.find((l) => part.toLowerCase().startsWith(`${l.toLowerCase()} `));
      const rest = level ? part.slice(level.length + 1) : part;
      const preset = presets.find((p) => p.label.toLowerCase() === rest.toLowerCase());
      if (preset) return { label: preset.label, level: preset.levels ? (level ?? null) : null };
      return { label: part.charAt(0).toUpperCase() + part.slice(1), level: null };
    });
}

/** Reasons offered for a short break. "{time}" becomes the length, e.g. "Taking a break for 15 mins". */
export const DEFAULT_BREAK_REASONS: readonly string[] = [
  'Taking a break for {time}',
  'Unavailable for {time}',
  'Taking a break due to electricity gone',
  'Taking a break due to internet issue',
  'Stepping out for prayer, back in {time}',
];

export function breakMessage(template: string, minutes: number): string {
  return template.replace(/\{time\}/g, humanMinutes(minutes)).trim();
}

export const BREAK_MESSAGES = {
  lunchStart: 'Taking lunch break',
  lunchEnd: 'Back from lunch!',
  breakEnd: "I'm back!",
} as const;
