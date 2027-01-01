import { useEffect, useRef, useState } from 'react';

/** What opens by a tap unfolds (motion rules in the stylesheet); what is already open when the page arrives does not move. */
export function unfoldOnTap() {
  document.addEventListener('click', (event) => {
    const id = (event.target as Element).closest?.('[aria-expanded]')?.getAttribute('aria-controls');
    if (id) document.getElementById(id)?.setAttribute('data-fold', '');
  }, true);
}

/** Runs once what just opened has its full height, so that the page scrolls to the right place. */
export const afterMotion = (element: Element | null | undefined, then: () => void) => requestAnimationFrame(() => {
  void Promise.allSettled((element?.getAnimations?.({ subtree: true }) ?? []).map((animation) => animation.finished)).then(then);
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
