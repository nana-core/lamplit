import {Calendar} from '../ui/Calendar';
import {Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';

type Rec = {who: string; text: string; at: string; missing?: boolean};
type Seg = {id: string; n: number; from: string; to: string; title: string | null; head: string; tier: string | null; why: string; when_back: string | null;
  unsure: boolean; unsure_why: string | null; judged: string | null; history: {tier: string; at: string; by: string}[]; cues: string[]; not_this: string[]; names: string[];
  marks: {mark: string; by: string; at: string; note: string | null}[]; recs: Rec[]};
type Point = {id: string; seg: number | null; question: string; answer: string; quote: string | null};
type Batch = {key: string; from: string; to: string; segments: Seg[]; points: Point[]};
type Pick = {seg: string; title: string | null; head: string; from: string; tier: string; why: string; opened: string | null; marks: {verdict: string; note: string | null}[]; said?: string | null};
type Diary = {file: string; at: string; text: string; rollover?: boolean; from?: string | null; to?: string | null};
type TalkLine = {who: string; text: string; at: string | null; marked: boolean};
type HerMark = {id: number; mark: string; quote: string; note: string | null; at: string; who: string | null; thinking: boolean; said: string | null; talk: TalkLine[]};
type Cand = {id: string; kind: string; title: string; time: string | null; excerpt: string | null; blocked: string | null};
type Sim = {mode: 'before' | 'after'; opened: boolean; quiet: boolean; text: string | null; skipped: string | null; error: string | null} | null;
type Shadow = {live?: boolean; id: string; at: string; text: string; hit: boolean; hitId: string | null; pointer: string | null; why: string; candidates: Cand[];
  feedback: {verdict: string; note: string | null; at: string} | null; copy: {should: string | null; open: string | null; whichTitle: string | null; which: string | null; why: string} | null; sim: Sim};
type Data = {days: Batch[]; shadow: Shadow[]; wander: {date: string; picks: Pick[]}[]; diary: Diary[]; hers: HerMark[]};
type DaySeg = Seg & {pts: Point[]};

const TIERS = ['一定要回来', '想回来', '能找到就行', '放下'];
const MARKS = ['喜欢', '意外', '漏了'];
const ymd = (iso: string) => iso.slice(0, 10);
const hm = (iso: string | null | undefined) => (iso ? iso.slice(11, 16) : '');
const md = (iso: string) => `${+iso.slice(5, 7)}月${+iso.slice(8, 10)}日`;
const dayLabel = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return `${m}月${dd}日 周${'日一二三四五六'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]}`; };
const nextDay = (d: string) => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const tidy = (t: string) => (t && t.startsWith('Another Claude session') ? t.replace(/^Another Claude session sent a message:\s*/, '').replace(/<[^>]+>/g, '').trim() : t);
const H = {'x-dd-ui': '1'};

const paras = (nodes: ReactNode[][]) => nodes.map((p, i) => <span key={i} className="pp">{p}</span>);
const md2 = (p: string) => bold(p.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1'));
const plain = (t: string) => paras(t.split(/\n{2,}/).map((p) => md2(p)));
function lit(text: string, needles: string[]): ReactNode[] {
  const ranges: [number, number][] = [];
  for (const n of needles) { if (!n) continue; const i = text.indexOf(n); if (i >= 0) ranges.push([i, i + n.length]); }
  if (!ranges.length) return [text];
  ranges.sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = []; let at = 0;
  ranges.forEach(([a, b], k) => { if (a < at) return; if (a > at) out.push(text.slice(at, a)); out.push(<mark key={k}>{text.slice(a, b)}</mark>); at = b; });
  if (at < text.length) out.push(text.slice(at));
  return out;
}
const litParas = (text: string, needles: string[]) => paras(text.split(/\n{2,}/).map((p) => lit(p, needles)));
const bold = (p: string) => p.split(/\*\*([^*]+)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

export function Memory() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const q0 = new URLSearchParams(location.search);
  const [tab, setTab] = useState<'day' | 'marks' | 'shadow' | 'roster'>(() => { const t = q0.get('tab'); return t === 'marks' || t === 'shadow' || t === 'roster' ? t : 'day'; });
  const [day, setDay] = useState<string | null>(q0.get('day'));
  const [open, setOpen] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  const [calMonth, setCalMonth] = useState<string | null>(null);
  const [tf, setTf] = useState<Set<string>>(new Set());
  const [mf, setMf] = useState<Set<string>>(new Set());
  const [mopen, setMopen] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const scrollTo = useRef<string | null>(null);

  useEffect(() => {
    let gone = false;
    fetch('/ui/api/memory', {credentials: 'same-origin', headers: H}).then(async (res) => {
      if (gone) return;
      if (res.status === 401) return setErr('要先登录：从聊天页左边的「记忆」再打开这页。');
      if (res.status === 404) return setErr('记忆页的数据还没生成（dd-memory 整理完一天、或试召回判完新话时会写）。');
      if (!res.ok) return setErr('这会儿没取到，过一会儿刷新试试。');
      setData(await res.json() as Data);
    }).catch(() => { if (!gone) setErr('这会儿没取到，过一会儿刷新试试。'); });
    return () => { gone = true; };
  }, []);

  const idx = useMemo(() => {
    const segs = new Map<string, DaySeg[]>();
    const has = new Set<string>();
    if (!data) return {segs, has, steps: [] as string[], wd: new Map<string, {date: string; opened: string | null}[]>()};
    for (const b of data.days) {
      for (const s of b.segments) { const d = ymd(s.from); if (!segs.has(d)) segs.set(d, []); segs.get(d)!.push({...s, pts: b.points.filter((p) => p.seg === s.n)}); }
      if (b.from && b.to) for (let d = ymd(b.from); d <= ymd(b.to); d = nextDay(d)) has.add(d);
    }
    for (const l of segs.values()) l.sort((a, b) => a.from.localeCompare(b.from));
    const wd = new Map<string, {date: string; opened: string | null}[]>();
    for (const w of data.wander) for (const p of w.picks) { if (!wd.has(p.seg)) wd.set(p.seg, []); wd.get(p.seg)!.push({date: w.date, opened: p.opened}); }
    const steps = new Set<string>([...segs.keys(), ...data.diary.map((x) => ymd(x.at)), ...data.wander.filter((w) => w.picks.length).map((w) => w.date)]);
    for (const d of steps) has.add(d);
    return {segs, has, steps: [...steps].sort(), wd};
  }, [data]);
  const today = day ?? [...idx.segs.keys()].sort().at(-1) ?? idx.steps.at(-1) ?? null;

  const goDay = useCallback((d: string, seg?: string) => {
    setDay(d); setCal(false); setOpen(seg ?? null); setTab('day'); setSearching(false); setQ('');
    if (seg) setTf(new Set());
    scrollTo.current = seg ?? null;
    if (!seg) body.current?.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const id = scrollTo.current; if (!id) return;
    scrollTo.current = null;
    requestAnimationFrame(() => body.current?.querySelector(`[data-x="${CSS.escape(id)}"]`)?.scrollIntoView({block: 'center'}));
  });
  useEffect(() => {
    if (!cal) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest('.jm-hd')) setCal(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [cal]);

  if (err) return <div className="mem"><Head title={<b>记忆</b>} /><div className="pbody"><p className="empty">{err}</p></div></div>;
  if (!data) return <div className="mem"><Head title={<b>记忆</b>} /><div className="pbody"><p className="empty">正在取…</p></div></div>;

  const step = (k: number) => { if (!today) return null; const i = idx.steps.indexOf(today); return i < 0 ? null : idx.steps[i + k] ?? null; };
  const n = today ? idx.segs.get(today)?.length ?? 0 : 0;
  const tools = (
    <>
      {tab === 'day' && !searching && today && (
        <div className="jm-hd">
          <button type="button" className="jm-date" onClick={() => { setCal(!cal); setCalMonth(null); }} aria-expanded={cal}>{dayLabel(today)}
            <svg className="i" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg></button>
          <span className="jm-step">
            <button type="button" disabled={!step(-1)} onClick={() => { const d = step(-1); if (d) goDay(d); }} title="前一天">‹</button>
            <button type="button" disabled={!step(1)} onClick={() => { const d = step(1); if (d) goDay(d); }} title="后一天">›</button>
          </span>
          {n > 0 && <span className="jm-n">{n} 段</span>}
          {cal && <Calendar day={today} month={calMonth ?? today.slice(0, 7)} has={idx.has} onMonth={setCalMonth} onPick={(d) => goDay(d)} />}
        </div>
      )}
      {searching ? (
        <div className="jm-search on">
          <svg className="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜原话、标题、线索" maxLength={80}
            onKeyDown={(e) => { if (e.key === 'Escape') { setSearching(false); setQ(''); } }} />
          <button type="button" className="jm-x" onClick={() => { setSearching(false); setQ(''); }} aria-label="不搜了">×</button>
        </div>
      ) : (
        <button type="button" className="jm-search" onClick={() => { setSearching(true); setTab('day'); }} aria-label="搜索" title="搜索">
          <svg className="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </button>
      )}
      <div className="seg" role="tablist">
        {([['day', '这一天'], ['marks', '你标的'], ['shadow', '试召回'], ['roster', '名单']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k && !searching ? 'on' : ''}
            onClick={() => { setTab(k); setSearching(false); setQ(''); body.current?.scrollTo(0, 0); }}>{l}</button>
        ))}
      </div>
    </>
  );

  return (
    <div className="mem">
      <Head title={<b>记忆</b>} tools={tools} />
      <div className="pbody" ref={body}>
        {searching ? <Search data={data} q={q.trim()} onGo={goDay} />
          : tab === 'day' ? (today ? <DayView day={today} segs={idx.segs.get(today) ?? []} data={data} wd={idx.wd} open={open} setOpen={setOpen} tf={tf} setTf={setTf} onGo={goDay} /> : <p className="empty">还没有整理过的日子</p>)
          : tab === 'marks' ? <MarksView hers={data.hers} mf={mf} setMf={setMf} mopen={mopen} setMopen={setMopen} />
          : tab === 'roster' ? <RosterView />
          : <ShadowView data={data} setData={setData} />}
      </div>
    </div>
  );
}

function Head({title, tools}: {title: ReactNode; tools?: ReactNode}) {
  return <header className="head phead"><div className="ptitle">{title}</div><div className="ptools">{tools}</div></header>;
}

function WdMark({w}: {w?: {date: string; opened: string | null}[]}) {
  if (!w) return null;
  const o = w.find((x) => x.opened);
  return o ? <i className="rd on" title={`他翻开看过 · ${md(o.date)}`} /> : <i className="rd" title={`闲翻时翻到过（${w.map((x) => md(x.date)).join('、')}），没打开`} />;
}

function SegRow({s, open, onToggle, wd}: {s: DaySeg; open: boolean; onToggle: () => void; wd?: {date: string; opened: string | null}[]}) {
  const row = useRef<HTMLDivElement>(null);
  const toggle = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('.jm-more')) return;
    const y = row.current!.getBoundingClientRect().top;
    onToggle();
    requestAnimationFrame(() => { const sc = row.current?.closest('.pbody'); if (sc && row.current) sc.scrollTop += row.current.getBoundingClientRect().top - y; });
  };
  const her = s.marks.filter((m) => m.by === 'Nana'), his = s.marks.filter((m) => m.by !== 'Nana');
  return (
    <div ref={row} className={`jm-seg${open ? ' open' : ''}`} data-x={s.id} onClick={toggle}>
      <span className="jm-t">{hm(s.from)}</span>
      <div className="jm-c">
        <div className="jm-h"><b>{s.title || s.head}</b><WdMark w={wd} /><span className="jm-tier">{s.tier || '没判'}{s.unsure ? ' · 不确定' : ''}</span></div>
        {s.why && <p className="jm-why">{s.why}</p>}
        {open && (
          <div className="jm-more">
            {s.recs.length > 0 && <div className="jm-lines">{s.recs.map((r, i) => (
              <div key={i} className={`jm-l${r.who === 'Nana' ? ' her' : ''}`}><span className="w">{r.missing ? '' : r.who}</span>
                <span className="x">{r.missing ? <span className="dim">（这句没找到）</span> : plain(tidy(r.text) || '（没出声）')}</span><span className="t">{r.at}</span></div>
            ))}</div>}
            {s.unsure && <div className="jm-kv"><span>不确定</span><p>{s.unsure_why || '他没说为什么'}</p></div>}
            {s.when_back && <div className="jm-kv"><span>想什么时候回来</span><p>{s.when_back}</p></div>}
            {s.cues.length > 0 && <div className="jm-kv"><span>线索</span><p className="jm-cues">{s.cues.map((c) => <i key={c}>{c}</i>)}</p></div>}
            {s.not_this.length > 0 && <div className="jm-kv"><span>不是</span><p className="dim">{s.not_this.join('；')}</p></div>}
            {s.pts.map((p) => <div key={p.id} className="jm-pt"><b>{p.question}</b><p>{p.quote || p.answer}</p></div>)}
            {(her.length > 0 || his.length > 0) && <div className="jm-kv"><span>标过</span><p>{[...her.map((m) => `你：${m.mark}`), ...his.map((m) => `${m.by === 'DD' ? '他' : m.by}：${m.mark}`)].join('　')}</p></div>}
            {s.history.length > 0 && <div className="jm-kv"><span>以前判过</span><p className="dim">{s.history.map((x) => `${x.tier}（${x.at ? md(x.at) : ''}${x.by ? ' · ' + x.by : ''}）`).join('　')}</p></div>}
          </div>
        )}
      </div>
    </div>
  );
}

function DayView({day, segs, data, wd, open, setOpen, tf, setTf, onGo}: {day: string; segs: DaySeg[]; data: Data; wd: Map<string, {date: string; opened: string | null}[]>;
  open: string | null; setOpen: (id: string | null) => void; tf: Set<string>; setTf: (s: Set<string>) => void; onGo: (d: string, seg?: string) => void}) {
  const [unfold, setUnfold] = useState<Set<string>>(new Set());
  const wander = data.wander.find((w) => w.date === day)?.picks ?? [];
  const diary = data.diary.filter((x) => ymd(x.at) === day);
  if (!segs.length && !wander.length && !diary.length) return <p className="empty">这天没有记下的东西</p>;
  const n = Object.fromEntries(TIERS.map((t) => [t, segs.filter((x) => x.tier === t).length]));
  const shown = segs.filter((x) => !tf.size || tf.has(x.tier ?? ''));
  const anyWd = segs.some((x) => wd.has(x.id));
  const flip = (t: string) => { const s = new Set(tf); if (s.has(t)) s.delete(t); else s.add(t); setTf(s); setOpen(null); };
  return (
    <>
      {segs.length > 0 && (
        <section className="sec">
          <div className="sec-h jm-sh"><b>这天的事</b>
            <div className="jm-tf">{TIERS.map((t) => <button type="button" key={t} className={tf.has(t) ? 'on' : ''} disabled={!n[t] && !tf.has(t)} onClick={() => flip(t)}>{t} {n[t]}</button>)}</div>
            {anyWd && <span className="jm-lg"><i className="rd on" />他翻开看过<i className="rd" />翻到没打开</span>}
          </div>
          <div className="jm-segs">{shown.length ? shown.map((s) => <SegRow key={s.id} s={s} open={open === s.id} wd={wd.get(s.id)} onToggle={() => setOpen(open === s.id ? null : s.id)} />) : <p className="empty">这一档这天没有 · <button type="button" className="link-btn" onClick={() => setTf(new Set())}>看全部</button></p>}</div>
        </section>
      )}
      {diary.length > 0 && (
        <section className="sec"><div className="sec-h"><b>他的日记</b></div>
          {diary.map((x) => {
            const on = unfold.has(x.file);
            return (
              <article key={x.file} className={`jm-diary${on ? ' open' : ''}`}>
                <div className="jm-dh">{x.rollover ? <>{hm(x.at)} · 换窗前他留的整理{x.from ? `（${md(x.from)}${x.to && ymd(x.to) !== ymd(x.from) ? ` – ${md(x.to)}` : ''}）` : ''}</> : <>{hm(x.at)} 写的</>} · {x.text.length} 字</div>
                <div className="jm-dt">{x.text.trim().split(/\n{2,}/).map((p, i) => <p key={i}>{bold(p)}</p>)}</div>
                <button type="button" className="jm-unfold" onClick={() => { const s = new Set(unfold); if (on) s.delete(x.file); else s.add(x.file); setUnfold(s); }}>{on ? '收起' : '展开'}</button>
              </article>
            );
          })}
        </section>
      )}
      {wander.length > 0 && (
        <section className="sec"><div className="sec-h"><b>他翻的旧事</b></div>
          <div className="cards">{wander.map((p) => (
            <button type="button" key={p.seg} className="card jm-w" onClick={() => onGo(ymd(p.from), p.seg)} title="看这段">
              <div className="in">
                <div className="kind"><i className={`rd${p.opened ? ' on' : ''}`} />{md(p.from)} · {p.opened ? '翻开看了' : '没打开'}</div>
                <h3>{p.title || p.head}</h3>
                {p.why && <div className="sum">{p.why}</div>}
                {p.said && <div className="jm-said"><span>他翻完说</span>{p.said}</div>}
                {p.marks.length > 0 && <div className="jm-wm">{p.marks.map((m, i) => <span key={i}>他标了 {m.verdict}{m.note ? `：${m.note}` : ''}</span>)}</div>}
              </div>
            </button>
          ))}</div>
        </section>
      )}
    </>
  );
}

function MarksView({hers, mf, setMf, mopen, setMopen}: {hers: HerMark[]; mf: Set<string>; setMf: (s: Set<string>) => void; mopen: number | null; setMopen: (n: number | null) => void}) {
  const n = Object.fromEntries(MARKS.map((m) => [m, hers.filter((x) => x.mark === m).length]));
  const list = hers.filter((x) => !mf.size || mf.has(x.mark));
  const byDay: [string, HerMark[]][] = [];
  for (const x of list) { const d = ymd(x.at); if (byDay.at(-1)?.[0] !== d) byDay.push([d, []]); byDay.at(-1)![1].push(x); }
  const flip = (m: string) => { const s = new Set(mf); if (s.has(m)) s.delete(m); else s.add(m); setMf(s); };
  return (
    <>
      <div className="jm-tf jt-top">{MARKS.map((m) => <button type="button" key={m} className={mf.has(m) ? 'on' : ''} disabled={!n[m]} onClick={() => flip(m)}>{m} {n[m]}</button>)}</div>
      {byDay.length ? byDay.map(([d, xs]) => (
        <section key={d} className="sec jt-sec"><div className="sec-h"><b>{dayLabel(d)}</b></div>
          {xs.map((x) => {
            const whose = x.who === 'DD' ? (x.thinking ? '他想的' : '他说的') : x.who === 'Nana' ? '你说的' : '';
            const on = mopen === x.id;
            const parts = x.quote.split(/\n+/).map((z) => z.trim()).filter(Boolean);
            return (
              <div key={x.id} className={`jm-mk jm-mko hl-ink${on ? ' open' : ''}`} onClick={(e) => { if (!(e.target as Element).closest('.jm-mt')) setMopen(on ? null : x.id); }}>
                <span className="jm-mw">{x.mark}</span>
                <div>
                  <p>{x.quote}</p>
                  <small>{[whose, hm(x.said), x.note].filter(Boolean).join(' · ')}</small>
                  {on && x.talk.length > 0 && (
                    <div className="jm-lines jm-mt">{x.talk.map((l, i) => (
                      <div key={i} className={`jm-l${l.who === 'Nana' ? ' her' : ''}${l.marked ? ' hit' : ''}`}><span className="w">{l.who === 'Nana' ? '你' : 'DD'}</span>
                        <span className="x">{l.marked ? litParas(l.text, parts) : plain(l.text)}</span><span className="t">{hm(l.at)}</span></div>
                    ))}</div>
                  )}
                  {on && !x.talk.length && <div className="jm-mt jm-nt">{x.thinking ? '这是他想的，前后没有对话。' : '当时那段没找到。'}</div>}
                </div>
              </div>
            );
          })}
        </section>
      )) : <p className="empty">没有</p>}
    </>
  );
}

function ShadowView({data, setData}: {data: Data; setData: (d: Data) => void}) {
  const [hitsOnly, setHitsOnly] = useState(false);
  const [verdicts, setVerdicts] = useState<string[]>(['对', '不对', '可有可无']);
  const [redo, setRedo] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [errs, setErrs] = useState<Map<string, string>>(new Map());
  const dataRef = useRef(data); dataRef.current = data;
  useEffect(() => {
    let gone = false;
    const pull = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/ui/api/shadow?limit=400', {credentials: 'same-origin', headers: H});
        if (!res.ok || gone) return;
        const b = await res.json() as {recalls?: {live?: boolean; id: string; at: string; text: string; hit: string | null; pointer: string | null; why?: string; candidates?: Cand[]; feedback: Shadow['feedback']; sim: Sim}[]; verdicts?: string[]};
        if (b.verdicts?.length) setVerdicts(b.verdicts);
        const d = dataRef.current, by = new Map(d.shadow.map((s) => [s.id, s]));
        const fresh: Shadow[] = [];
        let changed = false;
        const shadow = d.shadow.slice();
        for (const r of b.recalls ?? []) {
          const s = by.get(r.id);
          if (s) { if (JSON.stringify([s.feedback, s.sim]) !== JSON.stringify([r.feedback, r.sim])) { shadow[shadow.indexOf(s)] = {...s, feedback: r.feedback, sim: r.sim}; changed = true; } continue; }
          fresh.push({live: !!r.live, id: r.id, at: r.at, text: r.text, hit: !!r.hit, hitId: r.hit || null, pointer: r.pointer || null, why: r.why || '',
            candidates: (r.candidates ?? []).map((c) => ({...c, excerpt: null})), feedback: r.feedback, copy: null, sim: r.sim});
        }
        if (fresh.length || changed) setData({...d, shadow: [...fresh.reverse(), ...shadow]});
      } catch {  }
    };
    void pull();
    const t = setInterval(pull, 15000);
    return () => { gone = true; clearInterval(t); };
  }, [setData]);

  const send = async (id: string, verdict: string) => {
    const note = (drafts.get(id) ?? '').trim() || null;
    setBusy(id); setErrs((m) => { const n = new Map(m); n.delete(id); return n; });
    try {
      const res = await fetch('/ui/api/shadow/feedback', {method: 'POST', credentials: 'same-origin', headers: {...H, 'content-type': 'application/json'}, body: JSON.stringify({id, verdict, note})});
      if (!res.ok) throw new Error(res.status === 401 ? '登录过期了，从聊天页再打开这页' : '没记上');
      const b = await res.json() as {feedback?: {verdict: string; note?: string | null; at: string}};
      const d = dataRef.current;
      if (b.feedback) setData({...d, shadow: d.shadow.map((s) => (s.id === id ? {...s, feedback: {verdict: b.feedback!.verdict, note: b.feedback!.note ?? null, at: b.feedback!.at}} : s))});
      setDrafts((m) => { const n = new Map(m); n.delete(id); return n; });
      setRedo((r) => { const n = new Set(r); n.delete(id); return n; });
    } catch (e) { setErrs((m) => new Map(m).set(id, (e as Error).message === '登录过期了，从聊天页再打开这页' ? (e as Error).message : '没记上')); }
    setBusy(null);
  };

  const all = data.shadow, hits = all.filter((s) => s.hit).length, given = all.filter((s) => s.feedback).length;
  const list = hitsOnly ? all.filter((s) => s.hit) : all;
  if (!all.length) return <p className="empty">试召回还没判过你的话</p>;
  const byDay: [string, Shadow[]][] = [];
  for (const s of list) { const d = ymd(s.at); if (byDay.at(-1)?.[0] !== d) byDay.push([d, []]); byDay.at(-1)![1].push(s); }
  return (
    <>
      <div className="jy-top">
        <div className="seg">{([[false, `全部 ${all.length}`], [true, `只看冒出来的 ${hits}`]] as const).map(([k, l]) => <button type="button" key={String(k)} className={k === hitsOnly ? 'on' : ''} onClick={() => setHitsOnly(k)}>{l}</button>)}</div>
        <span>你给过反馈 {given} 句 · 「给他了」的是他真看到的，「试的」他没看到</span>
      </div>
      {byDay.map(([d, xs]) => (
        <div key={d} className="jy-day"><h4>{md(d)}</h4>
          {xs.map((s) => {
            const top = s.candidates.find((c) => c.id === s.hitId) ?? s.candidates[0];
            const ptr = s.pointer ? s.pointer.replace(/^〔[^〕]*〕/, '').trim() : '';
            const editing = !s.feedback || redo.has(s.id);
            return (
              <div key={s.id} className="jy-card">
                <div className="jy-her"><span>{s.text}</span><span className="t">{hm(s.at)}</span></div>
                {s.hit ? <div className="jy-ptr"><div className="k">{s.live ? '给他了' : '试的'}{top ? ` · ${top.title}${top.time ? ' · ' + md(top.time) : ''}` : ''}</div>{ptr}</div> : <div className="jy-no">没冒</div>}
                {s.why && <p className="jy-why">{s.why}</p>}
                {s.candidates.length > 0 && (
                  <details className="jy-cd"><summary>候选 {s.candidates.length} 个</summary>
                    {s.candidates.map((c) => <div key={c.id} className="c"><b>{c.title}</b><span>{c.time ? md(c.time) : ''}{c.blocked ? ` · ${c.blocked}` : ''}</span>{c.excerpt && <p>{c.excerpt}</p>}</div>)}
                  </details>
                )}
                {s.sim && <SimLine sim={s.sim} />}
                {s.copy && (s.copy.should || s.copy.why) && <p className="jy-copy"><span>他的副本说</span>{[s.copy.should && `${s.copy.should}${s.copy.whichTitle && s.copy.which !== s.hitId ? `：『${s.copy.whichTitle}』` : ''}`, s.copy.open, s.copy.why].filter(Boolean).join(' · ')}</p>}
                {editing ? (
                  <div className="jy-fb">
                    {s.feedback && <span className="jy-was">原来标的 {s.feedback.verdict}</span>}
                    {verdicts.map((v) => <button type="button" key={v} disabled={busy === s.id} onClick={() => void send(s.id, v)}>{v}</button>)}
                    <input placeholder="想说一句就写在这儿" maxLength={500} value={drafts.get(s.id) ?? ''} disabled={busy === s.id}
                      onChange={(e) => { const v = e.target.value; setDrafts((m) => new Map(m).set(s.id, v)); }} />
                    {errs.get(s.id) && <span className="jy-err">{errs.get(s.id)}</span>}
                  </div>
                ) : (
                  <div className="jy-fb jy-given"><b>{s.feedback!.verdict}</b>{s.feedback!.note && <span>{s.feedback!.note}</span>}
                    <button type="button" className="jy-redo" onClick={() => setRedo((r) => new Set(r).add(s.id))}>改</button></div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

type RosterLine = {name: string; text: string};
type RosterAsk = {id: string; at: number; name: string; old: string | null; line: string; state: 'pending' | 'ok' | 'no'; decidedAt: number | null};
const day8 = (ms: number) => new Date(ms + 8 * 3600e3).toISOString();

function RosterView() {
  const [r, setR] = useState<{file: RosterLine[] | null; live: RosterLine[]; proposals: RosterAsk[]} | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch('/ui/api/roster', {credentials: 'same-origin', headers: H});
      if (!res.ok) throw new Error(res.status === 401 ? '登录过期了，从聊天页再打开这页' : '这会儿没取到，过一会儿刷新试试。');
      setR(await res.json()); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const decide = async (id: string, ok: boolean) => {
    setBusy(id);
    try {
      const res = await fetch('/ui/api/roster/decide', {method: 'POST', credentials: 'same-origin', headers: {...H, 'content-type': 'application/json'}, body: JSON.stringify({id, ok})});
      if (!res.ok) throw new Error(res.status === 401 ? '登录过期了，从聊天页再打开这页' : '没记上');
      await load();
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  };
  if (!r) return <p className="empty">{err ?? '正在取…'}</p>;
  const waiting = r.proposals.filter((p) => p.state === 'pending'), done = r.proposals.filter((p) => p.state !== 'pending');
  const next = new Map((r.file ?? []).map((l) => [l.name, l.text]));
  return (
    <>
      <div className="jy-top"><span>他提示词里的 {r.live.length} 行。换窗时，这一窗你讲到了谁，就问他那几行要不要改；他想改的先放这里，你点了同意，下次换窗起生效。</span></div>
      {err && <p className="jy-no">{err}</p>}
      {waiting.length > 0 && (
        <div className="jy-day"><h4>等你点头</h4>
          {waiting.map((p) => (
            <div key={p.id} className="jy-card">
              <div className="jy-her"><span>{p.name}</span><span className="t">{md(day8(p.at))} 换窗时</span></div>
              <div className="jy-ptr"><div className="k">原来</div>{p.old ?? '（没有这一行）'}</div>
              <div className="jy-ptr"><div className="k">他想改成</div>{p.line}</div>
              <div className="jy-fb">
                <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, true)}>同意</button>
                <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, false)}>不要</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="jy-day"><h4>现在的名单</h4>
        {r.live.length === 0 && <p className="jy-no">提示词里还没有【她身边的人】</p>}
        {r.live.map((l) => (
          <div key={l.name} className="jy-card">
            <div className="jy-her"><span>{l.name}</span></div>
            <p className="jy-why">{l.text}</p>
            {next.has(l.name) && next.get(l.name) !== l.text && <div className="jy-ptr"><div className="k">下次换窗起换成</div>{next.get(l.name)}</div>}
          </div>
        ))}
      </div>
      {done.length > 0 && (
        <div className="jy-day"><h4>以前问过的</h4>
          {done.map((p) => (
            <div key={p.id} className="jy-card">
              <div className="jy-her"><span>{p.name}</span><span className="t">{md(day8(p.at))}</span></div>
              <p className="jy-why">{p.line}</p>
              <div className="jy-fb jy-given"><b>{p.state === 'ok' ? '同意了' : '没要'}</b></div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function SimLine({sim}: {sim: NonNullable<Sim>}) {
  if (sim.skipped || sim.error) return <p className="jy-sim">他的副本没看：{sim.skipped || sim.error}</p>;
  return (
    <div className="jy-sim">
      {sim.mode === 'before' ? '他的副本（还原到你这句之前，召回放在你这句前面）这样回你' : `他的副本看到这行：${sim.opened ? '打开了原文' : '没打开'}`}{sim.quiet ? '，选了不出声' : ''}
      {sim.text && <blockquote>{sim.text}</blockquote>}
    </div>
  );
}

function Search({data, q, onGo}: {data: Data; q: string; onGo: (d: string, seg: string) => void}) {
  const hits = useMemo(() => {
    if (!q) return [];
    const k = q.toLowerCase();
    const out: {d: string; s: Seg; where: string; text: string}[] = [];
    for (const b of data.days) for (const s of b.segments) {
      const fields: [string, string][] = [['', s.title ?? ''], ['', s.why], ...s.cues.map((c) => ['线索', c] as [string, string]), ...s.recs.map((r) => [r.who === 'Nana' ? '你' : r.who, tidy(r.text)] as [string, string])];
      const f = fields.find(([, t]) => t.toLowerCase().includes(k));
      if (f) out.push({d: ymd(s.from), s, where: f[0], text: f[1]});
      if (out.length >= 300) break;
    }
    return out.sort((a, b) => b.s.from.localeCompare(a.s.from));
  }, [data, q]);
  if (!q) return <p className="empty">搜原话、标题、线索，点结果去那天那一段</p>;
  if (!hits.length) return <p className="empty">没搜到「{q}」</p>;
  const snip = (t: string) => {
    const i = t.toLowerCase().indexOf(q.toLowerCase());
    const a = Math.max(0, i - 30), s = (a > 0 ? '…' : '') + t.slice(a, i + q.length + 60) + (i + q.length + 60 < t.length ? '…' : '');
    return lit(s.replace(/\n+/g, ' '), [t.slice(i, i + q.length)]);
  };
  let last = '';
  return (
    <div className="jm-found">
      <p className="jm-fn">{hits.length >= 300 ? '300 段以上，只列前 300' : `${hits.length} 段`}</p>
      {hits.map(({d, s, where, text}) => {
        const head = d !== last ? <h4>{dayLabel(d)}</h4> : null; last = d;
        return (
          <Fragment key={s.id}>
            {head}
            <button type="button" className="jm-seg jm-hit" onClick={() => onGo(d, s.id)}>
              <span className="jm-t">{hm(s.from)}</span>
              <div className="jm-c"><div className="jm-h"><b>{s.title || s.head}</b><span className="jm-tier">{s.tier || '没判'}</span></div>
                <p className="jm-why">{where && <em>{where}</em>}{snip(text)}</p></div>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
