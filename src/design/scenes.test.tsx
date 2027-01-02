import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DemoIntro } from './DemoIntro';
import { LandingIntro } from './LandingIntro';
import { lightweight } from './scenes';

vi.mock('./three/OriginalIntro', () => ({ default: () => <p>voando</p> }));

const device = (told: object) => ({ ...told }) as Navigator;
const connection = (told: object | undefined) => Object.defineProperty(navigator, 'connection', { configurable: true, value: told });
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(1))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); connection(undefined); window.history.replaceState(null, '', '/'); });

it('leaves books and computer out where they hurt, and only there', () => {
  expect(lightweight(device({ connection: { saveData: true, effectiveType: '4g' }, deviceMemory: 8 }))).toBe(true);
  expect(lightweight(device({ connection: { effectiveType: '3g' } }))).toBe(true);
  expect(lightweight(device({ deviceMemory: 2 }))).toBe(true);
  expect(lightweight(device({ connection: { effectiveType: '4g' }, deviceMemory: 4 }))).toBe(false);
  expect(lightweight(device({}))).toBe(false); // Safari and Firefox say nothing
});

it.each([['/', LandingIntro], ['/demo', DemoIntro]])('lets the plane fly on %s even on a slow connection that saves data', async (path, Intro) => {
  window.history.replaceState(null, '', path);
  connection({ saveData: true, effectiveType: '2g' });
  render(<Intro />);
  expect(await screen.findByText('voando')).toBeVisible();
});
