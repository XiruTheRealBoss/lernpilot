import { useLayoutEffect, useRef } from 'react';

let lit = -1; // the section lit last, kept outside: a new page can bring a new menu

/** On a phone the pill flows from the last section to this one like a gel: the edge in front arrives first, the one behind catches up. */
function flow(menu: HTMLElement) {
  const links = [...menu.children] as HTMLElement[];
  const from = links[lit];
  lit = links.findIndex((link) => link.hasAttribute('aria-current'));
  const to = links[lit];
  if (!from || !to || from === to || !to.animate || !matchMedia('(max-width: 639px) and (prefers-reduced-motion: no-preference)').matches) return;
  const left = from.offsetLeft - to.offsetLeft;
  const right = to.offsetWidth - from.offsetWidth - left;
  const move = (edge: 'left' | 'right', px: number, front: boolean) =>
    to.animate({ [edge]: [`${px}px`, '0px'] }, { duration: front ? 240 : 320, easing: 'cubic-bezier(.2, .8, .2, 1)', pseudoElement: '::before' });
  move('left', left, left > 0);
  move('right', right, left < 0);
}

/** Enlarged text makes the menu's labels grow only as far as the longest still fits its column. The label's font size multiplies by --fit. */
export function useFit(current?: string) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = bar.current!; // kept here: on leaving, the menu goes before the last measure
    const labels = [...menu.querySelectorAll('span')];
    const read = () => {
      const { style } = menu;
      style.setProperty('--fit', '1');
      const wide = Math.max(...labels.map((label) => label.getBoundingClientRect().width));
      const room = (menu.clientWidth - 2 * parseFloat(getComputedStyle(menu).paddingLeft)) / labels.length - 6; // 3px free at each side of a label
      if (wide > room) style.setProperty('--fit', `${room / wide}`);
    };
    read();
    const watch = new ResizeObserver(read);
    for (const element of [menu, ...labels]) watch.observe(element);
    const top = (event: Event) => { // the open section, tapped again, goes back to its top
      if (!(event.target as Element).closest('[aria-current]')) return;
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    menu.addEventListener('click', top);
    return () => { watch.disconnect(); menu.removeEventListener('click', top); };
  }, []);
  useLayoutEffect(() => {
    if (bar.current) flow(bar.current);
  }, [current]);
  return bar;
}
