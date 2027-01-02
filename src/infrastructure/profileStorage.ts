import { create } from 'zustand';
import type { StateStorage } from 'zustand/middleware';
import { getDemoProfileId, type DemoProfileId } from './runtime';
import { validStoredState } from './storageValidation';

const PREFIX = 'lernpilot:demo:v1:';
const fallback = new Map<string, string>();
const LEGACY_SECRETS = ['lernpilot_access_token', 'lernpilot_token_expiry', 'lernpilot_user_profile', 'lyr_sess'];
const LEGACY_DATA = ['lernpilot_cache', 'lernpilot_state', 'lernpilot_study', 'lyr_manuais', 'lyr_goal'];

/** True while the browser refuses to keep changes (full or blocked storage): they live only until the page reloads. */
export const useUnsaved = create(() => ({ unsaved: false }));

/** A browser that reopens its tabs gives their storage back too. So the demo ends when its page was closed for more than
 * two minutes. A reload is quicker, and a tab the browser itself put to sleep says so. */
const SEEN = 'lernpilot:demo:seen';
/** Says whether there was something to drop. */
export function dropLeftDemo(asleep = (globalThis.document as { wasDiscarded?: boolean } | undefined)?.wasDiscarded): boolean {
  try {
    const seen = sessionStorage.getItem(SEEN);
    if (seen === null || Date.now() - Number(seen) <= (asleep ? 30 : 2) * 60_000) return false;
    const left = Object.keys(sessionStorage).filter(key => key.startsWith(PREFIX));
    for (const key of left) sessionStorage.removeItem(key);
    return left.length > 0;
  } catch { return false; /* Storage can be unavailable. */ }
}
const markSeen = () => { try { sessionStorage.setItem(SEEN, String(Date.now())); } catch { /* Storage can be unavailable. */ } };
dropLeftDemo();
markSeen();
if (typeof window !== 'undefined') {
  window.setInterval(markSeen, 30_000);
  window.addEventListener('pagehide', markSeen);
  // "Back" can bring the whole page as it was, with what was typed still on the screen.
  window.addEventListener('pageshow', event => { if (event.persisted && dropLeftDemo(false)) window.location.reload(); });
}

/** Only for this tab: what someone types in the demo must not wait for the next person at this computer.
 * Profiles isolate synthetic development data; this is not authentication. */
export function createProfileStorage(profile: DemoProfileId): StateStorage {
  const keyFor = (name: string) => `${PREFIX}${profile}:${name}`;
  return {
    getItem(name) {
      const key = keyFor(name);
      try {
        const raw = sessionStorage.getItem(key) ?? fallback.get(key) ?? null;
        if (raw === null) return null;
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !('state' in parsed) || !validStoredState(name, parsed.state)) return null;
        return raw;
      } catch { return fallback.get(key) ?? null; }
    },
    setItem(name, value) {
      const key = keyFor(name);
      fallback.set(key, value);
      let unsaved = false;
      try { sessionStorage.setItem(key, value); } catch { unsaved = true; } // the fallback above keeps it for this session
      if (useUnsaved.getState().unsaved !== unsaved) useUnsaved.setState({ unsaved });
    },
    removeItem(name) {
      const key = keyFor(name);
      fallback.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* No accessible persistent storage. */ }
    },
  };
}

export const profileStorage = createProfileStorage(getDemoProfileId());

export function clearDemoProfile(profile = getDemoProfileId()) {
  const storage = createProfileStorage(profile);
  storage.removeItem('tasks');
  storage.removeItem('study');
  storage.removeItem('alex');
}

/** Known old credentials are removed, never read or migrated into demo profiles. So is what older versions kept of the demo. */
export function removeLegacyCredentials() {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
  for (const key of LEGACY_SECRETS) {
    try { localStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
    try { sessionStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
  }
}

export function removeLegacyData() {
  removeLegacyCredentials();
  for (const key of LEGACY_DATA) {
    try { localStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
    try { sessionStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
  }
}
