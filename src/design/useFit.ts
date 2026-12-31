import { useLayoutEffect, useRef } from 'react';

/** Enlarged text makes the menu's labels grow only as far as all of them still fit side by side. The label's font size multiplies by --fit. */
export function useFit() {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = bar.current!; // kept here: on leaving, the menu goes before the last measure
    const labels = [...menu.querySelectorAll('span')];
    const read = () => {
      const { style } = menu;
      style.setProperty('--fit', '1');
      const wide = labels.reduce((sum, label) => sum + label.getBoundingClientRect().width, 0);
      const room = menu.clientWidth - 2 * parseFloat(getComputedStyle(menu).paddingLeft) - 9 * labels.length; // 4px of padding at each side, and 1 to spare
      if (wide > room) style.setProperty('--fit', `${room / wide}`);
    };
    read();
    const watch = new ResizeObserver(read);
    for (const element of [menu, ...labels]) watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return bar;
}
