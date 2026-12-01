import { useState } from 'react';
import { Check, Coffee, Copy, Pencil, Utensils, X } from 'lucide-react';
import { BREAK_MESSAGES, breakMessage, DEFAULT_BREAK_REASONS, humanMinutes } from '@monkstracker/core';
import { post } from '../lib/api.ts';
import { minutesText } from './fields.tsx';
import { useAction, useCatalog, useMutate, useTimer } from '../lib/queries.ts';
import { Dialog } from './Dialog.tsx';
import { Button } from './ui.tsx';

const pill = 'num inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const on = 'border-accent bg-accent text-on-accent';
const off = 'border-line bg-surface text-text hover:border-accent';

/** Remembers that the start message of a break was copied, so "back" offers the matching message. */
const msgKey = (breakId: string) => `mt.break.msg.${breakId}`;
export function startMessageCopied(breakId: string): boolean {
  try {
    return localStorage.getItem(msgKey(breakId)) === '1';
  } catch {
    return false;
  }
}
function markCopied(breakId: string) {
  try {
    localStorage.setItem(msgKey(breakId), '1');
  } catch {
    /* fine */
  }
}

async function copyAndSave(text: string, type: 'lunch_start' | 'lunch_end' | 'break_start' | 'break_end', workdayId: string | null) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* the text is on screen to copy by hand */
  }
  await post('/api/reports', { type, workdayId, generatedText: text, finalText: text, via: 'copy' }).catch(() => {});
}

type Step = 'choose' | 'length' | 'reason' | 'started';

/**
 * The break button's menu. Lunch: one hour and "Taking lunch break". Short break: choose how long first,
 * then the message (a ready-made reason or your own), then copy it.
 */
export function BreakDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const catalog = useCatalog();
  const timer = useTimer();
  const start = useAction<{ kind: 'lunch' | 'break'; minutes?: number; reason?: string | null }, { entry: { id: string } }>('/api/breaks/start');
  const s = catalog.data?.settings;
  const lengths = s?.breakLengths ?? [10, 15, 30, 60];
  const reasons = s?.breakReasons ?? [...DEFAULT_BREAK_REASONS];
  const lunchMinutes = s?.lunchMinutes ?? 60;

  const [step, setStep] = useState<Step>('choose');
  const [kind, setKind] = useState<'lunch' | 'break'>('break');
  const [minutes, setMinutes] = useState<number>(15);
  const [customMin, setCustomMin] = useState('');
  const [reason, setReason] = useState<number | 'own'>(0);
  const [own, setOwn] = useState('');
  const [saveOwn, setSaveOwn] = useState(true);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const saveSettings = useMutate<{ breakReasons: string[] }>('PATCH', () => '/api/settings');
  const setReasons = (next: string[]) => saveSettings.mutate({ breakReasons: next.map((r) => r.trim()).filter(Boolean) });
  /** Your own message, saved so the length adapts next time: "back in 15 mins" → "back in {time}". */
  const asTemplate = (msg: string) => msg.split(humanMinutes(minutes)).join('{time}');
  const [message, setMessage] = useState('');
  const [breakId, setBreakId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const reset = () => {
    setStep('choose');
    setCustomMin('');
    setReason(0);
    setOwn('');
    setCopied(false);
    setBreakId(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const text = reason === 'own' ? own.trim() : breakMessage(reasons[reason] ?? '', minutes);
  const begin = async (k: 'lunch' | 'break', copy: boolean) => {
    const msg = k === 'lunch' ? BREAK_MESSAGES.lunchStart : text;
    const r = await start.mutateAsync({ kind: k, minutes: k === 'lunch' ? lunchMinutes : minutes, reason: k === 'break' ? msg || null : null });
    if (k === 'break' && reason === 'own' && saveOwn && msg && !reasons.includes(asTemplate(msg))) setReasons([...reasons, asTemplate(msg)]);
    setKind(k);
    setMessage(msg);
    setBreakId(r.entry.id);
    if (copy && msg) {
      await copyAndSave(msg, k === 'lunch' ? 'lunch_start' : 'break_start', timer.data?.workdayId ?? null);
      markCopied(r.entry.id);
      setCopied(true);
    }
    setStep('started');
  };

  return (
    // Clicking outside keeps your choices (reopen continues); after the break has started it resets for next time.
    <Dialog open={open} onClose={step === 'started' ? close : onClose} title={step === 'started' ? (kind === 'lunch' ? 'Enjoy your lunch' : 'Enjoy your break') : 'Take a break'} width={520}>
      {step === 'choose' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => void begin('lunch', false)} disabled={start.isPending} className="flex flex-col items-start gap-1.5 rounded-card border border-line p-4 text-left hover:border-accent disabled:opacity-50">
            <Utensils size={20} aria-hidden="true" className="text-accent-ink" />
            <span className="font-head font-bold">Lunch break</span>
            <span className="text-sm text-text-2">{timer.data?.lunchTaken ? `Had ${minutesText(Math.round((timer.data.lunchTodayMs ?? 0) / 60_000))} of lunch today · take more` : `${minutesText(lunchMinutes)}, with "${BREAK_MESSAGES.lunchStart}"`}</span>
          </button>
          <button type="button" onClick={() => setStep('length')} className="flex flex-col items-start gap-1.5 rounded-card border border-line p-4 text-left hover:border-accent">
            <Coffee size={20} aria-hidden="true" className="text-accent-ink" />
            <span className="font-head font-bold">Short break</span>
            <span className="text-sm text-text-2">Choose how long, then the reason.</span>
          </button>
        </div>
      )}

      {step === 'length' && (
        <div className="flex flex-col gap-4">
          <span className="text-sm font-semibold">How long?</span>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Break length">
            {lengths.map((m) => (
              <button key={m} type="button" aria-pressed={!customMin && minutes === m} className={`${pill} ${!customMin && minutes === m ? on : off}`} onClick={() => (setCustomMin(''), setMinutes(m))}>
                {minutesText(m)}
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm text-text-2">
              or
              <input
                inputMode="numeric"
                value={customMin}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 3);
                  setCustomMin(v);
                  if (Number(v) > 0) setMinutes(Number(v));
                }}
                aria-label="Minutes"
                placeholder="min"
                className="num mt-themed min-h-9 w-20 rounded-field border border-line bg-surface px-3 text-sm focus:border-accent"
              />
              minutes
            </label>
          </div>
          <div className="flex justify-between gap-2">
            <Button onClick={() => setStep('choose')}>Back</Button>
            <Button variant="primary" onClick={() => setStep('reason')} disabled={!(minutes > 0)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {step === 'reason' && (
        <div className="flex flex-col gap-4">
          <span className="text-sm font-semibold">Message for the office ({minutesText(minutes)} break)</span>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="sr-only">Message</legend>
            {reasons.map((r, i) =>
              editing === i ? (
                <div key={`${i}-${r}`} className="flex items-center gap-2 rounded-field border border-accent px-3 py-2">
                  <input
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.preventDefault(), setReasons(reasons.map((x, j) => (j === i ? editText : x))), setEditing(null));
                      if (e.key === 'Escape') setEditing(null);
                    }}
                    aria-label="Edit message"
                    className="mt-themed min-h-8 min-w-0 flex-1 rounded-field border border-line bg-surface px-2 text-sm focus:border-accent"
                  />
                  <Button size="sm" variant="primary" aria-label="Save message" onClick={() => (setReasons(reasons.map((x, j) => (j === i ? editText : x))), setEditing(null))}>
                    <Check size={14} aria-hidden="true" />
                  </Button>
                  <Button size="sm" aria-label="Cancel editing" onClick={() => setEditing(null)}>
                    <X size={14} aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                <div key={`${i}-${r}`} className="group flex items-center gap-1 rounded-field border border-line pr-1.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                    <input type="radio" name="reason" checked={reason === i} onChange={() => setReason(i)} className="size-4 accent-[var(--mt-accent)]" />
                    {breakMessage(r, minutes)}
                  </label>
                  <button type="button" aria-label={`Edit “${breakMessage(r, minutes)}”`} title="Edit (saved for next time)" onClick={() => (setEditing(i), setEditText(r))} className="rounded-field p-1.5 text-text-3 hover:bg-surface-2 hover:text-text">
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove “${breakMessage(r, minutes)}”`}
                    title="Remove"
                    onClick={() => {
                      setReasons(reasons.filter((_, j) => j !== i));
                      if (reason === i) setReason(0);
                    }}
                    className="rounded-field p-1.5 text-text-3 hover:bg-danger-soft hover:text-danger"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ),
            )}
            {editing !== null && <span className="text-xs text-text-3">Write {'{time}'} where the break length should go.</span>}
            <label className="flex cursor-pointer items-start gap-3 rounded-field border border-line px-3 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="radio" name="reason" checked={reason === 'own'} onChange={() => setReason('own')} className="mt-1 size-4 accent-[var(--mt-accent)]" />
              <span className="flex flex-1 flex-col gap-2">
                Write my own
                {reason === 'own' && (
                  <textarea
                    autoFocus
                    rows={2}
                    value={own}
                    onChange={(e) => setOwn(e.target.value)}
                    aria-label="Your message"
                    placeholder={`e.g. Stepping out for ${minutesText(minutes)}, back soon`}
                    className="mt-themed w-full rounded-field border border-line bg-surface px-3 py-2 text-sm focus:border-accent"
                  />
                )}
                {reason === 'own' && (
                  <span className="flex items-center gap-2 text-[13px] text-text-2">
                    <input type="checkbox" checked={saveOwn} onChange={(e) => setSaveOwn(e.target.checked)} aria-label="Save as a ready-made message" className="size-4 accent-[var(--mt-accent)]" />
                    Save as a ready-made message for next time
                  </span>
                )}
              </span>
            </label>
          </fieldset>
          {start.error && <p className="m-0 text-sm text-danger">{start.error.message}</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <Button onClick={() => setStep('length')}>Back</Button>
            <span className="flex flex-wrap gap-2">
              <Button onClick={() => void begin('break', false)} disabled={start.isPending}>
                Start without message
              </Button>
              <Button variant="primary" onClick={() => void begin('break', true)} disabled={start.isPending || !text}>
                <Copy size={14} aria-hidden="true" /> Start and copy message
              </Button>
            </span>
          </div>
        </div>
      )}

      {step === 'started' && (
        <div className="flex flex-col gap-4">
          {message ? (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-text-2">Message for the office thread</span>
              <div className="rounded-field border border-line bg-surface-2 px-4 py-3 font-mono text-sm">{message}</div>
            </div>
          ) : (
            <p className="m-0 text-sm text-text-2">Your break has started.</p>
          )}
          <p className="m-0 text-sm text-text-2">Started by mistake? Use Cancel break in the bar at the top: it removes the break and your timer carries on.</p>
          <div className="flex flex-wrap justify-end gap-2">
            {message && (
              <Button
                variant="primary"
                onClick={() =>
                  void copyAndSave(message, kind === 'lunch' ? 'lunch_start' : 'break_start', timer.data?.workdayId ?? null).then(() => {
                    if (breakId) markCopied(breakId);
                    setCopied(true);
                  })
                }
              >
                {copied ? 'Copied · saved to history' : 'Copy message'}
              </Button>
            )}
            <Button onClick={close}>Close</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** After a break whose start message you copied: the matching "back" message, ready to copy. */
export function BackMessageDialog({ kind, workdayId, onClose }: { kind: 'lunch' | 'break' | null; workdayId: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = kind === 'lunch' ? BREAK_MESSAGES.lunchEnd : BREAK_MESSAGES.breakEnd;
  return (
    <Dialog open={kind !== null} onClose={() => (setCopied(false), onClose())} title="Welcome back" width={460}>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-text-2">Message for the office thread</span>
        <div className="rounded-field border border-line bg-surface-2 px-4 py-3 font-mono text-sm">{text}</div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="primary" onClick={() => void copyAndSave(text, kind === 'lunch' ? 'lunch_end' : 'break_end', workdayId).then(() => setCopied(true))}>
          {copied ? 'Copied · saved to history' : 'Copy message'}
        </Button>
        <Button onClick={() => (setCopied(false), onClose())}>Close</Button>
      </div>
    </Dialog>
  );
}
