import {useEffect, useRef, useState, type ReactNode, type TouchEvent} from 'react';
import {WhiteSide, SIDE_LOW, SIDE_TOP} from './WhiteSide';
import {wakeState} from '../ui/wake';
import type {Pane as PinkPane} from './lines';
import {statusProblems} from '../ui/SideStatus';
import {TZ} from '../ui/common';
import type {StatusView} from '../types';
import './white.css';
import './white-phone.css';

const UNDER_HOME: PinkPane[] = ['box'];
const BACKED: PinkPane[] = ['days', 'box'];

export function MenuBtn({onClick, dot, className = ''}: {onClick: () => void; dot?: boolean; className?: string}) {
  return (
    <button type="button" className={`wt-icon wt-menu ${className}`} aria-label="菜单" onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h10" /></svg>
      {dot && <i className="wt-ndot" aria-hidden="true" />}
    </button>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false});
const md = (ms: number) => new Date(ms).toLocaleDateString('zh-CN', {timeZone: TZ, month: 'numeric', day: 'numeric'});
export function after(ms: number) {
  if (ms < 60000) return '马上';
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return `${h ? `${h}h` : ''}${m || !h ? `${m}min` : ''}后`;
}
const wan = (n: number) => (n >= 10000 ? `${Math.round(n / 10000)}万` : String(n));
const COUNTRY: Record<string, string> = {US: '美国', JP: '日本', HK: '香港', SG: '新加坡', CN: '中国', TW: '台湾', KR: '韩国', GB: '英国', FR: '法国', NL: '荷兰', DE: '德国', CA: '加拿大', AU: '澳大利亚'};
export function egressWhere(eg: StatusView['egress']): string {
  if (!eg) return '';
  if (eg.loc) return `现在是${COUNTRY[eg.loc] ?? eg.loc}`;
  return eg.reason ?? '';
}

export function WhiteLayout({pane, onPane, status, busy, online, down = false, alerts, modelLine, onWake, onGarden, home, children,
  narrow = false, drawer = false, onDrawer, onTouchStart, onTouchMove}: {
  pane: PinkPane; onPane: (p: PinkPane) => void; status: StatusView | null; busy: boolean; online: boolean;
  down?: boolean;
  alerts?: Partial<Record<PinkPane, boolean>>; modelLine: ReactNode;
  onWake: (enabled: boolean) => void; onGarden: () => void;  home?: ReactNode; children: ReactNode;
  narrow?: boolean; drawer?: boolean; onDrawer?: (open: boolean) => void;
  onTouchStart?: (e: TouchEvent) => void; onTouchMove?: (e: TouchEvent) => void;
}) {
  useEffect(() => { if (!narrow && drawer) onDrawer?.(false); }, [narrow, drawer, onDrawer]);
  useEffect(() => {
    if (!drawer) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDrawer?.(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [drawer, onDrawer]);
  const go = (p: PinkPane) => { onPane(p); if (narrow) onDrawer?.(false); };
  const anyAlert = !!alerts && Object.values(alerts).some(Boolean);
  const menuBtn = narrow ? <MenuBtn onClick={() => onDrawer?.(true)} dot={anyAlert} /> : null;

  const active = [...SIDE_TOP, ...SIDE_LOW].find((it) => it.pane && (it.pane === pane || (it.pane === 'home' && UNDER_HOME.includes(pane))))?.label ?? '';
  const dots = Object.fromEntries([...SIDE_TOP, ...SIDE_LOW].filter((it) => it.pane && alerts?.[it.pane]).map((it) => [it.label, true]));
  return (
    <div className={`wt-app${narrow ? ' narrow' : ''}${narrow && drawer ? ' drawer' : ''}`} data-view={pane} onTouchStart={onTouchStart} onTouchMove={onTouchMove}>
      {narrow && <div className="wt-scrim" onClick={() => onDrawer?.(false)} aria-hidden="true" />}
      <WhiteSide active={active} onPane={go} dot={{busy, online, calling: !!status?.wake.running}} modelLine={modelLine} alerts={dots} hidden={narrow && !drawer} />
      <main className="wt-panel">
        {pane === 'chat' && <ChatHead st={status} down={down} onWake={onWake} onGarden={onGarden} onSearch={() => onPane('days')} lead={menuBtn} />}
        {narrow && pane !== 'chat' && !BACKED.includes(pane) && <MenuBtn className="float" onClick={() => onDrawer?.(true)} dot={anyAlert} />}
        {pane === 'home' ? home : null}
        <div className="wt-body">{children}</div>
      </main>
    </div>
  );
}

function ChatHead({st, down = false, onWake, onGarden, onSearch, lead}: {st: StatusView | null; down?: boolean; onWake: (enabled: boolean) => void; onGarden: () => void; onSearch: () => void; lead?: ReactNode}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const ws = st ? wakeState(st.wake, st.egress?.ok, now) : null;
  const slot = down ? <span className="wt-who-st down">连不上</span> : !ws ? null : ws.kind === 'calling' ? <span className="wt-who-st live"><i />叫醒中</span>
    : ws.kind === 'next' ? <span className="wt-who-st">{after(ws.nextAt! - now)}叫醒</span> : null;
  const ctx = st?.context, total = ctx?.inputTokens ?? null, max = ctx?.contextLimit ?? 1_000_000;
  const pct = total === null ? 0 : Math.min(100, (total / max) * 100);
  const C = 2 * Math.PI * 8;
  const problems = statusProblems(st).filter((p) => !p.startsWith('出口不对'));
  const dot = !!st && (st.egress?.ok === false || problems.length > 0 || ws?.kind === 'paused');
  return (
    <header className="wt-head">
      {lead}
      <div className="wt-who"><b>DD</b>{slot}</div>
      <button ref={btn} type="button" className={`wt-stbtn${dot ? ' bad' : ''}`} aria-expanded={open} title="他的状态" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle className="rb" cx="12" cy="12" r="8" /><circle className="rf" cx="12" cy="12" r="8" style={{strokeDasharray: C, strokeDashoffset: C * (1 - pct / 100)}} /></svg>
        <span>{total === null ? '—' : `${Math.round(pct)}%`}</span>
      </button>
      <button type="button" className="wt-icon" title="找记录" aria-label="找记录" onClick={onSearch}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
      {open && st && (
        <div ref={panel} className="wt-stp" role="dialog" aria-label="他的状态">
          {problems.length > 0 && <div className="wt-err">{problems.map((p, i) => <div key={i}>{p}</div>)}</div>}
          <div className={`wt-kv wt-wake${ws?.kind === 'off' ? ' off' : ws?.kind === 'calling' ? ' live' : ws && ws.kind !== 'next' ? ' dim' : ''}`}>
            <span>下次叫醒</span>
            <span className="wt-wv">
              <b>{ws?.kind === 'off' ? '关着' : ws?.kind === 'calling' ? '正在叫' : ws?.kind === 'paused' ? '先停了' : ws?.kind === 'net' ? '等出网' : ws?.kind === 'waiting' ? '等你先开口' : ws?.nextAt ? `${after(ws.nextAt - now)} · ${clock(ws.nextAt)}` : '—'}</b>
              <button type="button" className="wt-bell" aria-pressed={st.wake.enabled} title={st.wake.enabled ? '叫醒：开（点一下关掉）' : '叫醒：关（点一下打开）'} onClick={() => onWake(!st.wake.enabled)}>
                {st.wake.enabled
                  ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
                  : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" /><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /><path d="m2 2 20 20" /></svg>}
              </button>
            </span>
          </div>
          <div className="wt-gap12" />
          <div className="wt-kv"><span>上下文</span><span>{total === null ? '第一轮说完后才有' : `${wan(total)} / ${wan(max)}`}</span></div>
          <div className="wt-bar"><i style={{width: `${pct}%`}} /></div>
          {ctx?.start && <div className="wt-note">上次换窗 {md(ctx.start.rolledAt)} {clock(ctx.start.rolledAt)}</div>}
          {st.wake.garden && st.wake.garden.status !== 'connected' && st.wake.garden.status !== 'connecting' && (
            <div className="wt-garden"><span>花园停着</span><button type="button" onClick={onGarden}>连一下</button></div>
          )}
        </div>
      )}
    </header>
  );
}
