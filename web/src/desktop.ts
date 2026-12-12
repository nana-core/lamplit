import {useEffect} from 'react';

interface DesktopBridge {
  platform: string;
  notify: (title: string, body: string) => void;
  setStatus: (s: {presence: string; busy: boolean}) => void;
  relogin?: () => void;
  defaultSize?: () => void;
}
const bridge = (): DesktopBridge | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as {ddDesktop?: DesktopBridge}).ddDesktop;

export function useDesktopStatus(presence: string, busy: boolean) {
  useEffect(() => { bridge()?.setStatus({presence, busy}); }, [presence, busy]);
}

export function notifyReply(text: string, origin: string | null) {
  if (origin === 'wake') return;
  if (typeof document !== 'undefined' && (document.hidden || !document.hasFocus())) bridge()?.notify('DD', text.replace(/\s+/g, ' ').slice(0, 140));
}

export function relogin(): boolean {
  const b = bridge();
  if (b?.relogin) { b.relogin(); return true; }
  return false;
}

export const canDefaultSize = (): boolean => !!bridge()?.defaultSize;
export function defaultSize() { bridge()?.defaultSize?.(); }
