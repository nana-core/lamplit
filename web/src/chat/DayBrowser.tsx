import {isWhite} from '../theme';
import {type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {api} from '../api';
import {itemLines, type LineCtx} from './ChatView';
import {LegacyMessage} from './LegacyHistory';
import {MarkPicker} from './Marks';
import {dayKey, Notice, TZ} from '../ui/common';
import type {DayCount, DayPage, Item, MarkView, SearchHit, SearchResult, SearchWho} from '../types';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const noon = (day: string) => new Date(`${day}T12:00:00+08:00`);
const sameYear = (day: string) => day.slice(0, 4) === dayKey(Date.now()).slice(0, 4);
export const dayTitle = (day: string) => noon(day).toLocaleDateString('zh-CN', {timeZone: TZ, ...(sameYear(day) ? {} : {year: 'numeric'}), month: 'long', day: 'numeric', weekday: 'short'});

export function months(first: string, last: string): {key: string; y: number; m: number; lead: number; count: number}[] {
  const out = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push({key: `${y}-${String(m).padStart(2, '0')}`, y, m, lead: new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), count: new Date(Date.UTC(y, m, 0)).getUTCDate()});
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

const WHO: [SearchWho, string][] = [['all', '全部'], ['nana', '她说的'], ['dd', 'DD 说的']];
const hitTime = (at: number) => new Date(at).toLocaleString('zh-CN', {timeZone: TZ, ...(sameYear(dayKey(at)) ? {} : {year: 'numeric'}), month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false});

export function marked(text: string, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [text];
  const low = text.toLowerCase(), out: ReactNode[] = [];
  let i = 0;
  while (i < text.length) {
    let at = -1, len = 0;
    for (const w of words) { const j = low.indexOf(w, i); if (j >= 0 && (at < 0 || j < at || (j === at && w.length > len))) { at = j; len = w.length; } }
    if (at < 0) break;
    if (at > i) out.push(text.slice(i, at));
    out.push(<mark key={at}>{text.slice(at, at + len)}</mark>);
    i = at + len;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}

export function DayBrowser({onClose}: {onClose: () => void}) {
  const [days, setDays] = useState<DayCount[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<{day: string; focus: string | null} | null>(null);
  const [lastOpen, setLastOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [who, setWho] = useState<SearchWho>('all');
  const [found, setFound] = useState<SearchResult | null>(null);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim();
  useEffect(() => { api.days().then((r) => setDays(r.days)).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(() => {
    if (!query) { setFound(null); setSearchErr(null); return; }
    let alive = true;
    const t = setTimeout(() => {
      api.search(query, who).then((r) => { if (alive) { setFound(r); setSearchErr(null); } }).catch((e) => { if (alive) setSearchErr((e as Error).message); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [query, who]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || open) return;
      if (q) { setQ(''); input.current?.focus(); } else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, q, onClose]);
  const pick = (day: string, focus: string | null = null) => { setOpen({day, focus}); setLastOpen(day); };
  if (open) return <DayRecords day={open.day} focus={open.focus} onPick={(d) => pick(d)} onBack={() => setOpen(null)} onClose={onClose} />;
  const shown = found && found.q === query && found.who === who ? found : null;
  return (
    <section className="days" aria-label="查找聊天记录">
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="回到聊天">‹</button>
        <h2 className="days-title">{isWhite() ? '找记录' : '查找聊天记录'}</h2>
        <span aria-hidden="true" />
      </header>
      <div className="days-search">
        <label className="days-search-box">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索" aria-label="搜索聊天记录" enterKeyHint="search" />
          {q && <button type="button" className="days-search-clear" onClick={() => { setQ(''); input.current?.focus(); }} aria-label="清空">×</button>}
        </label>
        {query && (
          <div className="days-who" role="group" aria-label="谁说的">
            {WHO.map(([k, label]) => <button key={k} type="button" className={`days-who-btn${who === k ? ' on' : ''}`} aria-pressed={who === k} onClick={() => setWho(k)}>{label}</button>)}
          </div>
        )}
      </div>
      {query ? <Results q={query} result={shown} err={searchErr} onPick={(h) => pick(h.day, h.ref)} /> : (
        <>
          {err && <Notice tone="bad" role="alert">读不到日期：{err}</Notice>}
          {!days && !err && <p className="empty days-empty">读取中…</p>}
          {days && <Calendar days={days} focus={lastOpen} onPick={(d) => pick(d)} />}
        </>
      )}
    </section>
  );
}

function Results({q, result, err, onPick}: {q: string; result: SearchResult | null; err: string | null; onPick: (h: SearchHit) => void}) {
  if (err) return <div className="days-scroll"><Notice tone="bad" role="alert">搜不了：{err}</Notice></div>;
  if (!result) return <div className="days-scroll"><p className="empty days-empty">搜索中…</p></div>;
  if (!result.total) return <div className="days-scroll"><p className="empty days-empty">没有找到「{q}」</p></div>;
  return (
    <div className="days-scroll">
      <p className="days-count">{result.total} 条{result.total > result.hits.length ? `，列了最近的 ${result.hits.length} 条` : ''}</p>
      <ol className="days-hits" aria-label="搜索结果">
        {result.hits.map((h) => (
          <li key={h.ref}>
            <button type="button" className={`days-hit ${h.who}`} onClick={() => onPick(h)}>
              <span className="days-hit-head"><span className="who">{h.who === 'dd' ? 'DD' : '你'}</span><span className="muted">{h.at !== null ? hitTime(h.at) : dayTitle(h.day)}{h.ref.startsWith('legacy:') ? ' · 搬家前' : ''}</span></span>
              <span className="days-hit-text">{marked(h.text, q)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Calendar({days, focus, onPick}: {days: DayCount[]; focus: string | null; onPick: (d: string) => void}) {
  const scroller = useRef<HTMLDivElement>(null);
  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const today = dayKey(Date.now());
  const list = days.length ? months(days[0].day, today) : [];
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const at = focus ? el.querySelector<HTMLElement>(`[data-day="${focus}"]`) : null;
    if (at) { at.scrollIntoView?.({block: 'center'}); at.focus({preventScroll: true}); } else el.scrollTop = el.scrollHeight;
  }, [focus]);
  if (!days.length) return <p className="empty days-empty">还没有记录。</p>;
  return (
    <>
      {!isWhite() && <div className="days-week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>}
      <div className="days-scroll" ref={scroller}><div className="days-months">
        {list.map((mo) => (
          <section key={mo.key} className="days-month" aria-label={`${mo.y}年${mo.m}月`}>
            <h3 className="days-month-title">{mo.y}年{mo.m}月</h3>
            {isWhite() && <div className="days-week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>}
            <div className="days-grid">
              {Array.from({length: mo.lead}, (_, i) => <span key={`l${i}`} />)}
              {Array.from({length: mo.count}, (_, i) => {
                const day = `${mo.key}-${String(i + 1).padStart(2, '0')}`, d = byDay.get(day);
                const cls = `day-cell${d ? (d.talk ? ' talk' : ' quiet') : ''}${day === today ? ' today' : ''}`;
                const label = `${mo.m}月${i + 1}日${d ? (d.talk ? `，${d.talk} 条` : '，只有叫醒') : '，没有记录'}`;
                return (
                  <button key={day} type="button" className={cls} data-day={day} disabled={!d} aria-label={label} title={label} onClick={() => onPick(day)}>
                    <span className="day-num">{i + 1}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div></div>
    </>
  );
}

function DayRecords({day, focus = null, onPick, onBack, onClose}: {day: string; focus?: string | null; onPick: (d: string) => void; onBack: () => void; onClose: () => void}) {
  const [page, setPage] = useState<DayPage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    setErr(null);
    api.day(day).then((p) => { if (alive) setPage(p); }).catch((e) => { if (alive) setErr((e as Error).message); });
    return () => { alive = false; };
  }, [day]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (page?.day !== day || !el) return;
    const at = focus ? el.querySelector<HTMLElement>(focus.startsWith('legacy:') ? `[data-legacy="${focus.slice(7)}"]` : `[data-item="${focus.replace(/["\\]/g, '\\$&')}"]`) : null;
    if (!at) { el.scrollTo?.({top: 0}); return; }
    at.scrollIntoView?.({block: 'center'});
    at.classList.add('hit');
    const t = setTimeout(() => at.classList.remove('hit'), 2400);
    return () => clearTimeout(t);
  }, [page, day, focus]);
  const [marks, setMarks] = useState<MarkView[]>([]);
  const loadMarks = useCallback(() => { api.marks().then((r) => setMarks(r.marks)).catch(() => {}); }, []);
  useEffect(() => { loadMarks(); }, [loadMarks]);
  const marksOf = useMemo(() => { const m = new Map<string, MarkView[]>(); for (const x of marks) m.set(x.item, [...(m.get(x.item) ?? []), x]); return m; }, [marks]);
  const shown = page?.day === day ? page : null;
  const prev = shown?.prev ?? null, next = shown?.next ?? null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' && prev) onPick(prev);
      else if (e.key === 'ArrowRight' && next) onPick(next);
      else if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, onPick, onBack]);
  const ctx: LineCtx = {reveal: focus, busy: false, onRewind: async () => {}, onRetracted: () => {}, marksOf, unmark: (id) => { api.unmark(id).then(loadMarks).catch(() => {}); }};
  const items: Item[] = (shown?.items ?? []).map((it) => (it.kind === 'user' && it.rewindable ? {...it, rewindable: false} : it));
  return (
    <section className="days" aria-label={dayTitle(day)}>
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="回到日历">‹</button>
        <div className="days-nav">
          <button type="button" className="icon-btn" disabled={!prev} onClick={() => prev && onPick(prev)} aria-label="前一天" title={prev ? dayTitle(prev) : '没有更早的了'}>←</button>
          <h2 className="days-title">{dayTitle(day)}</h2>
          <button type="button" className="icon-btn" disabled={!next} onClick={() => next && onPick(next)} aria-label="后一天" title={next ? dayTitle(next) : '没有更晚的了'}>→</button>
        </div>
        <button type="button" className="icon-btn days-close" onClick={onClose} aria-label="回到聊天">×</button>
      </header>
      <div className="days-scroll" ref={scroller}>
        <div className="chat-inner">
          {err && <Notice tone="bad" role="alert">读不到这一天：{err}</Notice>}
          {!shown && !err && <p className="empty">读取中…</p>}
          {shown && !shown.legacy.length && !shown.items.length && <p className="empty">这一天没有记录。</p>}
          {shown && shown.legacy.length > 0 && (
            <ol className="msg-list" aria-label="搬家前的记录">
              {shown.legacy.map((it) => <li key={`legacy:${it.index}`}><LegacyMessage item={it} /></li>)}
            </ol>
          )}
          {items.length > 0 && <ol className="msg-list">{itemLines(items, ctx)}</ol>}
          {shown && (shown.legacy.length > 0 || items.length > 0) && (
            <p className="days-foot">
              {next ? <button type="button" className="link-btn" onClick={() => onPick(next)}>下一天：{dayTitle(next)} →</button> : <span className="muted">这是最新的一天</span>}
            </p>
          )}
        </div>
      </div>
      <MarkPicker root={scroller} onMarked={loadMarks} />
    </section>
  );
}
