import { useEffect, useRef, useState } from 'react';

/** What opens by a tap unfolds (motion rules in the stylesheet); what is already open when the page arrives does not move. */
export function unfoldOnTap() {
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    const id = target.closest?.('[aria-expanded]')?.getAttribute('aria-controls');
    (id ? document.getElementById(id) : target.closest?.('summary')?.parentElement)?.setAttribute('data-fold', '');
  }, true);
}

/** Once a tapped row has its full height, brings its end above the menu at the bottom. Nothing moves when all of it already shows. */
export const showWhole = (row: Element | null) => requestAnimationFrame(() => {
  void Promise.allSettled((row?.getAnimations?.({ subtree: true }) ?? []).map((animation) => animation.finished)).then(() => {
    if (!row || row.getBoundingClientRect().bottom <= innerHeight - 88) return;
    row.scrollIntoView?.({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'auto' });
  });
});

/** A number that counts to its new value, from wherever it is when that changes again. */
export function CountTo({ value, format }: { value: number | null; format: (value: number | null) => string }) {
  const now = useRef(value);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const from = now.current;
    const set = (next: number | null) => { now.current = next; setShown(next); };
    if (from === value) return;
    if (from === null || value === null || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return set(value);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const left = Math.max(0, 1 - Math.max(0, time - start) / 400);
      set(left ? value + (from - value) * left ** 3 : value);
      if (left) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown)}</>;
}
