/**
 * Discord report generator (spec Appendix A1).
 *
 * Reproduces the real messages, e.g.
 *
 *   Ending my day (Worked 30 mins extra today, will adjust on another office day.)
 *
 *   Client Work
 *   (MP) Mingle 🔃 In progress
 *   https://huly.designmonks.co/workbench/designmonks/tracker/FREEL-548
 *
 *   Internal Work
 *   DM & DevM Blog ✅ Done
 *   https://…/BLOG_-653
 *   https://…/DEV_B-52
 *
 *   Blocker: None
 */

export interface ReportCategory {
  id: string;
  name: string;
  order: number;
}

export interface ReportStatus {
  id: string;
  emoji: string;
  /** Empty string = no status shown on the line (e.g. To Do). */
  reportText: string;
}

export interface ReportGroup {
  id: string;
  label: string;
}

export interface ReportProject {
  id: string;
  reportName: string;
  categoryId: string;
  statusId: string;
  groupId: string | null;
  /** Used when the project has no task links for this report. */
  hulyUrl: string | null;
  /** Task links to list under this project, already chosen by the caller (focus tasks or worked-on tasks). */
  taskLinks: string[];
}

export interface ReportInput {
  /** Projects in the order they should appear within their category. */
  projects: readonly ReportProject[];
  categories: readonly ReportCategory[];
  statuses: readonly ReportStatus[];
  groups: readonly ReportGroup[];
  blocker: string;
  /** Merge projects of the same report group that share a status. Default true. */
  mergeGroups?: boolean;
  /**
   * 'discord': bold headings, each project as a quote, status in `code` with the emoji after the word.
   * 'plain': the original plain-text lines, emoji before the word. Default 'plain'.
   */
  style?: ReportStyle;
}

export type ReportStyle = 'discord' | 'plain';

export interface MorningInput extends ReportInput {
  /** Decision R7: include the "Today's Focus" line. Default true. */
  includeFocusLine?: boolean;
}

export interface EveningInput extends ReportInput {
  /** The bracketed note, e.g. from overtimeNote(). */
  headerNote?: string | null;
  /** Optional Revisions section (decision J5: off by default). */
  revisions?: readonly { line: string; links: readonly string[] }[] | null;
}

interface Line {
  name: string;
  statusId: string;
  links: string[];
}

function statusSuffix(statusId: string, statuses: readonly ReportStatus[], style: ReportStyle = 'plain'): string {
  const s = statuses.find((x) => x.id === statusId);
  if (!s || !s.reportText) return '';
  if (style === 'discord') return `\`${[s.reportText, s.emoji].filter(Boolean).join(' ')}\``;
  return [s.emoji, s.reportText].filter(Boolean).join(' ');
}

const bold = (t: string) => `**${t}**`;

function linesFor(projects: readonly ReportProject[], groups: readonly ReportGroup[], merge: boolean): Line[] {
  const out: Line[] = [];
  const mergedAt = new Map<string, number>();
  // Count members per (group, status) so a lone member keeps its own name.
  const bucketSize = new Map<string, number>();
  for (const p of projects) {
    if (!p.groupId) continue;
    const key = `${p.groupId}|${p.statusId}`;
    bucketSize.set(key, (bucketSize.get(key) ?? 0) + 1);
  }
  for (const p of projects) {
    const links = p.taskLinks.length ? [...p.taskLinks] : p.hulyUrl ? [p.hulyUrl] : [];
    const key = p.groupId ? `${p.groupId}|${p.statusId}` : null;
    if (merge && key && (bucketSize.get(key) ?? 0) > 1) {
      const at = mergedAt.get(key);
      if (at !== undefined) {
        const line = out[at]!;
        for (const l of links) if (!line.links.includes(l)) line.links.push(l);
        continue;
      }
      const label = groups.find((g) => g.id === p.groupId)?.label ?? p.reportName;
      mergedAt.set(key, out.length);
      out.push({ name: label, statusId: p.statusId, links });
      continue;
    }
    out.push({ name: p.reportName, statusId: p.statusId, links });
  }
  return out;
}

function body(input: ReportInput): string[] {
  const merge = input.mergeGroups ?? true;
  const style = input.style ?? 'plain';
  const lines: string[] = [];
  const categories = [...input.categories].sort((a, b) => a.order - b.order);
  for (const cat of categories) {
    const projects = input.projects.filter((p) => p.categoryId === cat.id);
    if (!projects.length) continue;
    if (style === 'discord') {
      // **Category**, then each project as its own quote block, a blank line between them.
      lines.push(bold(cat.name));
      for (const l of linesFor(projects, input.groups, merge)) {
        const suffix = statusSuffix(l.statusId, input.statuses, style);
        lines.push(`> ${suffix ? `${l.name} ${suffix}` : l.name}`, ...l.links.map((x) => `> ${x}`), '');
      }
      continue;
    }
    lines.push(cat.name);
    for (const l of linesFor(projects, input.groups, merge)) {
      const suffix = statusSuffix(l.statusId, input.statuses, style);
      lines.push(suffix ? `${l.name} ${suffix}` : l.name);
      lines.push(...l.links);
    }
    lines.push('');
  }
  return lines;
}

function blockerLine(blocker: string, style: ReportStyle = 'plain'): string {
  const b = blocker.trim() || 'None';
  return style === 'discord' ? `${bold('Blocker:')} ${b}` : `Blocker: ${b}`;
}

export function generateMorningReport(input: MorningInput): string {
  const discord = input.style === 'discord';
  const lines = [discord ? bold('Started my day') : 'Started my day', ''];
  if (input.includeFocusLine ?? true) lines.push(discord ? bold("Today's Focus") : "Today's Focus", '');
  lines.push(...body(input));
  lines.push(blockerLine(input.blocker, input.style));
  return lines.join('\n');
}

export function generateEveningReport(input: EveningInput): string {
  const discord = input.style === 'discord';
  const note = input.headerNote?.trim();
  const head = discord ? bold('Ending my day') : 'Ending my day';
  const lines = [note ? `${head} (${note})` : head, ''];
  lines.push(...body(input));
  if (input.revisions && input.revisions.length) {
    lines.push(discord ? bold('Revisions') : 'Revisions');
    for (const r of input.revisions) lines.push(...(discord ? [`> ${r.line}`, ...r.links.map((x) => `> ${x}`), ''] : [r.line, ...r.links]));
    if (!discord) lines.push('');
  }
  lines.push(blockerLine(input.blocker, input.style));
  return lines.join('\n');
}

/** Short status messages for the lunch flow (decision J6). */
export const LUNCH_MESSAGES = {
  start: 'Taking lunch break',
  end: 'Back from lunch!',
} as const;
