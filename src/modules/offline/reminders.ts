import { t } from '../../i18n';
import { accountClient } from '../account/client';

/** Whose reminders this browser shows. Not shown anywhere; only compared with the account that signs in. */
const OWNER = 'lernpilot:lembretes';
/** Read by the service worker, which knows neither the language nor the account. */
const TEXTS = 'lernpilot-lembretes';

export const canRemind = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = () => navigator.serviceWorker.getRegistration('/');
const markedOwner = () => { try { return localStorage.getItem(OWNER); } catch { return null; } };
const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));

export async function remindsHere(owner: string): Promise<boolean> {
  if (!canRemind() || markedOwner() !== owner || Notification.permission !== 'granted') return false;
  return Boolean(await (await registration())?.pushManager.getSubscription());
}

/** Only after the student pressed the switch: the browser asks for permission itself. */
export async function startReminders(owner: string, publicKey: string): Promise<'on' | 'denied' | 'unavailable'> {
  const worker = await registration();
  if (!worker) return 'unavailable';
  if (await Notification.requestPermission() !== 'granted') return 'denied';
  await (await worker.pushManager.getSubscription())?.unsubscribe(); // it may belong to another key or account
  const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  try {
    await accountClient.saveReminder(subscription.endpoint, Intl.DateTimeFormat().resolvedOptions().timeZone, owner);
    localStorage.setItem(OWNER, owner);
    await (await caches.open(TEXTS)).put('/lembrete.json', new Response(JSON.stringify({ body: t('Você tem algo marcado para amanhã. Abra o Lernpilot para ver.') })));
    return 'on';
  } catch (failure) { await subscription.unsubscribe(); throw failure; }
}

/** Also without internet: the browser then refuses what still arrives, and the server deletes the address when it learns that. */
export async function stopReminders(owner?: string): Promise<void> {
  if (!canRemind() || markedOwner() === null) return;
  try { localStorage.removeItem(OWNER); } catch { /* the subscription ends all the same */ }
  const subscription = await (await registration())?.pushManager.getSubscription();
  await caches.delete(TEXTS);
  if (!subscription) return;
  await subscription.unsubscribe();
  if (owner) await accountClient.dropReminder(subscription.endpoint, owner);
}

/** Somebody else signed in with this browser: it no longer reminds of what the other one has to do. */
export async function remindOnly(owner: string): Promise<void> { if (markedOwner() !== owner) await stopReminders(); }
