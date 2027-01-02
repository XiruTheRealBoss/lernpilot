import type { SessionDevice } from '../src/shared/contracts/sessions.ts';

// The order matters: Edge, Opera and Samsung also say "Chrome", and Chrome also says "Safari".
const browsers: [RegExp, SessionDevice['browser']][] = [
  [/\bEdg(?:e|A|iOS)?\//, 'edge'], [/\b(?:OPR|Opera|OPiOS)\//, 'opera'], [/\bSamsungBrowser\//, 'samsung'],
  [/\b(?:Firefox|FxiOS)\//, 'firefox'], [/\b(?:Chrome|CriOS|Chromium)\//, 'chrome'], [/\bVersion\/[\d.]+ .*Safari\//, 'safari'],
];
const systems: [RegExp, SessionDevice['system']][] = [
  [/\bCrOS\b/, 'chromeos'], [/\bAndroid\b/, 'android'], [/\b(?:iPhone|iPad|iPod)\b/, 'ios'],
  [/\bWindows\b/, 'windows'], [/\bMac OS X\b|\bMacintosh\b/, 'macos'], [/\bLinux\b/, 'linux'],
];

/** What the student needs to recognise a device. The browser's own text is thrown away here and never stored or logged. */
export function deviceOf(userAgent: string | undefined): SessionDevice {
  const text = (userAgent ?? '').slice(0, 512);
  const find = <T>(list: [RegExp, T][]) => list.find(([pattern]) => pattern.test(text))?.[1];
  return { browser: find(browsers) ?? 'other', system: find(systems) ?? 'other' };
}
