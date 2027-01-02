import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { reloadForLostPart } from './lostPart';

const lost = new TypeError('Failed to fetch dynamically imported module: http://127.0.0.1/assets/App-1.js');
const reload = vi.fn();
beforeEach(() => { sessionStorage.clear(); reload.mockReset(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('loads the page again once, and once more only after a while', () => {
  vi.useFakeTimers({ now: new Date(2027, 0, 2) });
  expect(reloadForLostPart(lost, reload)).toBe(true);
  expect(reloadForLostPart(lost, reload)).toBe(false);
  vi.advanceTimersByTime(61_000);
  expect(reloadForLostPart(lost, reload)).toBe(true);
  expect(reload).toHaveBeenCalledTimes(2);
});

it.each(['Importing a module script failed.', 'error loading dynamically imported module: x', 'Unable to preload CSS for /assets/a.css'])('knows the words of the other browsers: %s', message => {
  expect(reloadForLostPart(new TypeError(message), reload)).toBe(true);
});

it('leaves a mistake in the program, a missing connection and a blocked storage alone', () => {
  expect(reloadForLostPart(new TypeError('x is undefined'), reload)).toBe(false);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(reloadForLostPart(lost, reload)).toBe(false);
  online.mockReturnValue(true);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(reloadForLostPart(lost, reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
