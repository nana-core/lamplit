import {useEffect, useState} from 'react';

export const NARROW = '(max-width: 760px)';

const mq = (q: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);

export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => mq(NARROW)?.matches ?? false);
  useEffect(() => {
    const m = mq(NARROW);
    if (!m) return;
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function keyboardInset({innerHeight, viewportHeight, viewportOffsetTop, inputFocused}: {innerHeight: number; viewportHeight: number; viewportOffsetTop: number; inputFocused: boolean}): number {
  if (!inputFocused) return 0;
  const inset = innerHeight - viewportHeight - viewportOffsetTop;
  return inset > 0 ? Math.round(inset) : 0;
}

const focusedInput = () => {
  const el = document.activeElement;
  return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'file'));
};

export function useKeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const apply = () => {
      const kb = keyboardInset({innerHeight: window.innerHeight, viewportHeight: vv.height, viewportOffsetTop: vv.offsetTop, inputFocused: focusedInput()});
      root.style.setProperty('--kb', `${kb}px`);
    };
    const timers: number[] = [];
    const settle = () => { timers.splice(0).forEach((t) => window.clearTimeout(t)); timers.push(window.setTimeout(apply, 50), window.setTimeout(apply, 300), window.setTimeout(apply, 700)); };
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    document.addEventListener('focusin', apply);
    document.addEventListener('focusout', settle);
    window.addEventListener('focus', settle);
    apply();
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
      document.removeEventListener('focusin', apply);
      document.removeEventListener('focusout', settle);
      window.removeEventListener('focus', settle);
      root.style.removeProperty('--kb');
    };
  }, []);
}
