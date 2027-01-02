import { describe, expect, it } from 'vitest';
import { clearDemoProfile, createProfileStorage, dropLeftDemo, removeLegacyCredentials } from './profileStorage';
import { getDemoProfileId } from './runtime';

describe('synthetic profile boundaries', () => {
  it('never shares notes or study state between profiles', () => {
    const a = createProfileStorage('demo-a');
    const b = createProfileStorage('demo-b');
    a.setItem('tasks', JSON.stringify({ state: { notes: { example: 'Only A' } } }));
    b.setItem('tasks', JSON.stringify({ state: { notes: { example: 'Only B' } } }));
    expect(a.getItem('tasks')).toContain('Only A');
    expect(b.getItem('tasks')).toContain('Only B');
    localStorage.setItem('unrelated-application', 'keep');
    a.setItem('alex', JSON.stringify({ state: { enabled: false, corrections: { n1: 'info' } } }));
    expect(a.getItem('alex')).toContain('n1');
    clearDemoProfile('demo-a');
    expect(a.getItem('alex')).toBeNull();
    expect(a.getItem('tasks')).toBeNull();
    expect(b.getItem('tasks')).toContain('Only B');
    expect(localStorage.getItem('unrelated-application')).toBe('keep');
  });
  it('does not import unscoped legacy data and rejects corrupt storage', () => {
    localStorage.setItem('lernpilot_state', JSON.stringify({ notes: 'old' }));
    sessionStorage.setItem('lernpilot:demo:v1:demo-a:study', '{bad json');
    expect(createProfileStorage('demo-a').getItem('study')).toBeNull();
  });
  it('removes only known old credentials', () => {
    localStorage.setItem('lernpilot_access_token', 'synthetic-old-token');
    sessionStorage.setItem('lyr_sess', 'synthetic-old-session');
    localStorage.setItem('unrelated', 'keep');
    removeLegacyCredentials();
    expect(localStorage.getItem('lernpilot_access_token')).toBeNull();
    expect(sessionStorage.getItem('lyr_sess')).toBeNull();
    expect(localStorage.getItem('unrelated')).toBe('keep');
  });
  it('throws the demo away when its page was closed for more than two minutes', () => {
    const storage = createProfileStorage('demo-a');
    const key = 'lernpilot:demo:v1:demo-a:study';
    const left = (minutes: number) => sessionStorage.setItem('lernpilot:demo:seen', String(Date.now() - minutes * 60_000));
    storage.setItem('study', JSON.stringify({ state: {} }));
    left(1); dropLeftDemo(false);
    left(20); dropLeftDemo(true); // put to sleep by the browser
    expect(sessionStorage.getItem(key)).not.toBeNull();
    dropLeftDemo(false);
    expect(sessionStorage.getItem(key)).toBeNull();
  });
  it('keeps the demo in this tab and removes what older versions left for the next person', () => {
    createProfileStorage('demo-a').setItem('study', JSON.stringify({ state: {} }));
    expect(JSON.stringify(localStorage)).not.toContain('lernpilot:demo');
    localStorage.setItem('lernpilot:demo:v1:demo-b:tasks', 'old');
    localStorage.setItem('unrelated', 'keep');
    removeLegacyCredentials();
    expect([localStorage.getItem('lernpilot:demo:v1:demo-b:tasks'), localStorage.getItem('unrelated')]).toEqual([null, 'keep']);
  });
  it('uses an allowlist for profiles', () => {
    expect(getDemoProfileId('?demo&profile=demo-b')).toBe('demo-b');
    expect(getDemoProfileId('?profile=real-user')).toBe('demo-a');
  });
  it.each([
    ['tasks', { filters: null }],
    ['alex', { enabled: 'yes', corrections: {} }],
    ['alex', { enabled: true, corrections: { a: 'hidden' } }],
    ['tasks', { completedIds: 'wrong' }],
    ['study', { tests: 'wrong' }],
    ['study', { tests: [{ id: 'invalid', date: '2026-02-31', topics: [] }] }],
    ['study', { teacherStyles: { Demo: { notes: 4 } } }],
  ])('rejects structurally invalid %s state', (name, state) => {
    sessionStorage.setItem(`lernpilot:demo:v1:demo-a:${name}`, JSON.stringify({ state }));
    expect(createProfileStorage('demo-a').getItem(name as string)).toBeNull();
  });
});
