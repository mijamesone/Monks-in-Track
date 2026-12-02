import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { minutesText, parseMinutes } from './fields.tsx';

/** One-click lengths, in minutes. */
export const ESTIMATE_PRESETS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480] as const;
const STEP = 15;

const chip =
  'num inline-flex min-h-8 items-center rounded-full border px-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent';

function step(value: string, by: number): string {
  const current = parseMinutes(value);
  const base = typeof current === 'number' ? current : 0;
  // Snap to the 15-minute grid first, so 1h 10m + 15 = 1h 15m.
  const snapped = by > 0 ? Math.floor(base / STEP) * STEP + STEP : Math.ceil(base / STEP) * STEP - STEP;
  return snapped <= 0 ? '' : minutesText(snapped);
}

/**
 * Estimate without typing: pick a length, nudge it by 15 minutes, or type something unusual ("2h 20m").
 * `value` is the text shown in the field; parse it with parseMinutes.
 */
export function EstimateInput({
  value,
  onChange,
  id,
  'aria-describedby': describedBy,
  presets = ESTIMATE_PRESETS,
  autoFocus,
  onEnter,
  onPick,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Called instead of onChange when a preset is clicked (e.g. to save at once). */
  onPick?: (v: string) => void;
  id?: string;
  'aria-describedby'?: string;
  presets?: readonly number[];
  autoFocus?: boolean;
  onEnter?: () => void;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'autoFocus'>) {
  const minutes = parseMinutes(value);
  const invalid = minutes === undefined;
  return (
    <div className="flex w-full max-w-[360px] flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label="15 minutes less" onClick={() => onChange(step(value, -1))} disabled={!value} className="inline-flex size-10 shrink-0 items-center justify-center rounded-field border border-line text-text-2 hover:bg-surface-2 disabled:opacity-40">
          <Minus size={15} aria-hidden="true" />
        </button>
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoFocus={autoFocus}
          type="text"
          inputMode="text"
          autoComplete="off"
          placeholder="No estimate"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => typeof minutes === 'number' && onChange(minutesText(minutes))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          className={`num mt-themed min-h-10 w-full min-w-0 rounded-field border bg-surface px-3 text-center text-sm text-text placeholder:text-text-3 focus:border-accent ${invalid ? 'border-danger' : 'border-line'}`}
        />
        <button type="button" aria-label="15 minutes more" onClick={() => onChange(step(value, 1))} className="inline-flex size-10 shrink-0 items-center justify-center rounded-field border border-line text-text-2 hover:bg-surface-2">
          <Plus size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pick an estimate">
        {presets.map((m) => {
          const on = minutes === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() => (onPick ?? onChange)(on ? '' : minutesText(m))}
              className={`${chip} ${on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-text-2 hover:border-accent hover:text-text'}`}
            >
              {minutesText(m)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Compact estimate for a task row: shows the estimate; click to pick one in a small panel. Saves at once. */
export function EstimateButton({ minutes, label, onSave, emptyText = 'est.' }: { minutes: number | null; label: string; onSave: (m: number | null) => void; emptyText?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(minutesText(minutes));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setText(minutesText(minutes)), [minutes]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) commit();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setText(minutesText(minutes)), setOpen(false));
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next = text) => {
    const m = parseMinutes(next);
    if (m === undefined) return;
    if (m !== minutes) onSave(m);
    setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`num min-h-7 w-[62px] rounded-[6px] border px-1.5 text-right text-[13px] ${open ? 'border-accent' : 'border-transparent hover:border-line'} ${minutes === null ? 'text-text-3' : 'text-text-2'}`}
      >
        {minutes === null ? emptyText : minutesText(minutes)}
      </button>
      {open && (
        <div className="mt-themed absolute top-full right-0 z-20 mt-1 flex w-[300px] flex-col gap-2 rounded-card border border-line bg-surface p-3 shadow-[0_12px_32px_rgba(10,10,10,0.14)]">
          <EstimateInput
            value={text}
            autoFocus
            onEnter={() => commit()}
            onChange={setText}
            // A preset saves straight away; steps and typing wait for Enter, Done or a click outside.
            onPick={(v) => (setText(v), commit(v))}
          />
          <div className="flex justify-between">
            <button type="button" className="inline-flex items-center gap-1 text-[13px] font-semibold text-text-2 hover:text-danger" onClick={() => commit('')}>
              <X size={13} aria-hidden="true" /> No estimate
            </button>
            <button type="button" className="text-[13px] font-semibold text-accent-ink" onClick={() => commit()}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
