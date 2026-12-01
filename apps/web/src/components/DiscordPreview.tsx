import type { ReactNode } from 'react';

/** Inline Discord markdown: **bold**, `code`, and links. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/\S+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const key = `${keyBase}-${i++}`;
    if (t.startsWith('**')) out.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={key} className="rounded-[4px] bg-[var(--mt-sunken)] px-1 py-px font-mono text-[12.5px]">{t.slice(1, -1)}</code>);
    else
      out.push(
        <span key={key} className="break-all text-[var(--mt-viz-1)]">
          {t}
        </span>,
      );
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Roughly how the message looks once pasted into Discord: bold, quotes with a bar, `code`, links.
 * It is a preview only; the text above is what gets copied.
 */
export function DiscordPreview({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let quote: string[] = [];
  const flush = (key: string) => {
    if (!quote.length) return;
    blocks.push(
      <div key={key} className="my-0.5 border-l-4 border-[var(--mt-border)] pl-3">
        {quote.map((q, j) => (
          <div key={j}>{q ? inline(q, `${key}-${j}`) : ' '}</div>
        ))}
      </div>,
    );
    quote = [];
  };
  lines.forEach((l, i) => {
    if (l.startsWith('> ') || l === '>') {
      quote.push(l.slice(2));
      return;
    }
    flush(`q${i}`);
    blocks.push(<div key={i}>{l ? inline(l, `l${i}`) : ' '}</div>);
  });
  flush('q-end');
  return (
    <div aria-label="Discord preview" className="rounded-field border border-line bg-surface px-4 py-3 text-[14px] leading-[1.45] text-text">
      {blocks}
    </div>
  );
}
