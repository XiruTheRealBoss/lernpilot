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

/** Profiles isolate synthetic development data; this is not authentication. */
export function createProfileStorage(profile: DemoProfileId): StateStorage {
  const keyFor = (name: string) => `${PREFIX}${profile}:${name}`;
  return {
    getItem(name) {
      const key = keyFor(name);
      try {
        const raw = localStorage.getItem(key) ?? fallback.get(key) ?? null;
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
      try { localStorage.setItem(key, value); } catch { unsaved = true; } // the fallback above keeps it for this session
      if (useUnsaved.getState().unsaved !== unsaved) useUnsaved.setState({ unsaved });
    },
    removeItem(name) {
      const key = keyFor(name);
      fallback.delete(key);
      try { localStorage.removeItem(key); } catch { /* No accessible persistent storage. */ }
    },
  };
}

export const profileStorage = createProfileStorage(getDemoProfileId());

/** Every save writes the whole state, so a tab has to pick up what another tab saved or it would write its old copy back. */
export function followOtherTabs(name: string, rehydrate: () => unknown) {
  window.addEventListener('storage', (event) => {
    if (event.key === null) { window.location.reload(); return; } // everything was erased in the other tab
    if (event.key !== `${PREFIX}${getDemoProfileId()}:${name}`) return;
    // Erased in the other tab: start again here too, or the next change would bring the erased data back.
    if (event.newValue === null) window.location.reload();
    else rehydrate();
  });
}

export function clearDemoProfile(profile = getDemoProfileId()) {
  const storage = createProfileStorage(profile);
  storage.removeItem('tasks');
  storage.removeItem('study');
}

/** Known old credentials are removed, never read or migrated into demo profiles. */
export function removeLegacyCredentials() {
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
