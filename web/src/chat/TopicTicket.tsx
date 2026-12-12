/// <reference types="vite/client" />
import {useState} from 'react';
import type React from 'react';
import {TZ} from '../ui/common';
import type {TopicCard, TopicDay} from '../types';

interface Art {src: string}
const ART: Art[] = [];

export function at(ms: number | null, date: string): string {
  if (!ms) return '';
  const day = new Date(ms).toLocaleDateString('en-CA', {timeZone: TZ});
  const hm = new Date(ms).toLocaleTimeString('zh-CN', {timeZone: TZ, hour12: false, hour: '2-digit', minute: '2-digit'});
  return day === date ? hm : `${new Date(ms).toLocaleDateString('zh-CN', {timeZone: TZ, month: 'long', day: 'numeric'})} ${hm}`;
}
export const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
export const seen = (c: TopicCard, d: TopicDay) => !c.failed && Boolean(c.said || c.openedAt || c.seed || d.fileOpenedAt);
export const dayLabel = (date: string) => new Date(`${date}T12:00:00+08:00`).toLocaleDateString('zh-CN', {timeZone: TZ, month: 'long', day: 'numeric', weekday: 'short'});

const SLOT_CLASS: Record<TopicCard['slot'], string> = {近: 'near', 远: 'far', 实事: 'now'};
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619); return h >>> 0; };

export function artFor(date: string, n: number): Art | null {
  if (!ART.length) return null;
  const base = hash(date) % ART.length;
  return ART[(base + n * Math.max(1, Math.floor(ART.length / 3))) % ART.length];
}

const tones = new Map<string, Tone>();
interface Tone {bg: string; ink: 'light' | 'dark'}
const FALLBACK: Tone = {bg: 'rgb(214, 206, 202)', ink: 'dark'};
const PLAIN: Tone[] = [{bg: '#EBD3DB', ink: 'dark'}, {bg: '#D9D3EA', ink: 'dark'}, {bg: '#CFE0EA', ink: 'dark'}, {bg: '#E8E1DA', ink: 'dark'}];
const plainFor = (date: string, n: number) => PLAIN[(hash(date) + n) % PLAIN.length];

export function toneOf(img: HTMLImageElement): Tone | null {
  try {
    const w = 24, h = 24, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', {willReadFrequently: true});
    if (!g || !img.naturalWidth) return null;
    g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, Math.round(h * .72), w, h - Math.round(h * .72)).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) { r += px[i]; gr += px[i + 1]; b += px[i + 2]; n++; }
    if (!n) return null;
    r /= n; gr /= n; b /= n;
    const lum = (.2126 * r + .7152 * gr + .0722 * b) / 255;
    return {bg: `rgb(${Math.round(r)}, ${Math.round(gr)}, ${Math.round(b)})`, ink: lum > .58 ? 'dark' : 'light'};
  } catch { return null; }
}

export function Card({c, day, n, pos, onFront, style}: {c: TopicCard; day: TopicDay; n: number; pos: number; onFront: () => void; style?: React.CSSProperties}) {
  const [ownFailed, setOwnFailed] = useState(false);
  const art = artFor(day.date, n);
  const own = c.image && !ownFailed ? `/topic-image/${day.date}-${SLOT_CLASS[c.slot]}` : null;
  const src = own ?? art?.src ?? null;
  const [tone, setTone] = useState<Tone>(() => (src && tones.get(src)) || (src ? FALLBACK : plainFor(day.date, n)));
  const isSeen = seen(c, day);
  const status = c.failed ? '那天没取到' : isSeen ? (c.seed ? '他看过 · 记成了种子' : '他看过') : day.wakeAt ? '他还没看' : '还没给他';
  const where = c.failed ? '' : [c.direction ?? c.source, c.url ? host(c.url) : null].filter(Boolean).join(' · ');
  const front = pos === 0;
  const inner = (
    <>
      <span className="tk-pic" aria-hidden="true">
        {src && <img src={src} alt="" decoding="async"
          onLoad={(e) => { const t = tones.get(src) ?? toneOf(e.currentTarget); if (t) { tones.set(src, t); setTone(t); } }}
          onError={() => own && setOwnFailed(true)} />}
      </span>
      <span className="tk-tags"><b className="tk-slot">{c.slot}</b><i className={`tk-status${!c.failed && !isSeen ? ' unseen' : ''}`}>{status}</i></span>
      <span className="tk-text">
        <span className="tk-title" lang="en">{c.title ?? '没取到'}</span>
        <span className="tk-blurb" lang="en">{c.failed ? (c.why ?? '这一条那天没取到。') : (c.summary ?? '')}</span>
        {where && <span className="tk-addr">{where}{c.url ? ' ↗' : ''}</span>}
      </span>
    </>
  );
  const cls = `tk tk-${SLOT_CLASS[c.slot]}${c.failed ? ' failed' : ''}${front ? ' front' : ' side'} ink-${tone.ink}`;
  const st = {...style, '--tone': tone.bg} as React.CSSProperties;
  const pick = (e: React.MouseEvent) => { if (!front) { e.preventDefault(); onFront(); } };
  return c.url
    ? <a className={cls} style={st} href={c.url} target="_blank" rel="noreferrer noopener" onClick={pick} tabIndex={front ? undefined : -1}
      aria-label={`${c.slot}：${c.title}（${status}）`}>{inner}</a>
    : <article className={cls} style={st} onClick={pick} aria-label={`${c.slot}：${c.title ?? '没取到'}`}>{inner}</article>;
}
