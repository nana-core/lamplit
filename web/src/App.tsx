import {lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent} from 'react';
import {api, ApiError} from './api';
import {useShell, errorText} from './useShell';
import {keptHistory} from './snapshot';
import {ChatView} from './chat/ChatView';
import {DayBrowser} from './chat/DayBrowser';
import {Study} from './chat/Study';
import {Box} from './chat/Box';
import {Topics} from './chat/Topics';
import {ContextBlock, GardenLine, MumuCard, ProblemLine, SideFold, WakeCard} from './ui/SideStatus';
import {HomeMumu} from './chat/HomeMumu';
import {Group} from './chat/Group';
import {ModelPicker} from './ui/ModelPicker';
import {PhoneCard} from './ui/PhoneCard';
import {Pair} from './ui/Pair';
import {AvatarsProvider, SideFace, useAvatars} from './ui/Avatars';
import {notifyReply, relogin, useDesktopStatus} from './desktop';
import {useKeyboardInset, useNarrow} from './mobile';
import {isRemote, registerWorker, syncPush} from './push';
import type {SessionInfo} from './types';
import {applyTheme, useTheme} from './theme';
import {WhiteLayout, egressWhere} from './white/WhiteLayout';
import type {Pane as PinkPane} from './white/lines';
import {WhiteHome} from './white/WhiteHome';

const MemoryPane = lazy(() => import('./memory/pane'));
const PokerPane = lazy(() => import('./poker/pane'));

const pageActive = () => typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus();

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [auth, setAuth] = useState<'checking' | 'ok' | 'login' | 'pair'>('checking');
  useEffect(() => {
    registerWorker();
    api.session().then((s) => { setSession(s); setAuth('ok'); if (s.via === 'remote') syncPush(); })
      .catch((e) => setAuth(e instanceof ApiError && e.status === 401 ? (isRemote() ? 'pair' : 'login') : 'ok'));
  }, []);
  if (auth === 'pair') return <Pair onPaired={() => location.reload()} />;
  if (auth === 'login') {
    return <div className="app"><main className="main"><p className="scenario-desc bad" role="alert">没有登录：请从 DD 的窗口打开，或在终端里 <code>npm run login</code> 拿一次性登录链接。</p></main></div>;
  }
  if (auth === 'checking' && !keptHistory()) return <div className="app"><main className="main"><p className="empty">连接中…</p></main></div>;
  return <AvatarsProvider><Shell session={session} /></AvatarsProvider>;
}

function Shell({session}: {session: SessionInfo | null}) {
  const [draft, setDraft] = useState('');
  const sh = useShell(notifyReply, (t) => setDraft((d) => (d.trim() ? `${t}\n${d}` : t)));
  const avatars = useAvatars();
  const via = session?.via ?? (isRemote() ? 'remote' : 'local');
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);
  const [phoneFolded, setPhoneFolded] = useState(true);
  useTheme();
  useKeyboardInset();
  usePresenceReports();
  useEffect(() => { if (sh.authLost && via === 'remote') location.reload(); }, [sh.authLost, via]);
  const swipe = useRef<{x: number; y: number} | null>(null);
  const onTouchStart = (e: TouchEvent) => { const t = e.touches[0]; swipe.current = narrow && !drawer && t.clientX < 24 ? {x: t.clientX, y: t.clientY} : null; };
  const onTouchMove = (e: TouchEvent) => {
    const s0 = swipe.current, t = e.touches[0];
    if (!s0) return;
    const dx = t.clientX - s0.x;
    if (dx > 50 && dx > Math.abs(t.clientY - s0.y) * 1.5) { swipe.current = null; setDrawer(true); }
  };
  const [pane, setPane] = useState<PinkPane>(() => { const q = new URLSearchParams(location.search).get('pane'); return q === 'home' || q === 'study' || q === 'topics' || q === 'days' || q === 'box' || q === 'mumu' || q === 'group' ? q : q === 'memory' || q === 'poker' ? q : q === 'phone' ? 'home' : 'chat'; });
  const [memoryKept, setMemoryKept] = useState(false);
  if (pane === 'memory' && !memoryKept) setMemoryKept(true);
  const browsing = pane === 'days';
  const cameFrom = useRef<PinkPane>('chat');
  const goPane = useCallback((p: PinkPane) => { setPane((old) => { if (p === 'box') cameFrom.current = old === 'home' ? 'home' : 'chat'; return p; }); }, []);
  const closePane = useCallback(() => setPane((p) => (p === 'box' && cameFrom.current === 'home' ? 'home' : 'chat')), []);
  const [mumuFolded, setMumuFolded] = useState(true);
  const [mumuTab, setMumuTab] = useState<'home' | 'out'>('home');
  const st = sh.status;
  const presence = sh.busy ? '正在回复…' : st ? (st.presence.switching ? '正在 rollover…' : '在线') : '连接中…';
  useDesktopStatus(presence, sh.busy);
  const legacy = useCallback((before?: number) => api.legacy(before), []);
  const [selfHealing, setSelfHealing] = useState(false);
  useEffect(() => { if (sh.authLost) setSelfHealing(relogin()); }, [sh.authLost]);
  const egressBlocked = st?.egress?.ok === false;
  const models = session?.models ?? [];
  const control = async (patch: {model?: string; effort?: string}) => {
    try { await sh.setControls(patch); } catch (e) { throw new Error(errorText(e)); }
  };
  const white = true;
  const pink = false;
  useEffect(() => { applyTheme(); }, []);
  useEffect(() => {
    if (!white) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target || a.origin !== location.origin) return;
      const to = a.pathname === '/memory' || a.pathname === '/poker' ? a.pathname.slice(1) : a.pathname === '/' ? new URLSearchParams(a.search).get('pane') : null;
      if (to !== 'memory' && to !== 'poker') return;
      e.preventDefault();
      goPane(to);
      setDrawer(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [white, goPane]);
  const u = st?.context?.usage, tot = u ? (u.uncached ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0) : 0;
  const cacheHit = u && tot ? Math.floor(((u.cacheRead ?? 0) / tot) * 1000) / 10 : null;
  const status = (<>
        <div className="presence">
          <span className={`avatar ${sh.busy ? 'busy' : st ? '' : 'off'}`} title="换头像" style={{cursor: 'pointer'}} onClick={() => avatars.open('dd')}><SideFace /></span>
          <span className="presence-text">
            <span className="presence-st">{presence}</span>
            {st ? <ModelPicker model={st.presence.model} effort={st.presence.effort} models={models} efforts={session?.efforts ?? ['low', 'medium', 'high', 'max']}
              busy={sh.busy} onChange={control} /> : <span className="presence-sub">…</span>}
          </span>
        </div>
        {!pink && <>
          <button type="button" className="side-link" onClick={() => { setPane('days'); setDrawer(false); }}>查找聊天记录</button>
          <button type="button" className="side-link" onClick={() => { setPane('study'); setDrawer(false); }}>书房</button>
          <button type="button" className="side-link" onClick={() => { setPane('topics'); setDrawer(false); }}>窗外</button>
          <button type="button" className="side-link" onClick={() => { setPane('box'); setDrawer(false); }}>小黑盒</button>
          <a className="side-link" href="/poker">德扑</a>
          <a className="side-link" href="/memory">记忆</a>
          <a className="side-link" href="/prompts">基底</a>
        </>}
        <ProblemLine s={st} />
        <ContextBlock ctx={st?.context ?? null} />
        {st && <>
          <WakeCard panel={{wake: st.wake, garden: st.wake.garden}} onSet={(p) => void sh.setWake(p)} onDeleteAlarm={(id) => sh.deleteAlarm(id)} />
          <GardenLine g={st.wake.garden} onReconnect={() => void sh.gardenReconnect()} />
          {!pink && st.mumu && (
            <SideFold label="木木" folded={mumuFolded} onToggle={() => setMumuFolded((f) => !f)} alert={st.mumu.jobs.some((j) => j.status === 'running' || !!j.review)}>
              <MumuCard m={st.mumu} onStop={(id) => sh.mumuStop(id)} onDismiss={(id) => sh.mumuDismiss(id)} />
            </SideFold>
          )}
        </>}
        {!pink && <SideFold label="手机" folded={phoneFolded} onToggle={() => setPhoneFolded((f) => !f)}>
          <PhoneCard via={via} />
        </SideFold>}
  </>);
  const side = (
      <aside className="sidebar" aria-label="DD 的状态">
        <div className="brand"><span className="brand-name">DD</span>
          {narrow && <button type="button" className="icon-btn" onClick={() => setDrawer(false)} aria-label="收起">×</button>}</div>
        {status}
      </aside>
  );
  const views = (<>
        {pane === 'days' && <div className="view"><DayBrowser onClose={closePane} /></div>}
        {pane === 'study' && <div className="view"><Study onClose={closePane} /></div>}
        {pane === 'topics' && <div className="view"><Topics onClose={closePane} /></div>}
        {pane === 'box' && <div className="view"><Box onClose={closePane} /></div>}
        {pane === 'mumu' && <div className="view"><SidePage title="木木" onClose={closePane}>
          {white && <div className="study-tabs" role="tablist" aria-label="木木">
            {([['home', '在家'], ['out', '出门干活']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mumuTab === k} className={mumuTab === k ? 'on' : ''} onClick={() => setMumuTab(k)}>{l}{k === 'out' && st?.mumu?.jobs.some((j) => j.status === 'running' || !!j.review) ? ' ·' : ''}</button>)}
          </div>}
          {(!white || mumuTab === 'home') && <HomeMumu />}
          {(!white || mumuTab === 'out') && <>
            {!white && <p className="mumu-jobs-title">DD 叫出门干活的木木</p>}
            {st?.mumu ? <MumuCard m={st.mumu} limit={30} onStop={(id) => sh.mumuStop(id)} onDismiss={(id) => sh.mumuDismiss(id)} /> : <p className="muted">读取中…</p>}
          </>}
        </SidePage></div>}
        {pane === 'group' && <div className="view"><SidePage title="群聊" onClose={closePane}><Group /></SidePage></div>}
        {white && memoryKept && <div className="view" hidden={pane !== 'memory'}><Suspense fallback={<p className="empty">打开记忆…</p>}><MemoryPane /></Suspense></div>}
        {white && pane === 'poker' && <div className="view"><Suspense fallback={<p className="empty">摆桌子…</p>}><PokerPane /></Suspense></div>}
        <div className="view" hidden={pane !== 'chat'}>
          <ChatView items={sh.items} hasEarlier={sh.hasEarlier} onLoadEarlier={sh.loadEarlier} liveUsers={sh.liveUsers} live={sh.live} busy={sh.busy}
            draft={draft} onDraft={setDraft} onSend={sh.send} onStop={() => void sh.stop()} onRewind={sh.rewind} legacy={sh.loading ? null : legacy}
            lockedReason={white ? (egressBlocked ? egressWhere(st?.egress ?? null) : st?.presence.switching ? '' : null)
              : egressBlocked ? `出口不对（${st?.egress?.reason ?? ''}），先不发` : st?.presence.switching ? '正在 rollover，等一会儿' : null}
            lockTitle={white ? (egressBlocked ? '出口不对' : '正在换窗') : null} quiet={white} cacheHit={white ? cacheHit : null}
            notice={sh.authLost ? (via === 'remote' ? '这台手机的登录失效了，要重新配对。' : selfHealing ? '登录失效了，正在重新登录…' : '登录失效了：在 DD 窗口的托盘里点「重新连接」，或重新打开登录链接。') : sh.notice}
            onClearNotice={sh.clearNotice} error={sh.error} />
        </div>
  </>);
  if (white) {
    return (
      <WhiteLayout pane={pane} onPane={goPane} status={st} busy={sh.busy} online={!!st && sh.reach !== 'down'} down={sh.reach === 'down'}
        narrow={narrow} drawer={drawer} onDrawer={setDrawer} onTouchStart={onTouchStart} onTouchMove={onTouchMove}
        alerts={{mumu: !!st?.mumu?.jobs.some((j) => j.status === 'running' || !!j.review)}}
        modelLine={st ? <ModelPicker model={st.presence.model} effort={st.presence.effort} models={models} efforts={session?.efforts ?? ['low', 'medium', 'high', 'max']} busy={sh.busy} onChange={control} compact /> : null}
        onWake={(enabled) => void sh.setWake({enabled})} onGarden={() => void sh.gardenReconnect()}
        home={<WhiteHome status={st} busy={sh.busy} online={!!st && sh.reach !== 'down'} via={via} onPane={goPane} />}>{views}</WhiteLayout>
    );
  }
  return (
    <div className={`app${narrow ? ' narrow' : ''}`} onTouchStart={onTouchStart} onTouchMove={onTouchMove}>
      {narrow ? drawer && <><div className="side-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />{side}</> : side}
      <main className="main">
        {narrow && (
          <header className="head-narrow">
            <button type="button" className="icon-btn" onClick={() => setDrawer(true)} aria-label="打开侧栏">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></svg>
            </button>
            <button type="button" className="head-who" onClick={() => setDrawer(true)} aria-label={`DD：${presence}`}>
              <span className="head-name">DD</span>
              <span className="head-st"><i className={`dot${sh.busy ? ' busy' : st ? '' : ' off'}`} aria-hidden="true" />{presence}</span>
            </button>
            <span className="head-acts">
              <button type="button" className="icon-btn" onClick={() => setPane((p) => (p === 'topics' ? 'chat' : 'topics'))} aria-label={pane === 'topics' ? '回到聊天' : '窗外'} aria-pressed={pane === 'topics'}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4.5" y="3.5" width="15" height="17" rx="2" /><path d="M12 3.5v17M4.5 12h15" /></svg>
              </button>
              <button type="button" className="icon-btn" onClick={() => setPane((p) => (p === 'study' ? 'chat' : 'study'))} aria-label={pane === 'study' ? '回到聊天' : '书房'} aria-pressed={pane === 'study'}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" /></svg>
              </button>
              <button type="button" className="icon-btn" onClick={() => setPane((p) => (p === 'days' ? 'chat' : 'days'))} aria-label={browsing ? '回到聊天' : '查找聊天记录'} aria-pressed={browsing}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
              </button>
            </span>
          </header>
        )}
        {views}
      </main>
    </div>
  );
}

function usePresenceReports() {
  useEffect(() => {
    const page = crypto.randomUUID();
    let last: boolean | null = null;
    const report = (force = false) => {
      const active = pageActive();
      if (!force && active === last) return;
      last = active;
      api.presence(page, active).catch(() => {});
    };
    const onChange = () => report();
    window.addEventListener('focus', onChange);
    window.addEventListener('blur', onChange);
    document.addEventListener('visibilitychange', onChange);
    window.addEventListener('pagehide', onChange);
    const t = window.setInterval(() => { if (pageActive()) report(true); }, 20000);
    report(true);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', onChange);
      window.removeEventListener('blur', onChange);
      document.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('pagehide', onChange);
    };
  }, []);
}

function SidePage({title, onClose, children}: {title: string; onClose: () => void; children: ReactNode}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <section className="days side-page" aria-label={title}>
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="回去">‹</button>
        <h2 className="days-title">{title}</h2>
        <span aria-hidden="true" />
      </header>
      <div className="side-page-body">{children}</div>
    </section>
  );
}
