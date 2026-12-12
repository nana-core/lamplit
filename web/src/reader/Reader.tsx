import './polyfill';
import {useCallback, useEffect, useRef, useState} from 'react';
import {api, ApiError} from '../api';
import type {ShelfBook} from '../types';
import type {FoliateBook, Relocate, TocItem, View} from '../vendor/foliate-js/view.js';
import {decodeText, makeTxtBook} from './txt';
import {isWhite} from '../theme';

export type FontKey = 'song' | 'kai' | 'hei' | 'book';
export type FlashKey = 'light' | 'full' | 'off';
export interface Settings {size: number; font: FontKey; leading: number; margin: 's' | 'm' | 'l'; flash: FlashKey; frame: boolean; gray: boolean}
export const DEFAULTS: Settings = {size: 19, font: 'song', leading: 1.8, margin: 'm', flash: 'light', frame: true, gray: true};
const FONTS: Record<Exclude<FontKey, 'book'>, string> = {
  song: '"Source Han Serif SC", "Noto Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", "SimSun", serif',
  kai: '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "楷体", serif',
  hei: '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", sans-serif',
};
const FONT_NAMES: Record<FontKey, string> = {song: '宋体', kai: '楷体', hei: '黑体', book: '书本原样'};
const GAPS = {s: '4%', m: '7%', l: '11%'};
const KEY = 'dd-reader-settings';

function loadSettings(): Settings {
  let s: Settings;
  try { s = {...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>)}; } catch { s = DEFAULTS; }
  return isWhite() ? {...s, flash: 'off', frame: false, gray: false} : s;
}
const nightOf = () => isWhite() && document.documentElement.hasAttribute('data-night');
const inkOf = () => (!isWhite() ? '#1c1c1a' : nightOf() ? '#CBC7BE' : '#2B2A27');
function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {  } }

export function bookCss(s: Settings): string {
  const font = s.font === 'book' ? '' : `body, p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6, a, em, strong { font-family: ${FONTS[s.font]} !important; }`;
  return `@namespace epub "http://www.idpf.org/2007/ops";
    html { color-scheme: ${nightOf() ? 'dark' : 'light'}; color: ${inkOf()}; background: transparent !important; font-size: ${s.size}px !important; -webkit-text-size-adjust: none; }
    body { background: transparent !important; font-size: 1rem !important; }
    body *:not(a) { color: inherit !important; background-color: transparent !important; }
    a { color: ${inkOf()} !important; }
    ${font}
    p, li, blockquote, dd, div { line-height: ${s.leading} !important; }
    p, li, blockquote { text-align: justify; hanging-punctuation: allow-end last; widows: 2; orphans: 2; }
    img, svg, image, video { ${s.gray ? 'filter: grayscale(1) contrast(1.06);' : ''} max-width: 100%; }
    pre { white-space: pre-wrap !important; }
    aside[epub|type~="footnote"], aside[epub|type~="endnote"] { display: none; }
    body.dd-txt p { text-indent: 2em; margin: 0 0 0.3em; }
    body.dd-txt h2 { font-size: 1.3em; font-weight: 600; text-align: center; letter-spacing: 0.06em; margin: 2.4em 0 1.8em; line-height: 1.5 !important; }
  `;
}

const firstString = (x: unknown): string => {
  if (!x) return '';
  if (typeof x === 'string') return x;
  if (Array.isArray(x)) return x.map(firstString).filter(Boolean).join('、');
  if (typeof x === 'object') {
    const o = x as Record<string, unknown>;
    if ('name' in o) return firstString(o.name);
    return firstString(Object.values(o)[0]);
  }
  return '';
};
export const bookTitle = (b: FoliateBook) => firstString(b.metadata?.title).trim();
export const bookAuthor = (b: FoliateBook) => firstString(b.metadata?.author).trim();

export async function coverDataUrl(blob: Blob, width = 240): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round((bmp.height / bmp.width) * width);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.78);
  } catch { return null; }
}

export async function openBookFile(blob: Blob, format: string, title: string): Promise<FoliateBook> {
  if (format === 'txt') return makeTxtBook(decodeText(await blob.arrayBuffer()), title) as unknown as FoliateBook;
  const {makeBook} = await import('../vendor/foliate-js/view.js');
  return makeBook(new File([blob], `book.${format}`));
}

interface Loc {fraction: number; chapter: string; page: number; pages: number; tocHref: string | null}
const flatToc = (items: TocItem[] = [], depth = 0): {label: string; href: string; depth: number}[] =>
  items.flatMap((t) => [{label: t.label?.trim() || '（无题）', href: t.href, depth}, ...flatToc(t.subitems ?? [], depth + 1)]);
const clock = () => new Date().toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit', hour12: false});

export function Reader({id}: {id: string | null}) {
  const [shelf, setShelf] = useState<ShelfBook | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [loc, setLoc] = useState<Loc | null>(null);
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<null | 'toc' | 'type'>(null);
  const [toc, setToc] = useState<{label: string; href: string; depth: number}[]>([]);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [flash, setFlash] = useState(0);
  const [time, setTime] = useState(clock);
  const [drag, setDrag] = useState<number | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View | null>(null);
  const pending = useRef<{fraction: number; cfi: string | null; label: string | null} | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelAt = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const flush = useCallback((keepalive = false) => {
    if (!id || !pending.current) return;
    const body = pending.current;
    pending.current = null;
    if (keepalive) {
      void fetch(`/ui/api/books/${id}/progress`, {method: 'POST', keepalive: true, credentials: 'same-origin',
        headers: {'x-dd-ui': '1', 'content-type': 'application/json'}, body: JSON.stringify(body)}).catch(() => {});
    } else void api.bookProgress(id, body).catch(() => { pending.current ??= body; });
  }, [id]);

  useEffect(() => {
    if (!id) { setErr('没说要读哪本书。'); return; }
    let view: View | null = null, book: FoliateBook | null = null, gone = false;
    (async () => {
      const {books} = await api.books();
      const b = books.find((x) => x.id === id);
      if (!b) throw new Error('书架上没有这本书了。');
      setShelf(b);
      document.title = `${b.title} · 书房`;
      const blob = await api.bookFile(id);
      book = await openBookFile(blob, b.format, b.title);
      if (gone) return;
      await import('../vendor/foliate-js/view.js');
      view = document.createElement('foliate-view') as View;
      hostRef.current!.append(view);
      viewRef.current = view;
      await view.open(book);
      const r = view.renderer;
      r.setAttribute('flow', 'paginated');
      r.setAttribute('max-column-count', '1');
      r.setAttribute('max-inline-size', '760px');
      r.setAttribute('margin', '0px');
      r.setAttribute('gap', GAPS[settingsRef.current.margin]);
      r.setStyles(bookCss(settingsRef.current));
      setToc(flatToc(book.toc));
      view.addEventListener('relocate', (e) => {
        const d = (e as CustomEvent<Relocate>).detail;
        const page = r.page, pages = r.pages;
        setLoc({fraction: d.fraction, chapter: d.tocItem?.label?.trim() ?? '', page: Math.max(1, page), pages: Math.max(1, pages - 2), tocHref: d.tocItem?.href ?? null});
        pending.current = {fraction: Math.min(1, Math.max(0, d.fraction)), cfi: d.cfi ?? null, label: d.tocItem?.label?.trim() || null};
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => flush(), 1500);
      });
      if (b.progress?.cfi) await view.init({lastLocation: b.progress.cfi});
      else if (b.progress?.fraction) { await view.init({}); await view.goToFraction(b.progress.fraction); }
      else await view.init({showTextStart: b.format !== 'txt'});
      setReady(true);
      if (!b.cover && book.getCover) {
        const blob2 = await Promise.resolve(book.getCover()).catch(() => null);
        const cover = blob2 ? await coverDataUrl(blob2) : null;
        if (cover) void api.bookMeta(id, {cover}).catch(() => {});
      }
    })().catch((e: unknown) => {
      setErr(e instanceof ApiError ? (e.status === 404 ? '书架上没有这本书了。' : `读不到这本书（${e.code}）。`)
        : (e as Error)?.name === 'UnsupportedTypeError' || /PDF|not supported/i.test(String((e as Error)?.message)) ? '这种格式还打不开。' : (e as Error)?.message || '打开时出错了。');
    });
    return () => { gone = true; flush(true); view?.close(); view?.remove(); book?.destroy?.(); viewRef.current = null; };
  }, [id, flush]);

  useEffect(() => {
    saveSettings(settings);
    const r = viewRef.current?.renderer;
    if (!r) return;
    r.setAttribute('gap', GAPS[settings.margin]);
    r.setStyles(bookCss(settings));
  }, [settings]);

  useEffect(() => { const t = setInterval(() => setTime(clock()), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!isWhite()) return;
    const mo = new MutationObserver(() => viewRef.current?.renderer?.setStyles(bookCss(settingsRef.current)));
    mo.observe(document.documentElement, {attributes: true, attributeFilter: ['data-night']});
    return () => mo.disconnect();
  }, []);
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') flush(true); };
    const hide = () => flush(true);
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', hide);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', hide); };
  }, [flush]);

  const turn = useCallback((dir: 1 | -1) => {
    const v = viewRef.current;
    if (!v) return;
    if (settingsRef.current.flash !== 'off') setFlash((n) => n + 1);
    void (dir > 0 ? v.next() : v.prev());
  }, []);

  const back = useCallback(() => { flush(true); location.assign('/?pane=study'); }, [flush]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, select, textarea')) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); turn(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); turn(-1); }
      else if (e.key === 'Escape') { if (panel) setPanel(null); else if (menu) setMenu(false); else back(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, panel, menu, back]);

  const down = useRef<{x: number; y: number; t: number} | null>(null);
  const onPointerDown = (e: React.PointerEvent) => { down.current = {x: e.clientX, y: e.clientY, t: Date.now()}; };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current; down.current = null;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { setMenu(false); setPanel(null); turn(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    if (menu || panel) { setMenu(false); setPanel(null); return; }
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    if (x < 0.3) turn(-1); else if (x > 0.7) turn(1); else if (!white) setMenu(true);
  };
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
    const now = Date.now();
    if (now - wheelAt.current < 320) return;
    wheelAt.current = now;
    turn((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
  };

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({...s, [k]: v}));
  const white = isWhite();
  const pct = (f: number) => `${Math.floor(f * 1000) / 10}%`;
  const shown = drag ?? loc?.fraction ?? 0;

  if (white) {
    const f = loc?.fraction ?? 0;
    return (
      <div className="rd-root rdw">
        <div className="rdw-top">
          <button type="button" className="rdw-back" onClick={back} aria-label="回书房"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg><span>书房</span></button>
          <div className="rdw-name"><b>{shelf?.title ?? ''}</b><span>{loc?.chapter ?? ''}</span></div>
          <div className="rdw-tools">
            <button type="button" className={panel === 'toc' ? 'on' : ''} onClick={() => setPanel((p) => (p === 'toc' ? null : 'toc'))} title="目录" aria-label="目录">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg></button>
            <button type="button" className={`rdw-aa${panel === 'type' ? ' on' : ''}`} onClick={() => setPanel((p) => (p === 'type' ? null : 'type'))} title="字" aria-label="字">字</button>
          </div>
        </div>
        <div className="rd-page">
          <div className="rd-host" ref={hostRef} />
          {!ready && !err && <p className="rd-msg">正在翻开…</p>}
          {err && <div className="rd-msg"><p>{err}</p><button type="button" className="rd-btn" onClick={back}>回书房</button></div>}
          <div className="rd-tap" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onWheel={onWheel} role="presentation" data-testid="rd-tap" />
        </div>
        <div className="rdw-foot">
          <span className="rdw-line"><i style={{width: `${(f * 100).toFixed(1)}%`}} /></span>
          <span className="rdw-where">{[loc?.chapter, loc ? `${loc.page} / ${loc.pages}` : null].filter(Boolean).join(' · ')}{loc ? `　${pct(f)}` : ''}</span>
        </div>
        {panel === 'toc' && (
          <nav className="rdw-pop rdw-toc" aria-label="目录">
            <h5>目录</h5>
            {!toc.length && <p className="rd-dim">这本书没有目录。</p>}
            {toc.map((t, i) => (
              <button key={`${t.href}-${i}`} type="button" style={{paddingLeft: `${8 + t.depth * 14}px`}} className={t.href === loc?.tocHref ? 'on' : ''}
                onClick={() => { void viewRef.current?.goTo(t.href); setPanel(null); }}>{t.label}</button>
            ))}
          </nav>
        )}
        {panel === 'type' && (
          <div className="rdw-pop rdw-type" aria-label="字">
            <div className="rdw-row"><span>字号</span><div className="rdw-step">
              <button type="button" onClick={() => set('size', Math.max(13, settings.size - 1))} aria-label="小一号">A−</button><b>{settings.size}</b>
              <button type="button" onClick={() => set('size', Math.min(32, settings.size + 1))} aria-label="大一号">A+</button></div></div>
            <div className="rdw-row"><span>字体</span><div className="rdw-seg">
              {(Object.keys(FONT_NAMES) as FontKey[]).map((k) => <button key={k} type="button" className={settings.font === k ? 'on' : ''} onClick={() => set('font', k)}>{FONT_NAMES[k].replace('书本原样', '原样')}</button>)}</div></div>
            <div className="rdw-row"><span>行距</span><div className="rdw-seg">
              {[1.5, 1.8, 2.1].map((l) => <button key={l} type="button" className={settings.leading === l ? 'on' : ''} onClick={() => set('leading', l)}>{l === 1.5 ? '紧' : l === 1.8 ? '中' : '松'}</button>)}</div></div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={`rd-root${settings.frame ? ' framed' : ''}`}>
      <div className="rd-device">
        <div className="rd-screen">
          <header className="rd-status" aria-hidden={menu}>
            <span>{time}</span>
            <span className="rd-status-title">{shelf?.title ?? ''}</span>
            <span>{loc ? pct(loc.fraction) : ''}</span>
          </header>
          <div className="rd-page">
            <div className="rd-host" ref={hostRef} />
            {!ready && !err && <p className="rd-msg">正在翻开…</p>}
            {err && <div className="rd-msg"><p>{err}</p><button type="button" className="rd-btn" onClick={back}>回书房</button></div>}
            <div className="rd-tap" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onWheel={onWheel}
              role="presentation" data-testid="rd-tap" />
          </div>
          <footer className="rd-foot" aria-hidden={menu}>
            <span className="rd-foot-ch">{loc?.chapter ?? ''}</span>
            <span>{loc ? `${loc.page} / ${loc.pages}` : ''}</span>
          </footer>
          {flash > 0 && settings.flash !== 'off' && <div key={flash} className={`rd-flash ${settings.flash}`} aria-hidden="true" />}

          {menu && (
            <>
              <div className="rd-bar rd-top">
                <button type="button" className="rd-icon" onClick={back} aria-label="回书房">‹ 书房</button>
                <span className="rd-top-title">{shelf?.title}{shelf?.author && <small>　{shelf.author}</small>}</span>
                <span />
              </div>
              <div className="rd-bar rd-bottom">
                <div className="rd-progress">
                  <span className="rd-progress-ch">{loc?.chapter}</span>
                  <input type="range" min={0} max={1000} value={Math.round(shown * 1000)} aria-label="进度"
                    onChange={(e) => setDrag(Number(e.target.value) / 1000)}
                    onPointerUp={() => { if (drag !== null) { void viewRef.current?.goToFraction(drag); setDrag(null); } }}
                    onKeyUp={() => { if (drag !== null) { void viewRef.current?.goToFraction(drag); setDrag(null); } }} />
                  <span className="rd-progress-pct">{pct(shown)}</span>
                </div>
                <div className="rd-tabs">
                  <button type="button" className={panel === 'toc' ? 'on' : ''} onClick={() => setPanel((p) => (p === 'toc' ? null : 'toc'))}>目录</button>
                  <button type="button" className={panel === 'type' ? 'on' : ''} onClick={() => setPanel((p) => (p === 'type' ? null : 'type'))}>字</button>
                  <button type="button" onClick={() => { setMenu(false); setPanel(null); }}>接着读</button>
                </div>
              </div>
            </>
          )}
          {menu && panel === 'toc' && (
            <nav className="rd-panel rd-toc" aria-label="目录">
              <h2>目录</h2>
              {!toc.length && <p className="rd-dim">这本书没有目录。</p>}
              <ol>
                {toc.map((t, i) => (
                  <li key={`${t.href}-${i}`} style={{paddingLeft: `${t.depth * 1.2}em`}}>
                    <button type="button" className={t.href === loc?.tocHref ? 'here' : ''}
                      onClick={() => { void viewRef.current?.goTo(t.href); setPanel(null); setMenu(false); if (settings.flash !== 'off') setFlash((n) => n + 1); }}>{t.label}</button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {menu && panel === 'type' && (
            <div className="rd-panel rd-type" aria-label="字">
              <div className="rd-row"><span>字号</span>
                <button type="button" onClick={() => set('size', Math.max(13, settings.size - 1))} aria-label="小一号">A−</button>
                <b>{settings.size}</b>
                <button type="button" onClick={() => set('size', Math.min(32, settings.size + 1))} aria-label="大一号">A+</button>
              </div>
              <div className="rd-row"><span>字体</span>
                {(Object.keys(FONT_NAMES) as FontKey[]).map((f) => <button key={f} type="button" className={settings.font === f ? 'on' : ''} onClick={() => set('font', f)}>{FONT_NAMES[f]}</button>)}
              </div>
              <div className="rd-row"><span>行距</span>
                {[1.5, 1.8, 2.1].map((l) => <button key={l} type="button" className={settings.leading === l ? 'on' : ''} onClick={() => set('leading', l)}>{l === 1.5 ? '紧' : l === 1.8 ? '中' : '松'}</button>)}
              </div>
              <div className="rd-row"><span>页边</span>
                {(['s', 'm', 'l'] as const).map((m) => <button key={m} type="button" className={settings.margin === m ? 'on' : ''} onClick={() => set('margin', m)}>{m === 's' ? '窄' : m === 'm' ? '中' : '宽'}</button>)}
              </div>
              <div className="rd-row"><span>翻页</span>
                {(['light', 'full', 'off'] as const).map((f) => <button key={f} type="button" className={settings.flash === f ? 'on' : ''} onClick={() => set('flash', f)}>{f === 'light' ? '轻闪' : f === 'full' ? '全刷' : '不闪'}</button>)}
              </div>
              <div className="rd-row"><span>样子</span>
                <button type="button" className={settings.frame ? 'on' : ''} onClick={() => set('frame', !settings.frame)}>阅读器外框</button>
                <button type="button" className={settings.gray ? 'on' : ''} onClick={() => set('gray', !settings.gray)}>图片黑白</button>
              </div>
            </div>
          )}
        </div>
        <div className="rd-keys" aria-hidden="true">
          <button type="button" tabIndex={-1} onClick={() => turn(-1)}>‹</button>
          <button type="button" tabIndex={-1} onClick={() => turn(1)}>›</button>
        </div>
      </div>
    </div>
  );
}
