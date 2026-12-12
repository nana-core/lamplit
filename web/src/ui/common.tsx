import {useId, useState, type ReactNode} from 'react';

export const NOT_PROVIDED = '未提供';

export const TZ = 'Asia/Shanghai';
export const dayKey = (ms: number) => new Date(ms).toLocaleDateString('en-CA', {timeZone: TZ});
export function time(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return NOT_PROVIDED;
  const d = new Date(ms);
  return d.toLocaleString('zh-CN', {timeZone: TZ, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
}
export const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? '刚刚' : m < 60 ? `${m} 分钟前` : m < 48 * 60 ? `${Math.round(m / 60)} 小时前` : `${Math.round(m / 1440)} 天前`;
};
export function msgTime(ms: number): string {
  if (typeof document === 'undefined' || document.documentElement.dataset.shell !== 'white') return time(ms);
  const o = {timeZone: TZ, hour12: false} as const;
  const hm = new Date(ms).toLocaleTimeString('zh-CN', {...o, hour: '2-digit', minute: '2-digit'});
  const day = (x: number) => new Date(x).toLocaleDateString('sv-SE', {timeZone: TZ});
  if (day(ms) === day(Date.now())) return hm;
  return `${new Date(ms).toLocaleDateString('zh-CN', {timeZone: TZ, month: 'numeric', day: 'numeric'})} ${hm}`;
}

export function LongText({text, limit = 1200, render}: {text: string; limit?: number; render?: (t: string) => ReactNode}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const chars = Array.from(text);
  if (chars.length <= limit) return <>{render ? render(text) : text}</>;
  const shown = open ? text : chars.slice(0, limit).join('');
  return (
    <div className="longtext">
      <div id={id}>{render ? render(shown) : shown}</div>
      {!open && <div className="longtext-fade" aria-hidden="true" />}
      <button type="button" className="link-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? '收起（仅折叠显示，原文未改动）' : `展开全文（共 ${chars.length.toLocaleString('zh-CN')} 字，当前折叠显示前 ${limit} 字）`}
      </button>
    </div>
  );
}

export function Notice({tone = 'info', children, role}: {tone?: 'info' | 'warn' | 'bad' | 'demo'; children: ReactNode; role?: 'alert' | 'status'}) {
  return <div className={`notice notice-${tone}`} role={role}>{children}</div>;
}

export {Face, GhostFace} from './Avatars';
