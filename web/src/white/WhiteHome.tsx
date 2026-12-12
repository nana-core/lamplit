import {useEffect, useRef, useState} from 'react';
import {api} from '../api';
import {PhoneCard} from '../ui/PhoneCard';
import {SideFace, useAvatars} from '../ui/Avatars';
import {boxLine, phoneLine} from './lines';
import type {BoxView, DevicesView, HisBook, StatusView} from '../types';
import type {Pane as PinkPane} from './lines';
import {TZ} from '../ui/common';
import {wakeState, type WakeKind} from '../ui/wake';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('zh-CN', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false});
const I = {
  book: <><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.4" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M11 18h2" /></>,
};
const Icon = ({k}: {k: keyof typeof I}) => <svg className="wh-i" viewBox="0 0 24 24" aria-hidden="true">{I[k]}</svg>;

const SAY: Record<Exclude<WakeKind, 'next'>, string> = {off: '叫醒关着', calling: '正在叫醒', paused: '叫醒先停了', net: '叫醒等出网', waiting: '叫醒等你先开口'};
export function wakeLine(st: StatusView | null, busy: boolean) {
  if (!st) return '连不上';
  const p = st.presence;
  const s = p.switching ? '在换窗' : busy || p.busy ? '在回你' : '醒着';
  const ws = wakeState(st.wake, st.egress?.ok);
  return `${s} · ${ws.kind === 'next' ? `下次叫醒 ${hhmm(ws.nextAt!)}` : SAY[ws.kind]}`;
}
export function lastSaid(st: StatusView | null) {
  const h = (st?.wake.history ?? []).filter((x) => x.outcome === 'spoke' && x.text);
  return h.length ? h[h.length - 1] : null;
}

export function WhiteHome({status, busy, online, via, onPane}: {status: StatusView | null; busy: boolean; online: boolean; via: 'local' | 'remote'; onPane: (p: PinkPane) => void}) {
  const {open} = useAvatars();
  const [book, setBook] = useState<HisBook | null>(null);
  const [box, setBox] = useState<BoxView | null>(null);
  const [devices, setDevices] = useState<DevicesView | null>(null);
  const [phone, setPhone] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.study().then((v) => setBook(v.his.books.filter((b) => b.lastAt).sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0))[0] ?? null), () => {});
    api.box().then(setBox, () => {});
    api.devices().then(setDevices, () => {});
  }, []);
  useEffect(() => {
    if (!phone) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPhone(false); };
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setPhone(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); api.devices().then(setDevices, () => {}); };
  }, [phone]);
  const said = lastSaid(status);
  return (
    <div className="wh">
      <div className="wh-hero">
        <button type="button" className={`wh-face${online ? '' : ' off'}${status?.wake.running ? ' calling' : ''}`} title="换头像" onClick={() => open('dd')}><SideFace /></button>
        <h1>DD</h1>
        <div className="wh-st">{wakeLine(status, busy)}</div>
        {said && <><p className="wh-say">{said.text}</p><div className="wh-t">{hhmm(said.at)}</div></>}
        <button type="button" className="wh-go" onClick={() => onPane('chat')}>去找他</button>
      </div>
      <div className="wh-row">
        {book && (
          <button type="button" className="wh-card" onClick={() => onPane('study')}>
            <Icon k="book" /><span><b>{book.title}</b><small>他在读{book.percent !== null ? ` · ${book.percent}%` : ''}</small></span>
          </button>
        )}
        <button type="button" className="wh-card" onClick={() => onPane('box')}>
          <Icon k="lock" /><span><b>小黑盒</b><small>{boxLine(box)}</small></span>
        </button>
        <div className="wh-cw" ref={wrap}>
          {phone && <div className="wh-pop" role="dialog" aria-label="手机"><PhoneCard via={via} /></div>}
          <button type="button" className="wh-card" aria-expanded={phone} onClick={() => setPhone((p) => !p)}>
            <Icon k="phone" /><span><b>手机</b><small>{phoneLine(devices, via)}</small></span>
          </button>
        </div>
      </div>
    </div>
  );
}
