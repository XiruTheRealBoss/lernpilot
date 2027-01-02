import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LandingIntro } from './LandingIntro';
import { INTRO_SEEN, INTRO_WAIT_MS, lightweight } from './scenes';

vi.mock('./three/OriginalIntro', () => ({ default: () => <p>voando</p> })); // never says that it is ready

const device = (told: object) => ({ ...told }) as Navigator;
const connection = (told: object | undefined) => Object.defineProperty(navigator, 'connection', { configurable: true, value: told });
beforeEach(() => { sessionStorage.clear(); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); connection(undefined); });

it('leaves the 3D scenes out where they hurt, and only there', () => {
  expect(lightweight(device({ connection: { saveData: true, effectiveType: '4g' }, deviceMemory: 8 }))).toBe(true);
  expect(lightweight(device({ connection: { effectiveType: '3g' } }))).toBe(true);
  expect(lightweight(device({ deviceMemory: 2 }))).toBe(true);
  expect(lightweight(device({ connection: { effectiveType: '4g' }, deviceMemory: 4 }))).toBe(false);
  expect(lightweight(device({}))).toBe(false); // Safari and Firefox say nothing
});

it('shows the page at once when the browser saves data', () => {
  connection({ saveData: true });
  const { container } = render(<LandingIntro />);
  expect(container).toBeEmptyDOMElement();
  expect(sessionStorage.getItem(INTRO_SEEN)).toBeNull();
});

it('gives the page free when the plane is not ready in time', async () => {
  vi.useFakeTimers();
  const { container } = render(<LandingIntro />);
  await act(() => vi.advanceTimersByTimeAsync(INTRO_WAIT_MS - 100));
  expect(screen.queryByText('voando') ?? screen.getByRole('button')).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(container).toBeEmptyDOMElement();
});
