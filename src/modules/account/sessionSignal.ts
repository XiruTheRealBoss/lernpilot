// Cross-tab session invalidation signal for the local account surface.
// Carries only the kind of change: no user id, token, session data or private content.
// A received signal is never proof of authentication; receivers must lock and re-check with the server.

export type SessionSignalKind = 'signed-out' | 'changed';

export interface SessionSignal {
  publish(kind: SessionSignalKind): void;
  close(): void;
}

interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

export interface SessionSignalEnvironment {
  createChannel?: (() => ChannelLike) | null;
  storage?: () => Storage;
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  nonce?: () => string;
}

export const SESSION_CHANNEL = 'lernpilot-session';
// Storage fallback keys hold only a changing random value; the key name is the only meaning.
export const SESSION_STORAGE_KEYS: Readonly<Record<SessionSignalKind, string>> = {
  'signed-out': 'lp-tab-sync-out',
  changed: 'lp-tab-sync-change',
};
const MESSAGE_TYPE = 'lp-session-invalidated';

function defaultEnvironment(): Required<SessionSignalEnvironment> {
  return {
    createChannel: typeof BroadcastChannel === 'function' ? () => new BroadcastChannel(SESSION_CHANNEL) : null,
    storage: () => window.localStorage,
    target: window,
    nonce: () => (typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random()).slice(2)),
  };
}

function kindFromMessage(data: unknown): SessionSignalKind | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  if (Object.keys(record).length !== 2 || record.type !== MESSAGE_TYPE) return null;
  return record.kind === 'signed-out' || record.kind === 'changed' ? record.kind : null;
}

export function openSessionSignal(onInvalidate: (kind: SessionSignalKind) => void, overrides: SessionSignalEnvironment = {}): SessionSignal {
  const env = { ...defaultEnvironment(), ...overrides };
  let channel: ChannelLike | null = null;
  try { channel = env.createChannel ? env.createChannel() : null; } catch { channel = null; }
  let closed = false;
  const onMessage = (event: MessageEvent) => {
    const kind = kindFromMessage(event.data);
    if (!closed && kind) onInvalidate(kind);
  };
  const onStorage = (event: StorageEvent) => {
    if (closed || event.newValue === null) return;
    let area: Storage | undefined;
    try { area = env.storage(); } catch { return; }
    if (event.storageArea !== null && event.storageArea !== area) return;
    const kind = (Object.keys(SESSION_STORAGE_KEYS) as SessionSignalKind[]).find(name => SESSION_STORAGE_KEYS[name] === event.key);
    if (kind) onInvalidate(kind);
  };
  channel?.addEventListener('message', onMessage);
  env.target.addEventListener('storage', onStorage as EventListener);
  return {
    publish(kind) {
      if (closed) return;
      if (channel) {
        try { channel.postMessage({ type: MESSAGE_TYPE, kind }); return; } catch { /* fall back to storage */ }
      }
      try { env.storage().setItem(SESSION_STORAGE_KEYS[kind], env.nonce()); } catch { /* no cross-tab transport available */ }
    },
    close() {
      if (closed) return;
      closed = true;
      channel?.removeEventListener('message', onMessage);
      try { channel?.close(); } catch { /* already closed */ }
      env.target.removeEventListener('storage', onStorage as EventListener);
    },
  };
}
