import { describe, expect, it } from 'vitest';
import { deviceOf } from '../../server/device.ts';
import { SessionStore } from '../../server/sessions.ts';

const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0';
describe('device of a session', () => {
  it.each([
    [`Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${chrome} Safari/537.36`, 'chrome', 'chromeos'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/131.0.0.0`, 'edge', 'windows'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 OPR/116.0.0.0`, 'opera', 'windows'],
    [`Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`, 'samsung', 'android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'safari', 'ios'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1', 'chrome', 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0', 'firefox', 'macos'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'firefox', 'linux'],
    ['<script>alert(1)</script>', 'other', 'other'],
    [undefined, 'other', 'other'],
  ])('%s', (text, browser, system) => expect(deviceOf(text)).toEqual({ browser, system }));
});

it('lists and ends only sign-ins of the same account that still count', () => {
  let time = 0;
  const store = new SessionStore(() => time);
  const open = (id: string) => {
    const { session } = store.create({ browser: 'chrome', system: 'chromeos' });
    session.provider = { accessToken: '', refreshToken: '', expiresAt: 0, user: { id, email: `${id}@example.test` } };
    return session;
  };
  const idle = open('a');
  time = 20 * 60_000;
  const [here, there, stranger] = [open('a'), open('a'), open('b')];
  store.create(); // somebody who never signed in
  time = 31 * 60_000;
  store.touch(there);
  expect(store.listAccount('a', here).map(item => [item.id, item.current])).toEqual([[there.id, false], [here.id, true]]);
  expect(store.endOthers('a', here, stranger.id)).toEqual([]);
  expect(store.endOthers('a', here, here.id)).toEqual([]);
  expect(store.endOthers('a', here)).toEqual([idle, there]);
  expect([here, there, stranger].map(item => store.isActive(item))).toEqual([true, false, true]);
});
