import { useEffect, useRef, useState } from 'react';

/** Starts a celebration from anywhere: a task finished, or a day ended on target. */
export function celebrate(kind: 'task' | 'day' = 'task') {
  window.dispatchEvent(new CustomEvent('mt:celebrate', { detail: kind }));
}

const COLORS = ['#592DB5', '#7D40FF', '#C3A7FF', '#FF6558', '#F7BB48', '#D8FF84', '#3898EC'];

/**
 * A one-second burst of brand-coloured confetti from the bottom of the screen (bigger for a good day).
 * Off when Settings › Workday › celebrations is off, or when the system asks to reduce motion.
 */
export function Celebration({ enabled }: { enabled: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);
  const on = useRef(enabled);
  on.current = enabled;

  useEffect(() => {
    let frame = 0;
    const run = (e: Event) => {
      if (!on.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const big = (e as CustomEvent<'task' | 'day'>).detail === 'day';
      setActive(true);
      requestAnimationFrame(() => {
        const c = canvas.current;
        const g = c?.getContext('2d');
        if (!c || !g) return;
        const dpr = window.devicePixelRatio || 1;
        c.width = window.innerWidth * dpr;
        c.height = window.innerHeight * dpr;
        g.scale(dpr, dpr);
        const W = window.innerWidth;
        const H = window.innerHeight;
        const n = big ? 160 : 70;
        const parts = Array.from({ length: n }, (_, i) => {
          const fromLeft = i % 2 === 0;
          return {
            x: fromLeft ? W * 0.25 : W * 0.75,
            y: H + 10,
            vx: (Math.random() - 0.5) * 9 + (fromLeft ? 2 : -2),
            vy: -(Math.random() * 12 + (big ? 13 : 10)),
            r: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.3,
            w: Math.random() * 6 + 5,
            h: Math.random() * 4 + 3,
            c: COLORS[i % COLORS.length]!,
          };
        });
        const t0 = performance.now();
        const life = big ? 2200 : 1500;
        const tick = (t: number) => {
          const k = (t - t0) / life;
          g.clearRect(0, 0, W, H);
          for (const p of parts) {
            p.vy += 0.38;
            p.vx *= 0.99;
            p.x += p.vx;
            p.y += p.vy;
            p.r += p.vr;
            g.save();
            g.globalAlpha = Math.max(0, 1 - k * k);
            g.translate(p.x, p.y);
            g.rotate(p.r);
            g.fillStyle = p.c;
            g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            g.restore();
          }
          if (k < 1) frame = requestAnimationFrame(tick);
          else (g.clearRect(0, 0, W, H), setActive(false));
        };
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
      });
    };
    window.addEventListener('mt:celebrate', run);
    return () => {
      window.removeEventListener('mt:celebrate', run);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={canvas} aria-hidden="true" className={`pointer-events-none fixed inset-0 z-[60] h-full w-full ${active ? '' : 'hidden'}`} />;
}
