import type {WakeView} from '../types';

export type WakeKind = 'off' | 'calling' | 'paused' | 'net' | 'waiting' | 'next';
type WakeLike = Pick<WakeView, 'enabled' | 'running' | 'paused' | 'nextAt' | 'lastOutcome'>;

export function wakeState(w: WakeLike, egressOk: boolean | null | undefined, now = Date.now()): {kind: WakeKind; nextAt?: number} {
  if (!w.enabled) return {kind: 'off'};
  if (w.running) return {kind: 'calling'};
  if (w.paused) return {kind: 'paused'};
  if (w.lastOutcome?.reason === 'EGRESS_BLOCKED' || egressOk === false) return {kind: 'net'};
  if (w.nextAt) return {kind: 'next', nextAt: Math.max(now, w.nextAt)};
  return {kind: 'waiting'};
}
