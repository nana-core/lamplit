import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject} from 'react';
import {Composer} from './Composer';
import {TurnBody} from './TurnView';
import {LegacyHistory} from './LegacyHistory';
import {MarkLines, MarkPicker} from './Marks';
import {ShadowBox} from './Shadow';
import {SafeMarkdown} from '../ui/SafeMarkdown';
import {Face, GhostFace, LongText, Notice, msgTime, time} from '../ui/common';
import {api} from '../api';
import type {Item, LegacyPage, MarkView, Pending, TurnItem, TurnStep, UserItem, ShadowView} from '../types';
import type {LiveTurn} from '../useShell';

export const isQuietTurn = (it: Item | undefined): it is TurnItem => it?.kind === 'turn' && !!it.quiet;
export const isBareDot = (t: TurnItem) => t.steps.every((s) => s.kind === 'thinking' || (s.kind === 'text' && s.text.trim() === '·'));
const CALLS: Partial<Record<UserItem['origin'], {kind: CallKind; label: (m: UserItem) => string}>> = {
  wake: {kind: 'wake', label: () => '叫醒'},
  alarm: {kind: 'alarm', label: () => '闹钟'},
  mail: {kind: 'mail', label: () => '她的邮件'},
  host: {kind: 'host', label: () => '后台通知'},
  shell: {kind: 'shell', label: () => 'rollover 前的整理'},
  garden: {kind: 'garden', label: (m) => gardenLabelOf(m)},
  group: {kind: 'group', label: () => '群聊'},
  poker: {kind: 'poker', label: (m) => { if (!matchOver(m)) return '德扑'; const r = matchResult(m.text); return `这一场打完了${r ? ` · ${r}` : ''}`; }},
};
const calledHim = (x: Item | undefined): x is UserItem => x?.kind === 'user' && !!CALLS[x.origin];
const callOf = (m: UserItem) => CALLS[m.origin]!;

export function relaySender(text: string): {from: string; body: string} {
  const m = /^〔来自「([^」\n]{1,40})」〕[ \t]*\n*/.exec(text);
  return m ? {from: m[1], body: text.slice(m[0].length)} : {from: '维护窗口', body: text};
}

interface Props {
  items: Item[]; hasEarlier: boolean; onLoadEarlier: () => Promise<void>;
  liveUsers: UserItem[]; live: LiveTurn | null; busy: boolean;
  draft: string; onDraft: (v: string) => void;
  onSend: (text: string, pending: Pending[]) => Promise<void>; onStop: () => void;
  onRewind: (uuid: string, newText: string | null) => Promise<void>;
  legacy: ((before?: number) => Promise<LegacyPage>) | null;
  lockedReason: string | null; notice: string | null; onClearNotice: () => void; error: string | null;
  lockTitle?: string | null; quiet?: boolean; cacheHit?: number | null;
}

export function ChatView(p: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  const all: Item[] = [...p.items, ...p.liveUsers.filter((u) => !p.items.some((it) => it.id === u.id))];
  const signature = `${all.length}:${p.live?.steps.length ?? -1}:${p.live?.partial?.text.length ?? -1}`;
  const [marks, setMarks] = useState<MarkView[]>([]);
  const loadMarks = useCallback(() => { api.marks().then((r) => setMarks(r.marks)).catch(() => {}); }, []);
  useEffect(() => { loadMarks(); }, [loadMarks, all.length, p.busy]);
  const marksOf = useMemo(() => { const m = new Map<string, MarkView[]>(); for (const x of marks) m.set(x.item, [...(m.get(x.item) ?? []), x]); return m; }, [marks]);
  const unmark = useCallback((id: number) => { api.unmark(id).then(loadMarks).catch(() => {}); }, [loadMarks]);
  const [shadow, setShadow] = useState<ShadowView[]>([]);
  const loadShadow = useCallback(() => { api.shadow().then((r) => setShadow(Array.isArray(r?.recalls) ? r.recalls : [])).catch(() => {}); }, []);
  useEffect(() => { loadShadow(); const t = setInterval(loadShadow, 60000); return () => clearInterval(t); }, [loadShadow, all.length, p.busy]);
  const shadowOf = useMemo(() => { const m = new Map<string, ShadowView[]>(); for (const x of shadow) m.set(x.row, [...(m.get(x.row) ?? []), x]); return m; }, [shadow]);
  const onShadow = useCallback(async (id: string, verdict: string, note: string | null) => { await api.shadowFeedback({id, verdict, note}); loadShadow(); }, [loadShadow]);

  function measure() {
    const el = scroller.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    atBottomRef.current = bottom;
    setAtBottom(bottom);
  }
  useLayoutEffect(() => { const el = scroller.current; if (el && atBottomRef.current) el.scrollTop = el.scrollHeight; }, [signature]);
  useEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, []);

  const list = useRef<HTMLOListElement>(null);
  const earlier = useRef<{node: Element | null; top: number; fromBottom: number; firstId: string | undefined} | null>(null);
  const loadEarlier = useCallback(async () => {
    const el = scroller.current;
    const node = list.current?.firstElementChild ?? null;
    earlier.current = el ? {node, top: node ? node.getBoundingClientRect().top : 0, fromBottom: el.scrollHeight - el.scrollTop, firstId: p.items[0]?.id} : null;
    try { await p.onLoadEarlier(); } catch (e) { earlier.current = null; throw e; }
  }, [p.onLoadEarlier, p.items]);
  useLayoutEffect(() => {
    const el = scroller.current, a = earlier.current;
    if (!el || !a || p.items[0]?.id === a.firstId) return;
    earlier.current = null;
    if (a.node?.isConnected) el.scrollTop += a.node.getBoundingClientRect().top - a.top;
    else el.scrollTop = el.scrollHeight - a.fromBottom;
    measure();
  }, [p.items]);

  const lastTurn = [...all].reverse().find((x) => x.kind === 'turn' && !x.quiet)?.id;
  const draftNow = useRef(p.draft);
  draftNow.current = p.draft;
  const putBack = useCallback((t: string) => { const d = draftNow.current; p.onDraft(d.trim() ? `${t}\n${d}` : t); }, [p.onDraft]);
  const ctx: LineCtx = {busy: p.busy, onRewind: p.onRewind, onRetracted: putBack, marksOf, unmark, shadowOf, onShadow, lastTurn, cacheHit: p.cacheHit};

  const liveSteps: TurnStep[] =p.live ? [...p.live.steps, ...(p.live.partial?.text ? [p.live.partial.type === 'text' ? {kind: 'text' as const, text: p.live.partial.text} : {kind: 'thinking' as const, text: p.live.partial.text}] : [])] : [];
  return (
    <section className="chat" aria-label="聊天">
      <div className="chat-scroll" ref={scroller} onScroll={measure} tabIndex={-1}>
        <div className="chat-inner">
          {p.legacy && !p.hasEarlier && <LegacyHistory load={p.legacy} scroller={scroller as RefObject<HTMLDivElement>} />}
          {p.hasEarlier && <EarlierButton onLoad={loadEarlier} />}
          {p.error && <Notice tone="bad" role="alert">读不到对话：{p.error}</Notice>}
          <ol className="msg-list" ref={list} aria-live="polite" aria-relevant="additions">
            {itemLines(all, ctx)}
            {p.live && (
              <li key="live">
                <article className="msg msg-dd" aria-label="DD 正在回复">
                  <Face who="dd" />
                  <header className="msg-head"><span className="who">DD</span></header>
                  <TurnBody steps={liveSteps} live />
                </article>
              </li>
            )}
          </ol>
          {all.length === 0 && !p.live && !p.legacy && <p className="empty">还没有消息。</p>}
          {p.notice && <Notice tone="info" role="status">{p.notice} <button type="button" className="link-btn" onClick={p.onClearNotice}>知道了</button></Notice>}
        </div>
      </div>
      {!atBottom && (
        <button type="button" className="btn to-latest" onClick={() => { const el = scroller.current; el?.scrollTo({top: el.scrollHeight, behavior: 'smooth'}); }}>回到最新 ↓</button>
      )}
      <MarkPicker root={scroller} onMarked={loadMarks} />
      <Composer value={p.draft} onChange={p.onDraft} onSend={p.onSend} onStop={p.onStop} busy={p.busy} lockedReason={p.lockedReason} lockTitle={p.lockTitle} quiet={p.quiet} />
    </section>
  );
}

export interface LineCtx {busy: boolean; onRewind: (uuid: string, t: string | null, onKept?: (t: string) => void) => Promise<void>; onRetracted: (t: string) => void;
  reveal?: string | null;
  marksOf: Map<string, MarkView[]>; unmark: (id: number) => void;
  shadowOf?: Map<string, ShadowView[]>; onShadow?: (id: string, verdict: string, note: string | null) => Promise<void>;
  lastTurn?: string; cacheHit?: number | null}

function renderItem(arr: Item[], i: number, c: LineCtx) {
  const it = arr[i], next = arr[i + 1];
  if (it.kind === 'user' && it.origin === 'shell' && isQuietTurn(next)) return <li key={it.id}><QuietLine turn={next} kind="shell" label="rollover 前的整理" at={it.at} noted marks={c.marksOf.get(next.id)} onUnmark={c.unmark} /></li>;
  if (calledHim(it) && isQuietTurn(next)) return isBareDot(next) ? null : <li key={it.id}><QuietLine turn={next} kind={callOf(it).kind} label={callOf(it).label(it)} at={it.at} marks={c.marksOf.get(next.id)} onUnmark={c.unmark} /></li>;
  if (isQuietTurn(it) && calledHim(arr[i - 1])) return null;
  if (isQuietTurn(it)) return <li key={it.id}><QuietLine turn={it} label={null} at={it.at} marks={c.marksOf.get(it.id)} onUnmark={c.unmark} /></li>;
  return <li key={it.id}><ItemView it={it} busy={c.busy} onRewind={c.onRewind} onRetracted={c.onRetracted} marks={c.marksOf.get(it.id)} onUnmark={c.unmark} shadow={c.shadowOf?.get(it.id)} onShadow={c.onShadow}
    cache={it.id === c.lastTurn ? c.cacheHit : undefined} /></li>;
}

export function itemLines(all: Item[], c: LineCtx) {
  const folds = foldGroups(all);
  const poker = pokerRuns(all);
  const grp = groupRuns(all);
  const holds = (from: number, to: number) => !!c.reveal && all.slice(from, to).some((x) => x.id === c.reveal);
  return all.map((it, i) => {
    if (folds.hidden.has(i) || poker.hidden.has(i) || grp.hidden.has(i)) return null;
    const gEnd = grp.runs.get(i);
    if (gEnd !== undefined) {
      const items = all.slice(i, gEnd);
      return <li key={`group:${it.id}`}><GroupRun items={items} open={holds(i, gEnd)}>{items.map((_, j) => renderItem(items, j, c))}</GroupRun></li>;
    }
    const run = poker.runs.get(i);
    if (run !== undefined) {
      const items = all.slice(i, run);
      const after = all[run];
      const next = all.slice(run).find((x): x is UserItem => x.kind === 'user' && x.origin !== 'poker');
      const line = next?.folded?.find((l) => l.includes('德扑')) ?? (after?.kind === 'user' ? after.folded?.find((l) => l.includes('德扑')) ?? null : null);
      return <li key={`poker:${it.id}`}><PokerRun items={items} line={line} open={holds(i, run)}>{items.map((_, j) => renderItem(items, j, c))}</PokerRun></li>;
    }
    const group = folds.groups.get(i);
    const item = renderItem(all, i, c);
    if (!group) return item;
    return [<li key={`fold:${it.id}`}><FoldedWakes lines={group.lines} items={all.slice(group.from, i)} open={holds(group.from, i)}>{all.slice(group.from, i).map((_, j) => renderItem(all.slice(group.from, i), j, c))}</FoldedWakes></li>, item];
  });
}

function EarlierButton({onLoad}: {onLoad: () => Promise<void>}) {
  const [busy, setBusy] = useState(false);
  return (
    <p className="earlier">
      <button type="button" className="link-btn" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await onLoad(); } catch {  } finally { setBusy(false); }
      }}>{busy ? '读取中…' : '更早的'}</button>
    </p>
  );
}

export const gardenLabelOf = (m: UserItem) => m.gardenKind === 'game_turn' ? '花园·桌游' : m.gardenKind === 'table_mention' ? '花园·牌桌' : gardenLabel(m.text);
export const gardenLabel = (text: string) => /花园·桌游|桌游轮到你/.test(text) ? '花园·桌游' : /花园·牌桌|@ 你/.test(text) ? '花园·牌桌' : '花园';

function ItemView({it, busy, onRewind, onRetracted, marks, onUnmark, shadow, onShadow, cache}: {it: Item; busy: boolean; onRewind: (uuid: string, t: string | null, onKept?: (t: string) => void) => Promise<void>; onRetracted: (t: string) => void;
  marks?: MarkView[]; onUnmark: (id: number) => void; shadow?: ShadowView[]; onShadow?: (id: string, verdict: string, note: string | null) => Promise<void>; cache?: number | null}) {
  if (it.kind === 'note') return <div className="wake-divider" role="note">{it.text}</div>;
  if (it.kind === 'turn') return <DdTurn it={it} marks={marks} onUnmark={onUnmark} cache={cache} />;
  if (CALLS[it.origin]) { const c = callOf(it); return <CallLine kind={c.kind} label={c.label(it)} at={it.at} />; }
  if (it.origin === 'relay') return <RelayLine m={it} busy={busy} onRewind={onRewind} />;
  if (it.origin === 'mumu') return <RelayLine m={it} busy={busy} onRewind={onRewind} sender={{from: '木木', body: it.text.replace(/^〔木木[^〕\n]*〕/, '')}} />;
  return <NanaMessage m={it} busy={busy} onRewind={onRewind} onRetracted={onRetracted} marks={marks} onUnmark={onUnmark} shadow={shadow} onShadow={onShadow} />;
}

function DdTurn({it, marks, onUnmark, cache}: {it: TurnItem; marks?: MarkView[]; onUnmark: (id: number) => void; cache?: number | null}) {
  return (
    <article className="msg msg-dd" aria-label="DD 的回复" data-item={it.id}>
      <Face who="dd" />
      <header className="msg-head"><span className="who">DD</span>{it.at !== null && <time dateTime={new Date(it.at).toISOString()}>{msgTime(it.at)}</time>}
        {cache !== undefined && cache !== null && <span className="msg-cache" title="这一轮从缓存读的占多少">缓存 {cache}%</span>}</header>
      <TurnBody steps={it.steps} />
      <MarkLines marks={marks} onDelete={onUnmark} />
    </article>
  );
}

function Attachments({m}: {m: UserItem}) {
  if (!m.attachments.length) return null;
  return (
    <div className="msg-attachments">
      {m.attachments.map((a, i) => a.kind === 'image'
        ? <AttachedImage key={i} id={m.id} index={a.index} name={a.name} dataUrl={a.dataUrl} />
        : <span key={i} className="pending-chip"><span className="pending-file">文件</span><span className="pending-name">{a.name ?? '附件'}</span></span>)}
    </div>
  );
}
function AttachedImage({id, index, name, dataUrl}: {id: string; index?: number; name: string | null; dataUrl?: string}) {
  const [src, setSrc] = useState<string | null>(dataUrl ?? null);
  useEffect(() => {
    if (src || index === undefined) return;
    let alive = true;
    api.attachment(id, index).then((a) => { if (alive) setSrc(`data:${a.mediaType};base64,${a.base64}`); }).catch(() => {});
    return () => { alive = false; };
  }, [id, index, src]);
  return src ? <img className="msg-image" src={src} alt={name ?? '图片'} /> : <span className="pending-chip"><span className="pending-file">图</span><span className="pending-name">{name ?? '图片'}</span></span>;
}

function NanaMessage({m, busy, onRewind, onRetracted, marks, onUnmark, shadow, onShadow}: {m: UserItem; busy: boolean; onRewind: (uuid: string, t: string | null, onKept?: (t: string) => void) => Promise<void>; onRetracted: (t: string) => void;
  marks?: MarkView[]; onUnmark: (id: number) => void; shadow?: ShadowView[]; onShadow?: (id: string, verdict: string, note: string | null) => Promise<void>}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.text);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function act(text: string | null) {
    setWorking(true); setErr(null);
    try { await onRewind(m.id, text, onRetracted); setEditing(false); if (text === null) onRetracted(m.text); }
    catch (e) { setErr((e as Error).message); }
    finally { setWorking(false); }
  }
  if (editing) {
    return (
      <article className="msg msg-user editing" aria-label="改这一句">
        <textarea className="edit-text" aria-label="改这一句" value={draft} autoFocus disabled={working}
          rows={Math.min(12, Math.max(2, draft.split('\n').length))} onChange={(e) => setDraft(e.target.value)} />
        <p className="edit-note">从这句重来：这句和它之后的对话会从 DD 的上下文里撤掉{busy ? '，他正在回的这一轮会先停下' : ''}。他已经用工具做了的事（记忆、日记）撤不回。</p>
        {err && <p className="msg-error warn" role="alert">{err}</p>}
        <div className="edit-actions">
          <button type="button" className="btn btn-small" disabled={working} onClick={() => { setDraft(m.text); setEditing(false); setErr(null); }}>取消</button>
          <button type="button" className="btn btn-small" disabled={working} title="撤回这句，原话放回输入框" onClick={() => void act(null)}>只撤回</button>
          <button type="button" className="btn btn-small btn-primary" disabled={working || !draft.trim()} onClick={() => void act(draft)}>{working ? '处理中…' : '发送修改'}</button>
        </div>
      </article>
    );
  }
  return (
    <article className="msg msg-user" aria-label="Nana 的消息" data-item={m.id}>
      <Face who="nana" />
      <header className="msg-head"><span className="who">Nana</span>{m.at !== null && <time dateTime={new Date(m.at).toISOString()}>{msgTime(m.at)}</time>}</header>
      {m.text && <div className="msg-body plain"><LongText text={m.text} limit={2000} /></div>}
      <Attachments m={m} />
      <AddedLines m={m} />
      {onShadow && <ShadowBox recalls={shadow} onFeedback={onShadow} />}
      <MarkLines marks={marks} onDelete={onUnmark} />
      {err && <p className="msg-error warn" role="alert">{err}</p>}
      {m.rewindable && (
        <div className="msg-acts">
          <button type="button" className="act" title="编辑或撤回" aria-label="编辑" onClick={() => { setDraft(m.text); setEditing(true); setErr(null); }}>
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z" /></svg>
          </button>
        </div>
      )}
    </article>
  );
}

function AddedLines({m}: {m: UserItem}) {
  if (!m.added?.length) return null;
  return (
    <div className="msg-added" role="note" aria-label="外壳补的">
      <span className="msg-added-mark">外壳补的</span>
      {m.added.map((l, i) => <p key={i}>{l}</p>)}
    </div>
  );
}

function QuietLine({turn, kind = 'wake', label, at, noted = false, marks, onUnmark}: {turn: TurnItem; kind?: CallKind; label: string | null; at: number | null; noted?: boolean;
  marks?: MarkView[]; onUnmark: (id: number) => void}) {
  const [open, setOpen] = useState(false);
  const steps = turn.steps.filter((s) => !(s.kind === 'text' && s.text.trim() === '·'));
  const hm = at ? hhmm(at) : '';
  const text = steps.flatMap((s) => s.kind === 'text' && s.text.trim() ? [s.text.trim()] : []).join(' ');
  const wrote = !!text;
  const what = noted ? (wrote ? '他留了几句' : '他没留') : '没出声';
  const sum = noted ? `${label}${hm ? ` · ${hm}` : ''} · ${what}` : label ? `${label}${hm ? ` · ${hm}` : ''} · 他没出声` : `他没出声${hm ? ` · ${hm}` : ''}`;
  const flip = () => setOpen((o) => !o);
  const toggle = () => { if (!window.getSelection()?.toString()) flip(); };
  const small = wrote ? (noted ? '留给自己的' : '没发给你') : noted ? '他没留' : '没出声';
  return (
    <CallLine kind={kind} label={label} at={at} sum={sum} cls="has-ghost">
      <div className="ghost">
        <GhostFace />
        <div className="ghost-col">
          <div className="ghost-item" data-item={turn.id}>
            {open ? <div className="quiet-body">{steps.length ? <TurnBody steps={steps} /> : <p className="quiet-empty">什么也没写。</p>}</div>
              : wrote ? <div className="ghost-b" onClick={toggle}><span className="ghost-t">{text}</span></div> : null}
          </div>
          {wrote || open
            ? <button type="button" className="call-what ghost-what" aria-expanded={open} aria-label={sum} onClick={flip}><span>{small}</span><Chev /></button>
            : <button type="button" className="ghost-b empty" aria-expanded={open} aria-label={sum} onClick={flip}><span>{small}</span><Chev /></button>}
        </div>
      </div>
      <MarkLines marks={marks} onDelete={onUnmark} />
    </CallLine>
  );
}

export function foldGroups(items: Item[]): {groups: Map<number, {from: number; lines: string[]}>; hidden: Set<number>} {
  const groups = new Map<number, {from: number; lines: string[]}>(), hidden = new Set<number>();
  items.forEach((it, i) => {
    if (it.kind !== 'user' || !it.folded?.length) return;
    let want = it.folded.reduce((n, l) => n + Number(/叫醒 (\d+) 次/.exec(l)?.[1] ?? 0), 0), from = i;
    for (let j = i - 1; j >= 0 && want > 0; j--) {
      const x = items[j];
      if (x.kind === 'user' && x.origin !== 'wake') break;
      from = j;
      if (x.kind === 'user') want--;
    }
    if (from === i) return;
    groups.set(i, {from, lines: it.folded});
    for (let j = from; j < i; j++) hidden.add(j);
  });
  return {groups, hidden};
}

export const matchOver = (x: Item | undefined): boolean => x?.kind === 'user' && x.origin === 'poker' && x.text.includes('这一场打完了');
const matchResult = (text: string) => { const m = /这一场打完了[^：]*：一共 (\d+) 手，([^（，。]+)/.exec(text); return m ? `${m[1]} 手，${m[2]}` : null; };

export function pokerRuns(items: Item[]): {runs: Map<number, number>; hidden: Set<number>} {
  const runs = new Map<number, number>(), hidden = new Set<number>();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== 'user' || it.origin !== 'poker' || matchOver(it)) continue;
    let j = i + 1;
    while (j < items.length && (items[j].kind !== 'user' || ((items[j] as UserItem).origin === 'poker' && !matchOver(items[j])))) j++;
    runs.set(i, j);
    for (let k = i + 1; k < j; k++) hidden.add(k);
    i = j - 1;
  }
  return {runs, hidden};
}

export function groupRuns(items: Item[]): {runs: Map<number, number>; hidden: Set<number>} {
  const runs = new Map<number, number>(), hidden = new Set<number>();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== 'user' || it.origin !== 'group') continue;
    let j = i + 1;
    while (j < items.length && (items[j].kind !== 'user' || (items[j] as UserItem).origin === 'group')) j++;
    runs.set(i, j);
    for (let k = i + 1; k < j; k++) hidden.add(k);
    i = j - 1;
  }
  return {runs, hidden};
}

function GroupRun({items, children, open: start = false}: {items: Item[]; children: ReactNode; open?: boolean}) {
  const [open, setOpen] = useState(start);
  const calls = items.filter((x) => x.kind === 'user').length;
  const said = items.filter((x) => x.kind === 'turn' && !isQuietTurn(x)).length;
  const span = spanOf(items);
  const what = `叫了他 ${calls} 次${said ? ` · 他在群里说了 ${said} 句` : ' · 他没说话'}`;
  return (
    <CallLine kind="group" label="群聊" span={span} what={what} sum={`群聊${span.plain ? ` · ${span.plain}` : ''} · ${what}`} open={open} onToggle={() => setOpen((o) => !o)} title="群里说的话在「群聊」里">
      {open && <ol className="msg-list call-run">{children}</ol>}
    </CallLine>
  );
}

function PokerRun({items, line, children, open: start = false}: {items: Item[]; line: string | null; children: ReactNode; open?: boolean}) {
  const [open, setOpen] = useState(start);
  const calls = items.filter((x) => x.kind === 'user').length;
  const said = items.reduce((n, x) => n + (x.kind === 'turn' ? x.steps.filter((s) => s.kind === 'tool' && /poker_act$/.test(s.name) && typeof (s.input as {say?: unknown} | null)?.say === 'string').length : 0), 0);
  const span = spanOf(items);
  const what = `叫了他 ${calls} 次${said ? ` · 他在牌桌上说了 ${said} 句` : ''}`;
  return (
    <CallLine kind="poker" label="德扑" span={span} what={what} sum={`德扑${span.plain ? ` · ${span.plain}` : ''} · ${what}`} open={open} onToggle={() => setOpen((o) => !o)} title={line ? 'DD 的上下文里这一场只剩一行' : '在牌桌页面上打的'}>
      {open && (
        <>
          {line && <p className="quiet-empty call-note" style={{whiteSpace: 'pre-line'}}>他那里只留了这一行：{line.replace(/^〔外壳收起：/, '').replace(/。?原文在 history。〕$|〕$/, '')}</p>}
          <ol className="msg-list call-run">{children}</ol>
        </>
      )}
    </CallLine>
  );
}

function FoldedWakes({lines, items, children, open: start = false}: {lines: string[]; items: Item[]; children: ReactNode; open?: boolean}) {
  const [open, setOpen] = useState(start);
  const sum = lines.map((l) => l.replace(/^〔外壳收起：/, '').replace(/。?原文在 history。〕$|〕$/, '')).join('；');
  const calls = items.filter((x) => x.kind === 'user').length;
  const turns = items.filter((x): x is TurnItem => x.kind === 'turn');
  const quiet = turns.filter((x) => isQuietTurn(x)).length, spoke = turns.length - quiet;
  const what = !spoke ? (calls > 1 ? '都没出声' : '没出声') : [quiet ? `${quiet} 次没出声` : '', `${spoke} 次说了话`].filter(Boolean).join(' · ');
  return (
    <CallLine kind="wake" label={calls > 1 ? `叫醒 ${calls} 次` : '叫醒'} span={spanOf(items)} sum={`收起了 · ${sum}`} cls={`has-ghost${open ? ' open' : ''}`}>
      <div className="ghost">
        <GhostFace />
        <div className="ghost-col">
          <span className={calls > 1 ? 'ghost-stack' : 'ghost-one'}>
            <button type="button" className="ghost-b empty" aria-expanded={open} aria-label={`收起了 · ${sum}`} title={`DD 的上下文里这一段只剩一行：${sum}`} onClick={() => setOpen((o) => !o)}>
              <span>{what}</span><Chev />
            </button>
          </span>
        </div>
      </div>
      {open && <ol className="msg-list call-run">{children}</ol>}
    </CallLine>
  );
}

export type CallKind = 'wake' | 'alarm' | 'mail' | 'host' | 'shell' | 'garden' | 'group' | 'poker';
const hhmm = (t: number) => time(t).slice(-8, -3);
const callTime = (t: number) => (typeof document !== 'undefined' && document.documentElement.dataset.shell === 'white') ? msgTime(t) : hhmm(t);
function spanOf(items: Item[]): {shown: string; plain: string} {
  const ats = items.map((x) => x.at).filter((t): t is number => t !== null);
  if (!ats.length) return {shown: '', plain: ''};
  const a0 = Math.min(...ats), a1 = Math.max(...ats);
  if (hhmm(a0) === hhmm(a1)) return {shown: callTime(a0), plain: hhmm(a0)};
  return {shown: `${callTime(a0)}–${hhmm(a1)}`, plain: `${hhmm(a0)}–${hhmm(a1)}`};
}

const Chev = () => <svg className="call-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

function CallIcon({kind}: {kind: CallKind}) {
  const d = {
    wake: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
    alarm: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M4 5l3-2.5M20 5l-3-2.5',
    mail: 'M3.5 6.5h17v11h-17zM4 7l8 6 8-6',
    host: 'M4 6h16v12H4zM7.5 10l2.5 2-2.5 2M12.5 14h4',
    shell: 'M5 19h4L19.5 8.5a2.1 2.1 0 0 0-3-3L6 16zM14.5 7.5l2 2',
    garden: 'M6 18c0-7 5-12 13-12 0 8-5 13-12 13M6 18l6-6',
    group: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.5-3.5 2.6-5.5 5.5-5.5s5 2 5.5 5.5M16 5.3a3 3 0 0 1 0 5.4M17 13.7c2 .5 3.2 2.3 3.5 5.3',
    poker: 'M12 3.5c3 3.3 7 5.6 7 9.3a3.6 3.6 0 0 1-6.2 2.4L14 20h-4l1.2-4.8A3.6 3.6 0 0 1 5 12.8c0-3.7 4-6 7-9.3z',
  }[kind];
  return <svg className="call-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

function CallLine({kind, label, at = null, span, what, sum, open = false, onToggle, title, cls = '', children}: {kind: CallKind; label: string | null; at?: number | null;
  span?: {shown: string; plain: string}; what?: string; sum?: string; open?: boolean; onToggle?: () => void; title?: string; cls?: string; children?: ReactNode}) {
  const when = span ? span.shown : at ? callTime(at) : '';
  const plain = span ? span.plain : at ? hhmm(at) : '';
  return (
    <div className={`call${open ? ' open' : ''}${what ? ' has-what' : ''}${cls ? ` ${cls}` : ''}`} role="note" aria-label={sum ?? `${label}${plain ? ` · ${plain}` : ''}`}>
      {label && <div className="call-head"><CallIcon kind={kind} /><span>{label}</span>{when && <time>{when}</time>}</div>}
      {what && (
        <button type="button" className="call-what" aria-expanded={open} aria-label={sum} title={title} onClick={onToggle}>
          <span>{what}</span><Chev />
        </button>
      )}
      {children}
    </div>
  );
}

function RelayLine({m, busy, onRewind, sender}: {m: UserItem; busy: boolean; onRewind: (uuid: string, t: string | null, onKept?: (t: string) => void) => Promise<void>; sender?: {from: string; body: string}}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const {from, body} = sender ?? relaySender(m.text);
  return (
    <div className={`proc relay${open ? ' open' : ''}`} role="note" aria-label={`「${from}」来消息`}>
      <button type="button" className="proc-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="proc-caret" aria-hidden="true">▶</span>
        <span className="proc-sum">「{from}」来消息{m.at ? ` · ${callTime(m.at)}` : ''}</span>
      </button>
      {open && (
        <div className="proc-steps relay-body">
          <div className="msg-body"><SafeMarkdown text={body} /></div>
          <AddedLines m={m} />
          {m.rewindable && (
            <p className="relay-acts">
              <button type="button" className="link-btn" disabled={working || busy} title="这条和它之后的对话从 DD 的上下文里撤掉"
                onClick={async () => { setWorking(true); setErr(null); try { await onRewind(m.id, null); } catch (e) { setErr((e as Error).message); } finally { setWorking(false); } }}>
                {working ? '处理中…' : '撤回'}
              </button>
            </p>
          )}
        </div>
      )}
      {err && <p className="msg-error warn" role="alert">{err}</p>}
    </div>
  );
}
