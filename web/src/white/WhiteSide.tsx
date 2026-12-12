import {useEffect, useState, type ReactNode} from 'react';
import {canDefaultSize, defaultSize} from '../desktop';
import {SideFace} from '../ui/Avatars';
import type {Pane as PinkPane} from './lines';

const NIGHT_KEY = 'dd-pink-night';

export function useNight(): [boolean, (on: boolean) => void] {
  const [night, setNightState] = useState(() => { try { return localStorage.getItem(NIGHT_KEY) === '1'; } catch { return false; } });
  const setNight = (on: boolean) => {
    setNightState(on);
    try { if (on) localStorage.setItem(NIGHT_KEY, '1'); else localStorage.removeItem(NIGHT_KEY); } catch {  }
  };
  useEffect(() => {
    const root = document.documentElement;
    if (night) root.dataset.night = ''; else delete root.dataset.night;
    return () => { delete root.dataset.night; };
  }, [night]);
  return [night, setNight];
}

const ICONS: Record<string, ReactNode> = {
  '聊天': <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  '主页': <><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>,
  '窗外': <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />,
  '书房': <><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" /></>,
  '记忆': <><path d="M12 3l1.8 5.5L19.5 10l-5.7 1.6L12 17l-1.8-5.4L4.5 10l5.7-1.5z" /><path d="M19 17v4M17 19h4" /></>,
  '德扑': <path d="M12 3C9.5 6.5 5 9 5 12.8a3.6 3.6 0 0 0 6.2 2.5L10 21h4l-1.2-5.7a3.6 3.6 0 0 0 6.2-2.5C19 9 14.5 6.5 12 3z" />,
  '群聊': <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
  '木木': <><path d="m15 12-8.5 8.5a2.1 2.1 0 1 1-3-3L12 9" /><path d="M17.6 15 22 10.6" /><path d="m20.9 11.7-1.3-1.3c-.6-.6-.9-1.4-.9-2.2v-.9L16 4.6A5.6 5.6 0 0 0 12.1 3H9l.9.8A6.2 6.2 0 0 1 12 8.4V10l2 2h2.5l2.3 1.9" /></>,
  '基底': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
  '夜里': <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
  '白天': <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  '原大小': <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />,
};
const Icon = ({name}: {name: string}) => <svg className="wt-i" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;

export type SideItem = {label: string; pane?: PinkPane; href: string};
export const SIDE_TOP: SideItem[] = [
  {label: '聊天', pane: 'chat', href: '/'}, {label: '主页', pane: 'home', href: '/?pane=home'},
  {label: '窗外', pane: 'topics', href: '/?pane=topics'}, {label: '书房', pane: 'study', href: '/?pane=study'},
  {label: '记忆', pane: 'memory', href: '/?pane=memory'}, {label: '德扑', pane: 'poker', href: '/?pane=poker'},
  {label: '群聊', pane: 'group', href: '/?pane=group'},
];
export const SIDE_LOW: SideItem[] = [{label: '木木', pane: 'mumu', href: '/?pane=mumu'}, {label: '基底', href: '/prompts'}];

export function WhiteSide({active, onPane, dot, modelLine, alerts, hidden}: {active: string; onPane?: (p: PinkPane) => void;
  dot: {busy: boolean; online: boolean; calling: boolean}; modelLine: ReactNode; alerts?: Partial<Record<string, boolean>>; hidden?: boolean}) {
  const [night, setNight] = useNight();
  const row = (it: SideItem) => {
    const on = it.label === active;
    const inner = <><Icon name={it.label} /><span>{it.label}</span>{alerts?.[it.label] && <i className="wt-ndot" aria-label="有事" />}</>;
    return onPane && it.pane
      ? <button key={it.label} type="button" className={`wt-row${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => onPane(it.pane!)}>{inner}</button>
      : <a key={it.label} className={`wt-row${on ? ' on' : ''}`} href={it.href} aria-current={on ? 'page' : undefined}>{inner}</a>;
  };
  return (
    <aside className="wt-side" aria-label="菜单" aria-hidden={hidden ? true : undefined}>
      <div className="wt-me">
        <span className={`wt-av${dot.busy ? ' busy' : dot.online ? '' : ' off'}${dot.calling ? ' calling' : ''}`}><SideFace /></span>
        <b>DD</b>
      </div>
      <div className="wt-model">{modelLine}</div>
      <nav className="wt-list">
        {SIDE_TOP.map(row)}
        <div className="wt-gap" />
        {SIDE_LOW.map(row)}
        <button type="button" className="wt-row" onClick={() => setNight(!night)}><Icon name={night ? '白天' : '夜里'} /><span>{night ? '白天' : '夜里'}</span></button>
        {canDefaultSize() && <button type="button" className="wt-row" onClick={defaultSize} title="窗口回到原来的大小（950 × 760）"><Icon name="原大小" /><span>原大小</span></button>}
      </nav>
    </aside>
  );
}
