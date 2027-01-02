import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { crashReport } from '../shared/contracts/crash';

const send = vi.fn(() => Promise.resolve(new Response()));
const bodies = () => (send.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)));
async function fresh(path: string) { vi.resetModules(); window.history.replaceState(null, '', path); return import('./crashReport'); }
beforeEach(() => { send.mockClear(); vi.stubGlobal('fetch', send); });
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

it('reads the places of Chrome, Firefox and Safari, and nothing of the message', async () => {
  const { placesOf } = await fresh('/account');
  expect(placesOf('TypeError: nota 4,5 de ana@example.test\n    at Xe (http://127.0.0.1:5174/assets/index-a1.js:12:345)\n    at http://127.0.0.1:5174/src/modules/account/LocalAccountApp.tsx?t=17:20:7\n    at chrome-extension://abc/x.js:1:2')).toEqual(['index-a1.js:12:345', 'LocalAccountApp.tsx:20:7']);
  expect(placesOf('Xe@http://127.0.0.1:5174/assets/index-a1.js:12:345\n@http://127.0.0.1:5174/assets/b.js:1:2')).toEqual(['index-a1.js:12:345', 'b.js:1:2']);
  expect(placesOf('nota em /assets/ana.js:1:2')).toEqual([]);
  expect(placesOf(undefined)).toEqual([]);
});

it('sends each crash once, as the contract wants it, without message, cookie or address', async () => {
  const { reportCrash } = await fresh('/reset-password?x=1#token_hash=secret');
  const error = new TypeError('ana@example.test');
  reportCrash('render', error); reportCrash('render', error); reportCrash('promise', 'ana@example.test');
  expect(bodies().map(body => crashReport.parse(body))).toMatchObject([{ kind: 'render', area: '/reset-password', name: 'TypeError' }, { kind: 'promise', name: 'Error', places: [] }]);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/ana@|secret/);
  expect((send.mock.calls as unknown as [string, RequestInit][])[0][1].credentials).toBe('omit');
});

it('reports nothing from the demo and stops after five', async () => {
  (await fresh('/demo')).reportCrash('render', new Error());
  expect(send).not.toHaveBeenCalled();
  const { reportCrash } = await fresh('/account');
  for (const name of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) reportCrash('script', Object.assign(new Error(), { name }));
  expect(send).toHaveBeenCalledTimes(5);
});
