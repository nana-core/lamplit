import {api} from './api';

export const isRemote = () => typeof location !== 'undefined' && location.protocol === 'https:';

export const isStandalone = () =>
  (navigator as unknown as {standalone?: boolean}).standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export const pushSupported = () => isRemote() && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && typeof Notification !== 'undefined';

export function registerWorker() {
  if (!isRemote() || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'dd-new-build') reloadWhenIdle(); });
  navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => {});
}

export const nothingTyped = () => [...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('textarea, input:not([type]), input[type="text"], input[type="search"]')].every((el) => !el.value.trim());

let waiting = false;
function reloadWhenIdle() {
  if (nothingTyped() && document.visibilityState === 'visible') { location.reload(); return; }
  if (waiting) return;
  waiting = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && nothingTyped()) location.reload(); });
}

function keyBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4);
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function subscribeAndSend(): Promise<void> {
  const info = await api.pushInfo();
  if (!info.available || !info.publicKey) throw new Error('外壳没开通知');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(info.publicKey)}));
  await api.pushSubscribe(sub.toJSON());
}

export async function enablePush(): Promise<'ok' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') return 'denied';
  await subscribeAndSend();
  return 'ok';
}

export function syncPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  subscribeAndSend().catch(() => {});
}
