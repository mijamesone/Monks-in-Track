import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { breakMessage, DEFAULT_BLOCKER_PRESETS, DEFAULT_BREAK_REASONS, type BlockerPreset } from '@monkstracker/core';
import { useCatalog, useMutate } from '../lib/queries.ts';
import { toast } from '../lib/toast.ts';
import { Button, Card, Label } from './ui.tsx';

type ReportSettings = { includeFocusLine: boolean; mergeGroups: boolean; revisionsSection: boolean; style?: 'discord' | 'plain' };

const row = 'mt-themed min-h-9 min-w-0 flex-1 rounded-field border border-line bg-surface px-3 text-sm focus:border-accent';

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

/** Settings › Messages: message style, break messages and blocker buttons. */
export function SettingsMessages() {
  const catalog = useCatalog();
  const save = useMutate<Record<string, unknown>>('PATCH', () => '/api/settings');
  const settings = catalog.data?.settings;
  const report = (settings?.report as ReportSettings | undefined) ?? { includeFocusLine: true, mergeGroups: true, revisionsSection: false };
  // Shown chosen at once; saved in the background.
  const [picked, setPicked] = useState<'discord' | 'plain' | null>(null);
  const style = picked ?? report.style ?? 'discord';
  const reasons = settings?.breakReasons ?? [...DEFAULT_BREAK_REASONS];
  const blockers = (settings?.blockerPresets as BlockerPreset[] | undefined) ?? [...DEFAULT_BLOCKER_PRESETS];
  const [newReason, setNewReason] = useState('');
  const [newBlocker, setNewBlocker] = useState('');

  const setReasons = (next: string[]) => save.mutate({ breakReasons: next.map((r) => r.trim()).filter(Boolean) });
  const setBlockers = (next: BlockerPreset[]) => save.mutate({ blockerPresets: next.filter((b) => b.label.trim()) });

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3 p-5">
        <h3 className="m-0 text-[15px] font-semibold">Message style</h3>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">Message style</legend>
          {(
            [
              ['discord', 'Discord formatting', '**Started my day** · > DM Blog `In progress 🔃` · **Blocker:** None'],
              ['plain', 'Plain text', 'Started my day · DM Blog 🔃 In progress · Blocker: None (for pasting where ** and > would show)'],
            ] as const
          ).map(([value, label, example]) => (
            <label key={value} className="flex cursor-pointer items-start gap-3 rounded-field border border-line px-3 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input
                type="radio"
                name="report-style"
                checked={style === value}
                onChange={() => {
                  setPicked(value);
                  save.mutate({ report: { ...report, style: value } }, { onSuccess: () => toast('Message style saved', 'success'), onError: () => setPicked(null) });
                }}
                className="mt-0.5 size-4 accent-[var(--mt-accent)]"
              />
              <span className="flex flex-col">
                <span className="font-semibold">{label}</span>
                <span className="font-mono text-xs text-text-2">{example}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-[15px] font-semibold">Break messages</h3>
          <span className="text-sm text-text-2">
            Offered when you take a short break. Write <code className="rounded bg-surface-2 px-1">{'{time}'}</code> where the length goes: “Unavailable for {'{time}'}” becomes “{breakMessage('Unavailable for {time}', 15)}”.
          </span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Break messages">
          {reasons.map((r, i) => (
            <li key={`${i}-${r}`} className="flex items-center gap-1.5">
              <input
                defaultValue={r}
                aria-label={`Break message ${i + 1}`}
                onBlur={(e) => e.target.value.trim() !== r && setReasons(reasons.map((x, j) => (j === i ? e.target.value : x)))}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                className={row}
              />
              <Button size="sm" className="px-2" aria-label="Move up" disabled={i === 0} onClick={() => setReasons(move(reasons, i, -1))}>
                <ArrowUp size={14} aria-hidden="true" />
              </Button>
              <Button size="sm" className="px-2" aria-label="Move down" disabled={i === reasons.length - 1} onClick={() => setReasons(move(reasons, i, 1))}>
                <ArrowDown size={14} aria-hidden="true" />
              </Button>
              <Button size="sm" variant="danger" className="px-2" aria-label={`Delete “${r}”`} onClick={() => setReasons(reasons.filter((_, j) => j !== i))}>
                <X size={14} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newReason.trim()) return;
            setReasons([...reasons, newReason]);
            setNewReason('');
          }}
        >
          <input value={newReason} onChange={(e) => setNewReason(e.target.value)} aria-label="New break message" placeholder="e.g. Out for tea, back in {time}" className={row} />
          <Button type="submit" variant="primary" disabled={!newReason.trim()}>
            <Plus size={14} aria-hidden="true" /> Add
          </Button>
        </form>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-[15px] font-semibold">Blocker buttons</h3>
          <span className="text-sm text-text-2">The buttons in Start and End Workday. “Asks how bad” offers Mild, Moderate and Severe.</span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Blocker buttons">
          {blockers.map((b, i) => (
            <li key={`${i}-${b.label}`} className="flex flex-wrap items-center gap-1.5">
              <input
                defaultValue={b.label}
                aria-label={`Blocker button ${i + 1}`}
                onBlur={(e) => e.target.value.trim() !== b.label && setBlockers(blockers.map((x, j) => (j === i ? { ...x, label: e.target.value.trim() } : x)))}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                className={row}
              />
              <label className="flex items-center gap-1.5 px-1 text-[13px] text-text-2">
                <input type="checkbox" checked={b.levels} onChange={(e) => setBlockers(blockers.map((x, j) => (j === i ? { ...x, levels: e.target.checked } : x)))} className="size-4 accent-[var(--mt-accent)]" />
                Asks how bad
              </label>
              <Button size="sm" className="px-2" aria-label="Move up" disabled={i === 0} onClick={() => setBlockers(move(blockers, i, -1))}>
                <ArrowUp size={14} aria-hidden="true" />
              </Button>
              <Button size="sm" className="px-2" aria-label="Move down" disabled={i === blockers.length - 1} onClick={() => setBlockers(move(blockers, i, 1))}>
                <ArrowDown size={14} aria-hidden="true" />
              </Button>
              <Button size="sm" variant="danger" className="px-2" aria-label={`Delete ${b.label}`} onClick={() => setBlockers(blockers.filter((_, j) => j !== i))}>
                <X size={14} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newBlocker.trim()) return;
            setBlockers([...blockers, { label: newBlocker.trim(), levels: false }]);
            setNewBlocker('');
          }}
        >
          <input value={newBlocker} onChange={(e) => setNewBlocker(e.target.value)} aria-label="New blocker button" placeholder="e.g. Waiting for client feedback" className={row} />
          <Button type="submit" variant="primary" disabled={!newBlocker.trim()}>
            <Plus size={14} aria-hidden="true" /> Add
          </Button>
        </form>
      </Card>
    </div>
  );
}
