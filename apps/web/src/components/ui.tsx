import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Company, Status } from '../lib/types.ts';

type Variant = 'primary' | 'brand' | 'done' | 'ghost' | 'soft' | 'danger' | 'quiet';

/** Styleguide v3: ink for the main action of a screen, brand purple for anything that runs the timer. */
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-on-ink border-ink hover:opacity-90',
  brand: 'bg-accent text-on-accent border-accent hover:bg-[var(--mt-purple-600)]',
  done: 'bg-surface text-success border-line hover:bg-[var(--mt-chip-done-bg)]',
  ghost: 'bg-surface text-text border-line hover:bg-hover',
  soft: 'bg-accent-soft text-accent-ink border-transparent hover:border-accent-line',
  danger: 'bg-surface text-danger border-line hover:bg-danger-soft',
  quiet: 'bg-transparent text-text-2 border-transparent hover:bg-hover hover:text-text',
};

export function Button({
  variant = 'ghost',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'min-h-8 px-2.5 text-[13px]', md: 'min-h-9 px-3.5 text-[13px]', lg: 'min-h-11 px-5 text-sm' };
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-field border font-medium whitespace-nowrap transition-[opacity,background-color,border-color,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = '', as: As = 'section', label, id }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'nav'; label?: string; id?: string }) {
  return (
    <As id={id} aria-label={label} className={`mt-themed rounded-card border border-line bg-surface shadow-[var(--mt-shadow)] ${className}`}>
      {children}
    </As>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-[11px] font-semibold tracking-[0.04em] text-text-3 uppercase">{children}</span>;
}

export function Chip({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-chip bg-sunken px-2 py-[3px] text-xs font-medium whitespace-nowrap text-text-2 ${className}`}>
      {children}
    </span>
  );
}

const CHIP_VAR: Record<string, string> = {
  todo: 'todo',
  in_progress: 'progress',
  in_review: 'review',
  revision: 'revision',
  done: 'done',
  rejected: 'rejected',
  on_hold: 'hold',
  blocked: 'blocked',
};

export function statusVar(status: Pick<Status, 'key' | 'isDone' | 'isRejected'>): string {
  return CHIP_VAR[status.key] ?? (status.isDone ? 'done' : status.isRejected ? 'rejected' : 'todo');
}

/**
 * Status chip. Rows use the soft tint; `solid` is the ClickUp pill for headers and properties
 * (uppercase, white or black text on the status colour). Custom statuses fall back by their done/rejected flags.
 */
export function StatusChip({ status, solid = false }: { status: Status | undefined; solid?: boolean }) {
  if (!status) return null;
  const v = statusVar(status);
  if (solid)
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-chip px-2 py-1 text-[11px] font-semibold tracking-[0.02em] whitespace-nowrap uppercase"
        style={{ background: `var(--mt-st-${v})`, color: `var(--mt-st-${v}-on)` }}
      >
        <StatusRing color="currentColor" size={10} />
        {status.name}
      </span>
    );
  return (
    <span
      className="inline-flex items-center rounded-[4px] px-[7px] py-[2px] text-xs font-medium whitespace-nowrap"
      style={{ background: `var(--mt-chip-${v}-bg)`, color: `var(--mt-chip-${v}-fg)` }}
    >
      {status.name}
    </span>
  );
}

/** The small hollow circle ClickUp puts before a task; filled with a tick when done. */
export function StatusRing({ color, size = 14, done = false }: { color: string; size?: number; done?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, border: `2px solid ${color}`, background: done ? color : 'transparent' }}
    >
      {done && (
        <svg width={size - 6} height={size - 6} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="4">
          <path d="M5 12l5 5 9-10" />
        </svg>
      )}
    </span>
  );
}

export type TagTone = 'purple' | 'blue' | 'red' | 'lime' | 'amber' | 'pink' | 'green' | 'grey';

/** Pastel tag (Huly keys, categories, kinds). */
export function Tag({ tone = 'grey', children, className = '', title }: { tone?: TagTone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-[4px] px-[7px] py-[2px] text-xs font-medium whitespace-nowrap ${className}`}
      style={{ background: `var(--mt-tag-${tone}-bg)`, color: `var(--mt-tag-${tone}-fg)` }}
    >
      {children}
    </span>
  );
}

/** Category tags keep one colour each: client red, internal lime, the rest by a stable hash. */
export function categoryTone(name: string | null | undefined): TagTone {
  if (!name) return 'grey';
  const n = name.toLowerCase();
  if (n.includes('client')) return 'red';
  if (n.includes('internal')) return 'lime';
  if (n.includes('revision')) return 'amber';
  if (n.includes('meeting')) return 'pink';
  const tones: TagTone[] = ['blue', 'green', 'purple', 'amber', 'pink'];
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tones[h % tones.length]!;
}

/** Due-date colour: overdue red, today amber, tomorrow green, later grey. */
export function dueTone(due: number | null | undefined, now = Date.now()): string {
  if (!due) return 'var(--mt-due-later)';
  const day = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const diff = Math.round((day(due) - day(now)) / 86_400_000);
  if (diff < 0) return 'var(--mt-due-over)';
  if (diff === 0) return 'var(--mt-due-today)';
  if (diff === 1) return 'var(--mt-due-tomorrow)';
  return 'var(--mt-due-later)';
}

/** A project's initials tile, as in the sidebar and project page. */
export function ProjectTile({ name, color, size = 18 }: { name: string; color: string; size?: number }) {
  const letters = name.replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, size > 30 ? 2 : 1).map((w) => w[0]?.toUpperCase() ?? '').join('') || '·';
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center font-bold text-white"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), background: color, fontSize: Math.round(size * 0.5) }}
    >
      {letters}
    </span>
  );
}

/** Styleguide project palette; a project keeps the same colour from its id. */
export const PROJECT_PALETTE = ['#7D40FF', '#3898EC', '#F7BB48', '#FF6558', '#22C55E', '#592DB5', '#F04BA8', '#A4D562', '#3B00B7', '#AFA9EC', '#EF4444', '#27313D'];
export function projectColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return PROJECT_PALETTE[h % PROJECT_PALETTE.length]!;
}

/** A company's colour: its own if set, else a token by position. */
export function companyColor(company: Company | undefined, index: number): string {
  return company?.color ?? `var(--mt-company-${(index % 2) + 1})`;
}

export function CompanyDot({ color, size = 9 }: { color: string; size?: number }) {
  return <span aria-hidden="true" className="inline-block shrink-0 rounded-[3px]" style={{ width: size, height: size, background: color }} />;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card border border-line bg-surface-2 px-5 py-6">
      <svg width="40" height="40" viewBox="0 0 48 48" fill="none" stroke="var(--mt-text-3)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="11" width="30" height="28" rx="4" />
        <path d="M15 19h18M15 25h12M15 31h8" />
        <circle cx="36" cy="12" r="5" fill="var(--mt-surface)" />
        <path d="M34 12h4M36 10v4" />
      </svg>
      <span className="text-[15px] font-semibold">{title}</span>
      {children && <span className="text-sm text-text-2">{children}</span>}
      {action}
    </div>
  );
}
