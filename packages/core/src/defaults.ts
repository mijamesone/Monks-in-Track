/**
 * First-run defaults (spec section 0 decisions). Everything here is editable in Settings.
 */

export const DEFAULT_COMPANIES = [
  { name: 'Designmonks', shortName: 'DM' },
  { name: 'Devmonks', shortName: 'DevM' },
] as const;

export const DEFAULT_CATEGORIES = [
  { name: 'Client Work', order: 1 },
  { name: 'Internal Work', order: 2 },
] as const;

export const DEFAULT_PROJECT_TYPES = [
  'Blog Post Design',
  'Social Media Design',
  'App Store Screenshot Design',
  'Website Design',
  'UI/UX Design',
  'Branding',
  'Other',
] as const;

export interface DefaultStatus {
  key: string;
  name: string;
  emoji: string;
  reportText: string;
  isDone: boolean;
  isRejected: boolean;
  order: number;
}

/** R9: emoji first, then the word, after the project name. To Do shows no status. */
export const DEFAULT_STATUSES: readonly DefaultStatus[] = [
  { key: 'todo', name: 'To Do', emoji: '', reportText: '', isDone: false, isRejected: false, order: 1 },
  { key: 'in_progress', name: 'In Progress', emoji: '🔃', reportText: 'In progress', isDone: false, isRejected: false, order: 2 },
  { key: 'in_review', name: 'In Review', emoji: '👀', reportText: 'In review', isDone: false, isRejected: false, order: 3 },
  { key: 'revision', name: 'Revision', emoji: '🔁', reportText: 'Revision', isDone: false, isRejected: false, order: 4 },
  { key: 'done', name: 'Done', emoji: '✅', reportText: 'Done', isDone: true, isRejected: false, order: 5 },
  { key: 'rejected', name: 'Rejected', emoji: '❌', reportText: 'Rejected', isDone: false, isRejected: true, order: 6 },
  { key: 'on_hold', name: 'On Hold', emoji: '⏸️', reportText: 'On hold', isDone: false, isRejected: false, order: 7 },
  { key: 'blocked', name: 'Blocked', emoji: '⛔', reportText: 'Blocked', isDone: false, isRejected: false, order: 8 },
];

export const DEFAULT_SETTINGS = {
  /** HH:MM local. */
  officeStart: '09:00',
  officeEnd: '18:00',
  workingDays: [1, 2, 3, 4, 5],
  fullDayMinutes: 9 * 60,
  halfDayMinutes: 4 * 60,
  lunchFirstReminder: '13:20',
  lunchSecondReminder: '13:30',
  lunchMinutes: 60,
  /** Default length of a short break, used for its end reminder. */
  breakMinutes: 10,
  lunchExtendOptions: [5, 10, 15],
  idleMinutes: 10,
  forgottenTimerMinutes: 180,
  heartbeatGapMinutes: 5,
  shortBreakEveryMinutes: 90,
  inTaskChimeMinutes: 0,
  pomodoro: { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 },
  /** style: 'discord' = bold headings, quoted projects, `status emoji`; 'plain' = the original plain text. */
  report: { includeFocusLine: true, mergeGroups: true, revisionsSection: false, style: 'discord' as 'discord' | 'plain' },
  backup: { folder: null as string | null, keepDays: 30, time: '12:00' },
  /** Days per calendar year, entered by hand in Settings (decision R12). Missing = not tracked. */
  leaveAllowance: {} as Partial<Record<'sick' | 'annual' | 'alter' | 'earned', number>>,
  autoLockMinutes: 30,
  /** Blocker buttons in Start and End Workday; ones you add are saved here. */
  blockerPresets: [
    { label: 'Fever', levels: true },
    { label: 'Headache', levels: true },
    { label: 'Cold', levels: true },
  ] as { label: string; levels: boolean }[],
  /** Short-break reasons; "{time}" becomes the break length. */
  breakReasons: [
    'Taking a break for {time}',
    'Unavailable for {time}',
    'Taking a break due to electricity gone',
    'Taking a break due to internet issue',
    'Stepping out for prayer, back in {time}',
  ] as string[],
  /** How times are shown: '12h' (6:54 PM) or '24h' (18:54). */
  clock: '12h' as '12h' | '24h',
  /** Lengths offered for a short break, in minutes. */
  breakLengths: [10, 15, 30, 60] as number[],
  /** Direction A, Clean Studio. 'auto' = light by day, dark from `darkFrom` (times are placeholders until decided). */
  theme: { mode: 'auto' as 'auto' | 'light' | 'dark', lightFrom: '06:00', darkFrom: '18:00' },
  /** Reminder chimes and alarms. */
  sounds: true as boolean,
  /** A short burst of colour when you finish a task or end the day on target. */
  celebrations: true as boolean,
  /** Ask what to do with the time when the computer was idle while a timer ran (minutes in idleMinutes). */
  idleDetection: true as boolean,
  /** Minutes before a calendar meeting to remind you (0 = no reminder). */
  meetingReminderMinutes: 5,
} as const;

export type Settings = typeof DEFAULT_SETTINGS;
