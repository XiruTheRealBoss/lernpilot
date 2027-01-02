import { crashAreas, type CrashReport } from '../shared/contracts/crash';

/** File, line and column of the app's own code in a stack. Lines of the message are skipped, whatever they look like. */
export function placesOf(stack: unknown): string[] {
  if (typeof stack !== 'string') return [];
  return stack.split('\n').filter(line => /^\s+at |^[^\s@]*@https?:/.test(line)) // Chrome, and Firefox or Safari
    .flatMap(line => /\/(?:assets|src)\/(?:[\w.-]+\/)*([\w.-]{1,80}\.(?:js|ts|tsx))(?:\?[\w=.-]*)?:(\d{1,7}):(\d{1,7})\)?$/.exec(line.trim())?.slice(1).join(':') ?? [])
    .slice(0, 5);
}

const MAX_PER_PAGE = 5;
const sent = new Set<string>();

export function reportCrash(kind: CrashReport['kind'], error: unknown): void {
  const area = crashAreas.find(path => path === (window.location.pathname.replace(/\/$/, '') || '/'));
  const name = error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error';
  if (!area) return;
  const body = JSON.stringify({ kind, area, name, places: placesOf(error instanceof Error ? error.stack : undefined) } satisfies CrashReport);
  if (sent.has(body) || sent.size >= MAX_PER_PAGE) return;
  sent.add(body);
  // Without cookies: nobody has to know whose page it was. If it fails there is nothing more to do.
  void fetch('/api/v1/crashes', { method: 'POST', credentials: 'omit', keepalive: true, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body }).catch(() => undefined);
}

export function watchCrashes(): void {
  window.addEventListener('error', event => { if (event.error) reportCrash('script', event.error); });
  window.addEventListener('unhandledrejection', event => reportCrash('promise', event.reason));
}
