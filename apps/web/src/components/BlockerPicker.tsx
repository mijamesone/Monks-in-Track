import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { BLOCKER_LEVELS, DEFAULT_BLOCKER_PRESETS, formatBlockers, parseBlockers, type BlockerItem, type BlockerLevel, type BlockerPreset } from '@monkstracker/core';
import { useCatalog, useMutate } from '../lib/queries.ts';

const pill = 'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const on = 'border-accent bg-accent text-on-accent';
const off = 'border-line bg-surface text-text hover:border-accent';

/**
 * Blockers by button: None, Fever, Headache, Cold and your own. Fever, Headache and Cold ask how bad
 * (Mild, Moderate, Severe). Several can be chosen. The result is the text after "Blocker:".
 * `value` is that text ('' for None).
 */
export function BlockerPicker({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const catalog = useCatalog();
  const saveSettings = useMutate<{ blockerPresets: BlockerPreset[] }>('PATCH', () => '/api/settings');
  const presets = (catalog.data?.settings.blockerPresets as BlockerPreset[] | undefined) ?? [...DEFAULT_BLOCKER_PRESETS];
  const [items, setItems] = useState<BlockerItem[]>(() => parseBlockers(value, presets));
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState('');
  const [remember, setRemember] = useState(true);

  const emit = (next: BlockerItem[]) => {
    setItems(next);
    const text = formatBlockers(next, presets);
    onChange(text === 'None' ? '' : text);
  };
  const find = (label: string) => items.find((i) => i.label.toLowerCase() === label.toLowerCase());
  const toggle = (p: BlockerPreset) => (find(p.label) ? emit(items.filter((i) => i !== find(p.label))) : emit([...items, { label: p.label, level: null }]));
  const setLevel = (label: string, level: BlockerLevel) =>
    emit(items.map((i) => (i.label.toLowerCase() === label.toLowerCase() ? { ...i, level: i.level === level ? null : level } : i)));
  const customItems = items.filter((i) => !presets.some((p) => p.label.toLowerCase() === i.label.toLowerCase()));

  const addCustom = () => {
    const label = custom.trim().replace(/\s+/g, ' ');
    if (!label) return setAdding(false);
    if (!find(label)) emit([...items, { label, level: null }]);
    if (remember && !presets.some((p) => p.label.toLowerCase() === label.toLowerCase())) {
      saveSettings.mutate({ blockerPresets: [...presets, { label, levels: false }] });
    }
    setCustom('');
    setAdding(false);
  };
  const forget = (label: string) => {
    saveSettings.mutate({ blockerPresets: presets.filter((p) => p.label !== label) });
    emit(items.filter((i) => i.label !== label));
  };

  const withLevels = items.filter((i) => presets.find((p) => p.label.toLowerCase() === i.label.toLowerCase())?.levels);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Blockers">
        <button type="button" aria-pressed={items.length === 0} className={`${pill} ${items.length === 0 ? on : off}`} onClick={() => emit([])}>
          {items.length === 0 && <Check size={14} aria-hidden="true" />} None
        </button>
        {presets.map((p) => {
          const chosen = !!find(p.label);
          return (
            <span key={p.label} className="group relative inline-flex">
              <button type="button" aria-pressed={chosen} className={`${pill} ${chosen ? on : off}`} onClick={() => toggle(p)}>
                {chosen && <Check size={14} aria-hidden="true" />} {p.label}
              </button>
              {!p.levels && !DEFAULT_BLOCKER_PRESETS.some((d) => d.label === p.label) && (
                <button
                  type="button"
                  aria-label={`Remove ${p.label} from the buttons`}
                  title="Remove from the buttons"
                  onClick={() => forget(p.label)}
                  className="absolute -top-1.5 -right-1.5 hidden size-5 items-center justify-center rounded-full border border-line bg-surface text-text-2 group-hover:inline-flex"
                >
                  <X size={11} aria-hidden="true" />
                </button>
              )}
            </span>
          );
        })}
        {customItems.map((i) => (
          <button key={i.label} type="button" aria-pressed className={`${pill} ${on}`} onClick={() => emit(items.filter((x) => x !== i))} aria-label={`Remove ${i.label}`}>
            {i.label} <X size={13} aria-hidden="true" />
          </button>
        ))}
        {!adding && (
          <button type="button" className={`${pill} border-dashed border-line text-text-2 hover:border-accent`} onClick={() => setAdding(true)}>
            <Plus size={14} aria-hidden="true" /> Add your own
          </button>
        )}
      </div>

      {withLevels.map((i) => (
        <div key={i.label} className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={`How bad is the ${i.label.toLowerCase()}?`}>
          <span className="w-28 text-text-2">{i.label}: how bad?</span>
          {BLOCKER_LEVELS.map((l) => (
            <button key={l} type="button" aria-pressed={i.level === l} className={`${pill} min-h-8 px-3 text-[13px] ${i.level === l ? on : off}`} onClick={() => setLevel(i.label, l)}>
              {l}
            </button>
          ))}
        </div>
      ))}

      {adding && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.preventDefault(), addCustom());
              if (e.key === 'Escape') (setCustom(''), setAdding(false));
            }}
            aria-label="Your own blocker"
            placeholder="e.g. Waiting for client feedback"
            className="mt-themed min-h-9 min-w-0 flex-1 rounded-field border border-line bg-surface px-3 text-sm focus:border-accent"
          />
          <label className="flex items-center gap-1.5 text-[13px] text-text-2">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[var(--mt-accent)]" />
            Keep as a button
          </label>
          <button type="button" className={`${pill} ${on}`} onClick={addCustom}>
            Add
          </button>
        </div>
      )}

      <p className="m-0 text-sm text-text-2">
        In the message: <span className="font-semibold text-text">Blocker: {formatBlockers(items, presets)}</span>
      </p>
    </div>
  );
}
