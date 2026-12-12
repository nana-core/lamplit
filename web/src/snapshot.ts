import {isRemote} from './push';
import type {HistoryPage, StatusView} from './types';

const HISTORY = 'dd-snap-history';
const STATUS = 'dd-snap-status';
const MAX_CHARS = 2_000_000;

const memo = new Map<string, unknown>();
function read<T>(key: string): T | null {
  if (!isRemote()) return null;
  if (memo.has(key)) return memo.get(key) as T | null;
  let v: T | null = null;
  try { const s = localStorage.getItem(key); v = s ? JSON.parse(s) as T : null; } catch { v = null; }
  memo.set(key, v);
  return v;
}
function write(key: string, v: unknown) {
  if (!isRemote()) return;
  try {
    memo.delete(key);
    const s = JSON.stringify(v);
    if (s.length > MAX_CHARS) localStorage.removeItem(key); else localStorage.setItem(key, s);
  } catch {  }
}

export function keptHistory(): HistoryPage | null {
  const p = read<HistoryPage>(HISTORY);
  return p && Array.isArray(p.items) && typeof p.start === 'number' ? p : null;
}
export const keptStatus = (): StatusView | null => {
  const s = read<StatusView>(STATUS);
  return s && typeof s === 'object' && s.presence ? s : null;
};
export const keepHistory = (p: HistoryPage) => write(HISTORY, p);
export const keepStatus = (s: StatusView) => write(STATUS, s);
