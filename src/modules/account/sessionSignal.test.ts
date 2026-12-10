import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSessionSignal, SESSION_STORAGE_KEYS, type SessionSignal } from './sessionSignal';

class FakeChannel {
  static all: FakeChannel[] = [];
  listeners = new Set<(event: MessageEvent) => void>();
  closed = false;
  sent: unknown[] = [];
  constructor() { FakeChannel.all.push(this); }
  postMessage(message: unknown) {
    this.sent.push(message);
    for (const other of FakeChannel.all) if (other !== this && !other.closed) other.listeners.forEach(l => l(new MessageEvent('message', { data: message })));
  }
  addEventListener(_: 'message', l: (event: MessageEvent) => void) { this.listeners.add(l); }
  removeEventListener(_: 'message', l: (event: MessageEvent) => void) { this.listeners.delete(l); }
  close() { this.closed = true; }
}

const opened: SessionSignal[] = [];
const open = (...args: Parameters<typeof openSessionSignal>) => { const s = openSessionSignal(...args); opened.push(s); return s; };
afterEach(() => { opened.splice(0).forEach(s => s.close()); FakeChannel.all = []; localStorage.clear(); });

describe('cross-tab session signal', () => {
  it('delivers only the kind of change to other tabs, never to the sender', () => {
    const first = vi.fn(); const second = vi.fn();
    const a = open(first, { createChannel: () => new FakeChannel() });
    open(second, { createChannel: () => new FakeChannel() });
    a.publish('signed-out');
    expect(second).toHaveBeenCalledExactlyOnceWith('signed-out');
    expect(first).not.toHaveBeenCalled();
    const [message] = FakeChannel.all[0].sent;
    expect(message).toEqual({ type: 'lp-session-invalidated', kind: 'signed-out' });
    expect(Object.keys(message as object)).toEqual(['type', 'kind']);
  });

  it('ignores malformed or extended messages', () => {
    const received = vi.fn();
    open(received, { createChannel: () => new FakeChannel() });
    const sender = new FakeChannel();
    for (const data of [null, 'signed-out', { type: 'lp-session-invalidated', kind: 'other' },
      { type: 'lp-session-invalidated', kind: 'changed', userId: 'x' }, { type: 'x', kind: 'changed' }]) sender.postMessage(data);
    expect(received).not.toHaveBeenCalled();
  });

  it('does not echo received signals', () => {
    const channels: FakeChannel[] = [];
    const make = () => { const c = new FakeChannel(); channels.push(c); return c; };
    const received = vi.fn();
    const a = open(() => undefined, { createChannel: make });
    open(received, { createChannel: make });
    a.publish('changed');
    expect(received).toHaveBeenCalledOnce();
    expect(channels[1].sent).toHaveLength(0);
  });

  it('falls back to a meaningless storage value when BroadcastChannel is unavailable', () => {
    const values = ['n-1', 'n-2'];
    const s = open(() => undefined, { createChannel: null, nonce: () => values.shift()! });
    s.publish('changed');
    expect(localStorage.getItem(SESSION_STORAGE_KEYS.changed)).toBe('n-1');
    s.publish('changed');
    expect(localStorage.getItem(SESSION_STORAGE_KEYS.changed)).toBe('n-2');
    expect(Object.keys(localStorage).every(key => !/token|auth|supabase|session/i.test(key))).toBe(true);
  });

  it('falls back to storage when creating or using the channel fails', () => {
    const s = open(() => undefined, { createChannel: () => { throw new Error('blocked'); }, nonce: () => 'n' });
    s.publish('signed-out');
    expect(localStorage.getItem(SESSION_STORAGE_KEYS['signed-out'])).toBe('n');
  });

  it('receives storage events from other tabs as the fallback transport', () => {
    const received = vi.fn();
    open(received, { createChannel: null });
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS['signed-out'], newValue: 'x', storageArea: localStorage }));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS.changed, newValue: 'y', storageArea: localStorage }));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS.changed, newValue: null, storageArea: localStorage }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated', newValue: 'z', storageArea: localStorage }));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS.changed, newValue: 'w', storageArea: sessionStorage }));
    expect(received.mock.calls).toEqual([['signed-out'], ['changed']]);
  });

  it('removes listeners and closes the channel', () => {
    const received = vi.fn();
    const remove = vi.spyOn(window, 'removeEventListener');
    const s = openSessionSignal(received, { createChannel: () => new FakeChannel() });
    const channel = FakeChannel.all[0];
    s.close();
    expect(channel.closed).toBe(true);
    expect(channel.listeners.size).toBe(0);
    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS.changed, newValue: 'v', storageArea: localStorage }));
    s.publish('changed');
    expect(received).not.toHaveBeenCalled();
    expect(channel.sent).toHaveLength(0);
  });
});
