import {ago} from '../ui/common';
import type {BoxView, DevicesView, MumuView} from '../types';

export type Pane = 'home' | 'chat' | 'days' | 'study' | 'topics' | 'box' | 'mumu' | 'group' | 'memory' | 'poker';

export function phoneLine(d: DevicesView | null, via: 'local' | 'remote') {
  if (!d) return '…';
  if (via === 'remote') return d.devices.find((x) => x.id === d.current)?.name ?? '这台';
  if (!d.remote) return '通道没开';
  const last = [...d.devices].sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];
  return last ? `${last.name} · ${ago(last.lastSeenAt)}` : '还没连过';
}
export function mumuLine(m: MumuView | null | undefined) {
  if (!m) return '…';
  const running = m.jobs.filter((j) => j.status === 'running').length, review = m.jobs.filter((j) => !!j.review).length;
  return running ? `在做 ${running} 件` : review ? `${review} 件等你看` : m.jobs.length ? '没有在做的' : '他还没叫过';
}
export function boxLine(b: BoxView | null) {
  if (!b) return '…';
  const given = b.items.filter((i) => !i.locked).length;
  return b.items.length ? `${b.items.length} 条 · 给你的 ${given}` : '还是空的';
}
