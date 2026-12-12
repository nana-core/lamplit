import {useCallback, useEffect, useState} from 'react';
import {api} from '../api';
import {dayKey, Notice, TZ} from '../ui/common';
import {Shelf} from './Shelf';
import {isWhite} from '../theme';
import type {HerBook, HerNote, HisBook, HisReading, StudyView} from '../types';

function when(ms: number | null, withTime = false): string {
  if (!ms) return '';
  const sameYear = dayKey(ms).slice(0, 4) === dayKey(Date.now()).slice(0, 4);
  const day = new Date(ms).toLocaleDateString('zh-CN', {timeZone: TZ, ...(sameYear ? {} : {year: 'numeric'}), month: 'long', day: 'numeric'});
  return withTime ? `${day} ${new Date(ms).toLocaleTimeString('zh-CN', {timeZone: TZ, hour12: false, hour: '2-digit', minute: '2-digit'})}` : day;
}
const minutes = (s: number | null) => (!s ? null : s < 3600 ? `${Math.max(1, Math.round(s / 60))} 分钟` : `${Math.floor(s / 3600)} 小时${Math.round((s % 3600) / 60) ? ` ${Math.round((s % 3600) / 60)} 分钟` : ''}`);
const chars = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(n % 10000 ? 1 : 0)} 万` : String(n));

export function Study({onClose}: {onClose: () => void}) {
  const [view, setView] = useState<StudyView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [side, setSide] = useState<'hers' | 'his'>('hers');
  const [tab, setTab] = useState<'shelf' | 'reading'>(() => (new URLSearchParams(location.search).get('study') === 'reading' ? 'reading' : 'shelf'));
  const load = useCallback((refresh = false) => {
    api.study(refresh).then((v) => { setView(v); setErr(null); }).catch((e) => setErr((e as Error).message));
  }, []);
  useEffect(() => { load(); }, [load]);
  const refreshing = !!view?.hers.refreshing;
  useEffect(() => {
    if (!refreshing) return;
    const t = setTimeout(() => load(), 2500);
    return () => clearTimeout(t);
  }, [refreshing, view, load]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (isWhite()) return <WhiteStudy view={view} err={err} />;
  return (
    <section className="days study" aria-label="书房">
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="回到聊天">‹</button>
        <h2 className="days-title">书房</h2>
        <span aria-hidden="true" />
      </header>
      <div className="study-top-tabs" role="tablist" aria-label="书房">
        <button type="button" role="tab" aria-selected={tab === 'shelf'} className={tab === 'shelf' ? 'on' : ''} onClick={() => setTab('shelf')}>书架</button>
        <button type="button" role="tab" aria-selected={tab === 'reading'} className={tab === 'reading' ? 'on' : ''} onClick={() => setTab('reading')}>在读</button>
      </div>
      {tab === 'shelf' && <div className="days-scroll"><Shelf /></div>}
      {tab === 'reading' && <>
      <div className="study-tabs" role="tablist" aria-label="谁的书">
        <button type="button" role="tab" aria-selected={side === 'hers'} className={side === 'hers' ? 'on' : ''} onClick={() => setSide('hers')}>我在读</button>
        <button type="button" role="tab" aria-selected={side === 'his'} className={side === 'his' ? 'on' : ''} onClick={() => setSide('his')}>他在读</button>
      </div>
      <div className="days-scroll">
        {err && <Notice tone="bad" role="alert">读不到书房：{err}</Notice>}
        {!view && !err && <p className="empty days-empty">读取中…</p>}
        {view && (
          <div className={`study-cols show-${side}`}>
            <Hers hers={view.hers} onRefresh={() => load(true)} />
            <His books={view.his.books} />
          </div>
        )}
      </div>
      </>}
    </section>
  );
}

function Hers({hers, onRefresh}: {hers: StudyView['hers']; onRefresh: () => void}) {
  return (
    <section className="study-side hers" aria-label="我在读">
      <h3 className="study-side-title">我在读<span className="study-src">微信读书</span></h3>
      <p className="study-meta">
        {hers.refreshing ? '正在从微信读书拉…' : hers.fetchedAt ? `${when(hers.fetchedAt, true)} 拉的` : hers.configured ? '还没拉过' : ''}
        {hers.configured && !hers.refreshing && <button type="button" className="link-btn" onClick={onRefresh}>再拉一次</button>}
      </p>
      {!hers.configured && <p className="empty">还没接上微信读书。</p>}
      {hers.error && <Notice tone="warn">这次没拉到（{hers.error}），下面是上一次的。</Notice>}
      {hers.upgrade && <Notice tone="warn">微信读书说 Skill 要升级：{hers.upgrade}</Notice>}
      {hers.configured && !hers.refreshing && !hers.books.length && !hers.error && <p className="empty">微信读书里还没有在读的书。</p>}
      <ol className="study-books">{hers.books.map((b) => <li key={b.bookId}><HerCard book={b} /></li>)}</ol>
    </section>
  );
}

function Progress({percent, label}: {percent: number | null; label: string}) {
  return (
    <div className="study-progress" role="img" aria-label={label}>
      <span style={{width: `${Math.max(0, Math.min(100, percent ?? 0))}%`}} />
    </div>
  );
}

function HerCard({book}: {book: HerBook}) {
  const [open, setOpen] = useState(false);
  const notes = book.thoughts.length + book.highlights.length;
  const facts = [book.finished ? '读完了' : book.percent !== null ? `${book.percent}%` : null, book.chapter !== null && !book.finished ? `第 ${book.chapter} 章` : null,
    minutes(book.readingSeconds) && `读了 ${minutes(book.readingSeconds)}`, book.lastAt && `最后 ${when(book.lastAt)}`].filter(Boolean).join(' · ');
  const counts = [book.thoughts.length && `${book.thoughts.length} 条想法`, book.highlights.length && `${book.highlights.length} 处划线`].filter(Boolean).join('，');
  return (
    <article className={`study-book${open ? ' open' : ''}`}>
      <button type="button" className="study-book-head" onClick={() => notes && setOpen((o) => !o)} aria-expanded={notes ? open : undefined} disabled={!notes}>
        <span className="study-book-title">{book.title}{book.author && <span className="study-author">{book.author}</span>}</span>
        <Progress percent={book.finished ? 100 : book.percent} label={facts} />
        <span className="study-facts">{facts}</span>
        {counts && <span className="study-count">{counts}{open ? '' : ' ›'}</span>}
      </button>
      {open && (
        <div className="study-notes">
          {book.thoughts.length > 0 && <h4 className="study-notes-title">想法</h4>}
          {book.thoughts.map((t) => <Thought key={t.id} note={t} />)}
          {book.highlights.length > 0 && <h4 className="study-notes-title">划线</h4>}
          {book.highlights.map((h) => (
            <p key={h.id} className="study-hl">「{h.text}」<span className="study-when">{[h.chapter, when(h.at)].filter(Boolean).join(' · ')}</span></p>
          ))}
        </div>
      )}
    </article>
  );
}

function Thought({note}: {note: HerNote}) {
  return (
    <div className="study-thought">
      {note.quote && <blockquote className="study-quote">{note.quote}</blockquote>}
      <p className="study-text">{note.text}</p>
      <span className="study-when">{[note.chapter, when(note.at)].filter(Boolean).join(' · ')}</span>
    </div>
  );
}

function His({books}: {books: HisBook[]}) {
  return (
    <section className="study-side his" aria-label="他在读">
      <h3 className="study-side-title">他在读<span className="study-src">他的书房</span></h3>
      {!books.length && <p className="empty">他的书房里还没有书。</p>}
      <ol className="study-books">{books.map((b) => <li key={b.id}><HisCard book={b} /></li>)}</ol>
    </section>
  );
}

function HisCard({book}: {book: HisBook}) {
  const [open, setOpen] = useState(false);
  const n = book.readings.length;
  const facts = [book.percent === null ? (n ? null : '还没读') : book.percent >= 100 ? '读完了' : `${book.percent}%`,
    book.position !== null && book.length ? `${chars(book.position)} / ${chars(book.length)} 字` : null, book.lastAt && `最后 ${when(book.lastAt)}`].filter(Boolean).join(' · ');
  return (
    <article className={`study-book${open ? ' open' : ''}`}>
      <button type="button" className="study-book-head" onClick={() => n && setOpen((o) => !o)} aria-expanded={n ? open : undefined} disabled={!n}>
        <span className="study-book-title">{book.title}{book.author && <span className="study-author">{book.author}</span>}</span>
        <Progress percent={book.percent} label={facts || book.title} />
        <span className="study-facts">{facts}</span>
        {n > 0 && <span className="study-count">读了 {n} 次{open ? '' : ' ›'}</span>}
      </button>
      {open && <ol className="study-notes study-readings">{book.readings.map((r) => <li key={r.id}><Reading r={r} /></li>)}</ol>}
    </article>
  );
}

function Reading({r}: {r: HisReading}) {
  const [open, setOpen] = useState(false);
  const span = r.from !== null && r.to !== null ? `${chars(r.from)}–${chars(r.to)} 字` : null;
  return (
    <div className="study-reading">
      <span className="study-when">{[when(r.at, true), span].filter(Boolean).join(' · ')}</span>
      {r.text
        ? <button type="button" className={`study-text study-said${open ? ' open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? r.text : r.text.replace(/\s*\n+\s*/g, ' ')}</button>
        : <p className="study-text muted">（这次没写什么）</p>}
    </div>
  );
}

function WhiteStudy({view, err}: {view: StudyView | null; err: string | null}) {
  const [open, setOpen] = useState<string | null>(null);
  const book = view?.his.books.find((b) => b.id === open) ?? null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <section className="days study wstudy" aria-label="书房">
      <header className="days-head"><h2 className="days-title">书房</h2><span aria-hidden="true" /></header>
      <div className="days-scroll">
        <Shelf title="我的书" />
        <section className="wshelf" aria-label="他的书">
          <h3 className="shelf-name"><b>他的书</b>{view && <span>{view.his.books.length} 本</span>}</h3>
          {err && <Notice tone="bad" role="alert">读不到他的书：{err}</Notice>}
          {!view && !err && <p className="empty">读取中…</p>}
          {view && !view.his.books.length && <p className="empty">他的书房里还没有书。</p>}
          <ol className="shelf-grid">
            {view?.his.books.map((b) => {
              const f = b.percent === null ? 0 : Math.min(100, b.percent);
              const state = b.percent === null ? (b.readings.length ? '读过' : '还没读') : b.percent >= 100 ? '读完了' : `${Math.max(1, Math.round(b.percent))}%`;
              return (
                <li key={b.id} className="shelf-item">
                  <button type="button" className="shelf-open his" onClick={() => setOpen(b.id)} aria-label={`他读《${b.title}》写的`} disabled={!b.readings.length}>
                    <span className="shelf-cover shelf-plain" aria-hidden="true"><span className="shelf-plain-title">{b.title}</span>{b.author && <span className="shelf-plain-author">{b.author}</span>}</span>
                    <span className="shelf-bar"><span style={{width: `${f}%`}} /></span>
                  </button>
                  <div className="shelf-info"><span className="shelf-title">{b.title}</span><span className="shelf-sub">{state}{b.author ? ` · ${b.author}` : ''}</span></div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      {book && <HisLetter book={book} onClose={() => setOpen(null)} />}
    </section>
  );
}

function HisLetter({book, onClose}: {book: HisBook; onClose: () => void}) {
  const said = book.readings.filter((r) => r.text.trim()).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const main = said[0] ?? null;
  const rest = said.slice(1);
  const span = (r: HisReading) => (r.from !== null && r.to !== null ? `${chars(r.from)}–${chars(r.to)} 字` : null);
  return (
    <div className="wsheet" role="dialog" aria-label={`他读《${book.title}》`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <article className="wletter">
        <button type="button" className="wletter-x" onClick={onClose} aria-label="关上">×</button>
        <h3>《{book.title}》</h3>
        <p className="wletter-meta">{[book.percent !== null && book.percent >= 100 ? '读完了' : book.percent !== null ? `读到 ${book.percent}%` : null,
          book.position !== null && book.length ? `${chars(book.position)} / ${chars(book.length)} 字` : null, `读了 ${book.readings.length} 次`].filter(Boolean).join(' · ')}</p>
        {main ? <>
          <p className="wletter-when">{[when(main.at, true), span(main)].filter(Boolean).join(' · ')}</p>
          <div className="wletter-text">{main.text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div>
        </> : <p className="empty">他读的时候没写什么。</p>}
        {rest.length > 0 && (
          <details className="wletter-more"><summary>更早的 {rest.length} 次</summary>
            {rest.map((r) => <div key={r.id} className="wletter-old"><small>{[when(r.at, true), span(r)].filter(Boolean).join(' · ')}</small><p>{r.text}</p></div>)}
          </details>
        )}
      </article>
    </div>
  );
}
