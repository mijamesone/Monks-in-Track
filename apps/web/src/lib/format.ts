export const MINUTE = 60_000;

/** 00:42:10 */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
}

/** 1h 05m · 45m */
export function duration(ms: number): string {
  const total = Math.floor(Math.abs(ms) / MINUTE);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const sign = ms < 0 ? '−' : '';
  return h ? `${sign}${h}h ${String(m).padStart(2, '0')}m` : `${sign}${m}m`;
}

/** +30m · −1h 05m */
export function signedMinutes(min: number): string {
  if (min === 0) return '0m';
  return `${min > 0 ? '+' : '−'}${duration(Math.abs(min) * MINUTE)}`;
}

let clockStyle: '12h' | '24h' = '12h';
/** Set from Settings (Theme and clock). 12-hour is the default. */
export function setClockStyle(style: '12h' | '24h' | undefined): void {
  clockStyle = style === '24h' ? '24h' : '12h';
}
export const getClockStyle = () => clockStyle;

/** "13:05" → "1:05 PM" (12-hour) or "13:05" (24-hour). */
export function formatHHMM(hhmm: string): string {
  if (clockStyle === '24h') return hhmm;
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** 9:04 AM (or 09:04 with the 24-hour clock) */
export function timeOfDay(ts: number): string {
  const d = new Date(ts);
  return formatHHMM(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
}

export function greeting(now: number): string {
  const h = new Date(now).getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function longDate(now: number): string {
  return new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "Today", "Tomorrow", "2 days ago", or a short date. */
export function dueLabel(date: string): string {
  const d = new Date(date + 'T00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${-diff} days ago`;
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
