import {useEffect, useMemo, useRef, useState} from 'react';
import {api} from '../api';
import {Notice} from '../ui/common';
import {Calendar} from '../ui/Calendar';
import {useNarrow} from '../mobile';
import type React from 'react';
import type {TopicDay, TopicsView} from '../types';
import {Card, at, artFor, dayLabel, host} from './TopicTicket';
import './topics.css';

type Tab = 'day' | 'seeds';

export function Topics({onClose}: {onClose: () => void}) {
  const [view, setView] = useState<TopicsView | null>(null);
  const narrow = useNarrow();
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('day');
  const [day, setDay] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  const [calMonth, setCalMonth] = useState<string | null>(null);
  useEffect(() => { api.topics().then((v) => { setView(v); setErr(null); }).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (cal) setCal(false); else onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, cal]);
  useEffect(() => {
    if (!cal) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.tk-hd')) setCal(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [cal]);
  const steps = useMemo(() => view ? view.days.map((d) => d.date).sort() : [], [view]);
  const has = useMemo(() => new Set(steps), [steps]);
  const today = day ?? steps.at(-1) ?? null;
  const theDay = view?.days.find((d) => d.date === today) ?? null;
  const step = (k: number) => { if (!today) return null; const i = steps.indexOf(today); return i < 0 ? null : steps[i + k] ?? null; };
  const go = (d: string | null) => { if (d) { setDay(d); setCal(false); } };
  const seeds = view ? view.days.reduce((n, d) => n + d.items.filter((c) => c.seed).length, 0) + view.otherSeeds.length : 0;
  return (
    <section className={`days topics${tab === 'day' ? ' topics-tk' : ''}`} aria-label="窗外">
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="回到聊天">‹</button>
        <h2 className="days-title">窗外
          {tab === 'day' && today && (
            <span className="tk-hd">
              <button type="button" className="tk-date" onClick={() => { setCal(!cal); setCalMonth(null); }} aria-expanded={cal} aria-label="选日期">{narrow ? `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日` : dayLabel(today)}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
              <span className="tk-step">
                <button type="button" disabled={!step(-1)} onClick={() => go(step(-1))} title="前一天" aria-label="前一天">‹</button>
                <button type="button" disabled={!step(1)} onClick={() => go(step(1))} title="后一天" aria-label="后一天">›</button>
              </span>
              {cal && <Calendar day={today} month={calMonth ?? today.slice(0, 7)} has={has} onMonth={setCalMonth} onPick={go} />}
            </span>
          )}
        </h2>
        <span aria-hidden="true" />
      </header>
      <div className="study-tabs" role="tablist" aria-label="看哪些">
        {([['day', narrow ? '每天' : '每天的'], ['seeds', `${narrow ? '种子' : '他的种子'}${view ? ` ${seeds}` : ''}`]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      <div className="days-scroll">
        {err && <div className="topics-list"><Notice tone="bad" role="alert">读不到窗外：{err}</Notice></div>}
        {!view && !err && <p className="empty days-empty">读取中…</p>}
        {view && tab === 'day' && (theDay
          ? <Day day={theDay} narrow={narrow} />
          : <p className="empty days-empty">还没取过。</p>)}
        {view && tab === 'seeds' && <Seeds view={view} />}
      </div>
    </section>
  );
}

function Day({day, narrow}: {day: TopicDay; narrow: boolean}) {
  const n = day.items.length;
  const [front, setFront] = useState(0);
  const busy = useRef(0);
  const wheel = useRef(0);
  const touch = useRef<{x: number; y: number} | null>(null);
  useEffect(() => { setFront(0); }, [day.date]);
  const turn = (k: 1 | -1) => {
    if (n < 2 || Date.now() < busy.current) return;
    busy.current = Date.now() + 420;
    setFront((f) => (f + k + n) % n);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;
      const k = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (k) { e.preventDefault(); turn(k); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (narrow) {
    return (
      <div className="cs-stage vertical">
        <div key={day.date} className="cs cs-list">
          {day.items.map((c, i) => <Card key={c.slot} c={c} day={day} n={i} pos={0} onFront={() => {}} />)}
        </div>
      </div>
    );
  }
  const pos = (i: number) => n >= 3 ? ((i - front + n + 1) % n) - 1 : (i - front + n) % n;
  return (
    <div className={`cs-stage${narrow ? ' vertical' : ''}`} aria-roledescription="转着看的卡片"
      onWheel={(e) => { wheel.current += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(wheel.current) > 40) { turn(wheel.current > 0 ? 1 : -1); wheel.current = 0; } }}
      onTouchStart={(e) => { const t = e.touches[0]; touch.current = {x: t.clientX, y: t.clientY}; }}
      onTouchEnd={(e) => {
        const s = touch.current, t = e.changedTouches[0]; touch.current = null;
        if (!s) return;
        const dx = t.clientX - s.x, dy = t.clientY - s.y;
        const [main, cross] = narrow ? [dy, dx] : [dx, dy];
        if (Math.abs(main) > 40 && Math.abs(main) > Math.abs(cross) * 1.2) turn(main < 0 ? 1 : -1);
      }}>
      <div key={day.date} className="cs">
        {day.items.map((c, i) => (
          <Card key={c.slot} c={c} day={day} n={i} pos={pos(i)} onFront={() => setFront(i)} style={{'--p': pos(i)} as React.CSSProperties} />
        ))}
      </div>
    </div>
  );
}

function Seeds({view}: {view: TopicsView}) {
  const all = view.days.flatMap((d) => d.items.map((c, i) => ({c, d, i})).filter((x) => x.c.seed));
  if (!all.length && !view.otherSeeds.length) return <p className="empty days-empty">他还没记过种子。</p>;
  return (
    <div className="seeds">
      {all.map(({c, d, i}) => {
        const art = artFor(d.date, i);
        const pic = c.image ? `/topic-image/${d.date}-${c.slot === '近' ? 'near' : c.slot === '远' ? 'far' : 'now'}` : art?.src;
        const Tag = c.url ? 'a' : 'div';
        return (
          <Tag key={`${d.date}-${c.slot}`} className={`seed seed-${c.slot === '近' ? 'near' : c.slot === '远' ? 'far' : 'now'}`} {...(c.url ? {href: c.url, target: '_blank', rel: 'noreferrer noopener'} : {})}>
            {pic && <span className="seed-pic"><img src={pic} alt="" loading="lazy" /></span>}
            <span className="seed-meta">{dayLabel(d.date)} · {c.slot}{c.url ? ` · ${host(c.url)}` : ''}</span>
            <span className="seed-title" lang="en">{c.title}</span>
            <p className="seed-why"><span className="seed-tag">他记的</span>{c.seed!.why ?? '（只记了标题）'}</p>
            {c.said && <p className="seed-said"><span className="seed-tag">他说起过{c.said.at ? ` ${at(c.said.at, d.date)}` : ''}</span>{c.said.text}</p>}
            {c.summary && <p className="seed-sum" lang="en">{c.summary}</p>}
          </Tag>
        );
      })}
      {view.otherSeeds.map((s, k) => (
        <div key={`o${k}`} className="seed seed-other">
          <span className="seed-meta">{s.date ?? '别处来的'}</span>
          {s.title && <span className="seed-title">{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> : s.title}</span>}
          {s.why && <p className="seed-why"><span className="seed-tag">他记的</span>{s.why}</p>}
        </div>
      ))}
    </div>
  );
}
