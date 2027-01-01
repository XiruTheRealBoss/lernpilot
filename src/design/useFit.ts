import { useLayoutEffect, useRef } from 'react';

let lit = -1; // the section lit last, kept outside: a new page can bring a new menu

/** On a phone one pill flows from the last section to this one. The styles draw and move it; this says from where and to where. */
function flow(menu: HTMLElement) {
  const last = lit;
  lit = [...menu.children].findIndex((link) => link.hasAttribute('aria-current'));
  if (lit < 0) return void menu.removeAttribute('data-on'); // a page outside the sections
  menu.style.setProperty('--n', `${menu.children.length}`);
  if (last >= 0 && last !== lit && !menu.dataset.on) { // a menu that has just come in starts where the one before it was
    menu.style.setProperty('--on', `${last}`);
    menu.dataset.on = 'last';
    void getComputedStyle(menu, '::before').left;
  }
  menu.dataset.on = lit > last ? 'next' : 'last';
  menu.style.setProperty('--on', `${lit}`);
}

/** Enlarged text makes the menu's labels grow only as far as the longest still fits its column. The label's font size multiplies by --fit. */
export function useFit(current?: string) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = bar.current; // kept here: on leaving, the menu goes before the last measure
    if (!menu) return; // a page without sections
    const labels = [...menu.querySelectorAll('span')];
    const read = () => {
      const { style } = menu;
      style.setProperty('--fit', '1');
      const wide = Math.max(...labels.map((label) => label.getBoundingClientRect().width));
      const room = (menu.clientWidth - 2 * parseFloat(getComputedStyle(menu).paddingLeft)) / labels.length - 6; // 3px free at each side of a label
      if (wide > room) style.setProperty('--fit', `${room / wide}`);
      menu.toggleAttribute('data-tight', wide > room - 10); // the pill is narrower down where the names are
    };
    read();
    const watch = new ResizeObserver(() => requestAnimationFrame(read));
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
