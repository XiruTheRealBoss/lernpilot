const MARK = 'lernpilot:recarregado';
const PAUSE = 60_000;

/** What the browsers and Vite say when a part of the program does not arrive, for example after a new version went online. */
const lost = (error: unknown) => error instanceof Error
  && /dynamically imported module|importing a module script failed|unable to preload css/i.test(error.message);

/** Loads the page again if that can help. Only once a minute: a part that stays away must not turn into an endless loop. */
export function reloadForLostPart(error: unknown, reload = () => window.location.reload()): boolean {
  if (!lost(error) || navigator.onLine === false) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(MARK)) < PAUSE) return false;
    sessionStorage.setItem(MARK, String(Date.now()));
  } catch { return false; } // nothing would stop the loop
  reload();
  return true;
}
