interface Entry { element: HTMLElement; name: string; around: Element[]; keyboard: boolean; pressed: boolean }

const nameOf = (element: Element) => element.matches('button,a,summary') ? `${element.tagName} ${element.getAttribute('aria-label') ?? element.textContent}` : '';
const usable = (element: HTMLElement) => element.isConnected && !element.matches(':disabled') && element.checkVisibility?.() !== false;

/**
 * A control that disappears or is switched off takes the focus with it: whoever uses the keyboard or a screen reader would start again at the
 * top of the page. The focus then goes back to the same control, to the one that opened what has closed, or to the nearest heading.
 * After a click or a tap nothing moves, and a page that sets the focus itself always wins.
 */
export function keepFocus(root: Document = document) {
  let seen: Entry[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let own = false;
  const lost = () => !root.activeElement || root.activeElement === root.body;

  const goTo = (element: HTMLElement) => { element.focus({ preventScroll: false }); return root.activeElement === element; };
  function recover() {
    const last = seen[seen.length - 1];
    if (!last?.keyboard || !lost()) return;
    if (last.element.isConnected) { if (usable(last.element)) goTo(last.element); return; } // still switched off: wait
    const controls = [...root.querySelectorAll<HTMLElement>('button,a[href],summary')].filter(usable);
    for (const entry of [...seen].reverse()) {
      if (!entry.pressed) continue;
      const again = entry.element.isConnected ? entry.element : entry.name ? controls.find(element => nameOf(element) === entry.name) : undefined;
      if (again && usable(again) && goTo(again)) { seen = seen.slice(-1); return; } // what was opened before is done with
    }
    for (const place of [...last.around.filter(element => element.isConnected), root.body]) {
      const heading = [...place.querySelectorAll<HTMLElement>('h1,h2,h3')].find(usable);
      if (!heading) continue;
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      own = true; // remembered is what was lost: it may come back, as after the session was confirmed
      goTo(heading);
      own = false;
      return;
    }
  }

  root.addEventListener('focusin', event => {
    if (own) return;
    const element = event.target as HTMLElement;
    const around: Element[] = [];
    for (let place = element.parentElement; place && place !== root.body; place = place.parentElement) around.push(place);
    seen = [...seen.slice(-7), { element, name: nameOf(element), around, keyboard: element.matches(':focus-visible'), pressed: false }];
  });
  // Left on purpose: a click beside it, or Tab out of the page.
  root.addEventListener('focusout', () => setTimeout(() => { const last = seen[seen.length - 1]; if (last && lost() && usable(last.element)) seen = []; }));
  root.addEventListener('pointerdown', () => { seen = []; }, true);
  root.addEventListener('click', () => { const last = seen[seen.length - 1]; if (last) last.pressed = true; }, true);
  root.addEventListener('keydown', event => { const last = seen[seen.length - 1]; if (last && event.key === 'Tab') last.pressed = false; }, true);
  new MutationObserver(() => {
    if (!seen.length) return;
    clearTimeout(timer);
    timer = setTimeout(recover, 60); // after the browser and the page have settled
  }).observe(root.body, { subtree: true, childList: true, attributeFilter: ['disabled', 'hidden', 'open'] });
}
