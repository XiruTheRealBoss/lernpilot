import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountClient } from '../account/client';
import { ReminderCard } from './ReminderCard';
import { remindOnly, stopReminders } from './reminders';

const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const endpoint = 'https://fcm.googleapis.com/fcm/send/abcdef0123456789';
let current: { endpoint: string; unsubscribe: () => Promise<boolean> } | null;
let answer: NotificationPermission;
const permission = { permission: 'default' as NotificationPermission, requestPermission: vi.fn() };
const kept = new Map<string, string>();

beforeEach(() => {
  localStorage.clear(); kept.clear(); current = null; answer = 'granted'; permission.permission = 'default';
  permission.requestPermission = vi.fn(async () => { permission.permission = answer; return answer; });
  const pushManager = { getSubscription: async () => current, subscribe: async () => { current = { endpoint, unsubscribe: async () => { current = null; return true; } }; return current; } };
  vi.stubGlobal('Notification', permission); vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('caches', { open: async () => ({ put: async (path: string, text: Response) => { kept.set(path, await text.text()); } }), delete: async () => { kept.clear(); return true; } });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => ({ pushManager }) } });
  vi.spyOn(accountClient, 'reminderKey').mockResolvedValue('B'.repeat(87));
  vi.spyOn(accountClient, 'saveReminder').mockResolvedValue();
  vi.spyOn(accountClient, 'dropReminder').mockResolvedValue();
});
afterEach(() => { vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'serviceWorker'); });

const show = () => { render(<ReminderCard owner={a} onError={vi.fn()} />); return screen.findByRole('checkbox', { name: 'Lembrar neste aparelho, na véspera às 18h' }); };

it('asks only after the switch is pressed, keeps a text without content, and stops again', async () => {
  const box = await show();
  expect(box).not.toBeChecked(); expect(permission.requestPermission).not.toHaveBeenCalled();
  fireEvent.click(box);
  expect(await screen.findByText('Pronto. Este aparelho lembra você na véspera.')).toBeInTheDocument();
  expect(accountClient.saveReminder).toHaveBeenCalledExactlyOnceWith(endpoint, Intl.DateTimeFormat().resolvedOptions().timeZone, a);
  expect(kept.get('/lembrete.json')).toBe('{"body":"Você tem algo marcado para amanhã. Abra o Lernpilot para ver."}');
  fireEvent.click(box);
  await waitFor(() => expect(box).not.toBeChecked());
  expect(current).toBeNull(); expect(kept.size).toBe(0);
  expect(accountClient.dropReminder).toHaveBeenCalledExactlyOnceWith(endpoint, a);
});

it('sends nothing when the browser says no', async () => {
  answer = 'denied';
  fireEvent.click(await show());
  expect(await screen.findByText(/O navegador não permite avisos/)).toBeInTheDocument();
  expect(accountClient.saveReminder).not.toHaveBeenCalled();
});

it('leaves no subscription behind when the server does not take it', async () => {
  vi.mocked(accountClient.saveReminder).mockRejectedValue(new Error('x'));
  const box = await show(); fireEvent.click(box);
  await waitFor(() => expect(box).toBeEnabled());
  expect(box).not.toBeChecked(); expect(current).toBeNull();
});

it('shows no switch where the server has no key', async () => {
  vi.mocked(accountClient.reminderKey).mockResolvedValue(null);
  const { container } = render(<ReminderCard owner={a} onError={vi.fn()} />);
  await waitFor(() => expect(accountClient.reminderKey).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

it('ends with the account: on signing out and when somebody else signs in', async () => {
  fireEvent.click(await show()); await screen.findByText(/^Pronto/);
  await remindOnly(a); expect(current).not.toBeNull();
  await remindOnly(b); expect(current).toBeNull();
  await stopReminders(a); expect(accountClient.dropReminder).not.toHaveBeenCalled(); // nothing left to end
});
