import {useCallback, useEffect, useRef, useState} from 'react';
import {useKeyboardInset, useNarrow} from '../mobile';
import {isWhite} from '../theme';
import {useAvatars} from '../ui/Avatars';

type Who = 'nana' | 'dd';
interface Legal { fold: boolean; check: boolean; call: number | null; raise: {min: number; max: number} | null }
interface Step { street: string; who: Who; action: string; amount?: number; allin?: boolean }
interface Shown { name: string; cards: string[]; holeCards?: string[] }
interface Result { how: 'fold' | 'showdown'; winner: Who | null; won: number; net: Record<Who, number>; hands?: Record<Who, Shown> }
interface Hand {
  no: number; button: Who; street: string; board: string[]; pot: number; bets: Record<Who, number>; toAct: Who | null;
  hole: Partial<Record<Who, string[]>>; log: Step[]; legal: Legal | null; result: Result | null;
}
interface Match {
  matchId: string; blinds: {sb: number; bb: number}; stacks: Record<Who, number>; handNo: number; over: boolean; winner: Who | null;
  endedEarly?: boolean; startStack: number; startedAt: number; startedBy?: Who; hand: Hand | null; results: {no: number; how: string; winner: Who | null; won: number}[];
}
interface Talk { who: Who; text: string; at: number; hand: number }
interface Past { id: string; startedAt: number; endedAt: number | null; hands: number; winner: Who | null; endedEarly: boolean; stacks: Record<Who, number>; startStack: number; said: number }
export interface PokerView {
  version: number; match: Match | null; talk: Talk[]; call: {state: 'idle' | 'waiting' | 'calling' | 'missed' | 'error'; at?: number; reason?: string};
  ledger: {matches: number; nana: number; dd: number; nanaNet: number}; past: Past[];
}

class HttpError extends Error { constructor(public status: number, public code: string, message?: string) { super(message ?? code); } }
async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/ui/api' + path, {method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', signal,
    headers: {'x-dd-ui': '1', ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const b = await res.json().catch(() => ({})) as {error?: string; message?: string};
  if (!res.ok) throw new HttpError(res.status, b.error ?? `HTTP_${res.status}`, b.message);
  return b as T;
}

const SUIT: Record<string, string> = {s: '♠', h: '♥', d: '♦', c: '♣'};
const rankOf = (c: string) => (c[0] === 'T' ? '10' : c[0]);
const red = (c: string) => c[1] === 'h' || c[1] === 'd';
const STREET: Record<string, string> = {preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌'};

export function Card({c, back = false, small = false}: {c?: string; back?: boolean; small?: boolean}) {
  if (back || !c) return <span className={`card back${small ? ' small' : ''}`} aria-label="背面的牌" />;
  return (
    <span className={`card${red(c) ? ' red' : ''}${small ? ' small' : ''}`} aria-label={`${rankOf(c)}${SUIT[c[1]]}`}>
      <b>{rankOf(c)}</b><i>{SUIT[c[1]]}</i>
    </span>
  );
}

export function resultLine(r: Result) {
  if (r.how === 'fold') return r.winner === 'nana' ? `DD 弃牌，你收了 ${r.won}` : `你弃牌，DD 收了 ${r.won}`;
  const h = r.hands!;
  if (r.winner === null) return `平分 ${r.won}：都是${h.nana.name}`;
  const w = r.winner, l: Who = w === 'nana' ? 'dd' : 'nana';
  return `${w === 'nana' ? '你' : 'DD'}赢了 ${r.won}：${h[w].name}${h[w].name === h[l].name ? '（踢脚大）' : ` 对 ${h[l].name}`}`;
}

const MOVE: Record<string, string> = {fold: '弃牌', check: '过牌', call: '跟', bet: '下注', raise: '加注到', sb: '下小盲', bb: '下大盲'};
function lastMove(h: Hand): string {
  const s = [...h.log].reverse().find((x) => x.action !== 'return');
  if (!s) return '';
  return `${s.who === 'dd' ? 'DD' : '你'} ${MOVE[s.action] ?? s.action}${s.amount !== undefined && s.action !== 'check' && s.action !== 'fold' ? ` ${s.amount}` : ''}${s.allin ? '（全下）' : ''}`;
}

function quick(h: Hand, L: Legal) {
  if (!L.raise) return [];
  const toCall = L.call ?? 0, cur = Math.max(h.bets.nana, h.bets.dd), middle = h.pot + h.bets.nana + h.bets.dd;
  const clamp = (n: number) => Math.min(L.raise!.max, Math.max(L.raise!.min, Math.round(n)));
  const out: {label: string; to: number}[] = [];
  for (const [label, f] of [['½ 池', 0.5], ['1 池', 1]] as const) {
    const to = clamp(cur + (middle + toCall) * f);
    if (!out.some((x) => x.to === to)) out.push({label, to});
  }
  out.push({label: '全下', to: L.raise.max});
  return out;
}

function CallState({v, onRetry}: {v: PokerView; onRetry: () => void}) {
  const h = v.match?.hand;
  const st = v.call.state;
  if (st === 'missed' || st === 'error') {
    return <div className="state warn">他没接上：{v.call.reason ?? '不知道为什么'} <button type="button" className="link" onClick={onRetry}>再叫他一次</button></div>;
  }
  if (!h || h.result || h.toAct !== 'dd') return null;
  return <div className="state thinking">{st === 'waiting' ? 'DD 在忙别的，等他空下来…' : 'DD 在想'}<span className="dots"><i>.</i><i>.</i><i>.</i></span></div>;
}

export function Poker() {
  const [v, setV] = useState<PokerView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [auth, setAuth] = useState(true);
  const [raiseTo, setRaiseTo] = useState('');
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const version = useRef(-1);
  const phone = useNarrow() && isWhite();
  const [talkOpen, setTalkOpen] = useState(false);
  useKeyboardInset();

  const take = useCallback((x: PokerView) => { if (x.version >= version.current) { version.current = x.version; setV(x); } }, []);
  useEffect(() => {
    const ac = new AbortController();
    let stop = false;
    (async () => {
      for (let first = true; !stop; first = false) {
        try {
          take(await call<PokerView>(first ? '/poker' : `/poker?since=${version.current}`, undefined, ac.signal));
          setErr(null);
        } catch (e) {
          if (stop) return;
          if (e instanceof HttpError && e.status === 401) { setAuth(false); return; }
          setErr('连不上外壳，过一会儿再试');
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })();
    return () => { stop = true; ac.abort(); };
  }, [take]);

  const h = v?.match?.hand ?? null;
  const L = h?.legal ?? null;
  const turnKey = h ? `${h.no}:${h.log.length}` : '';
  useEffect(() => { setRaiseTo(L?.raise ? String(L.raise.min) : ''); }, [turnKey]);
  const raiseN = /^\d+$/.test(raiseTo.trim()) ? Number(raiseTo.trim()) : null;
  const raiseOk = !!L?.raise && raiseN !== null && raiseN >= L.raise.min && raiseN <= L.raise.max;

  const post = async (path: string, body: unknown = {}) => {
    setBusy(true);
    try { take(await call<PokerView>(path, body)); setErr(null); }
    catch (e) { if (e instanceof HttpError && e.status === 401) setAuth(false); else setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const act = (action: string, amount?: number) => post('/poker/act', {action, ...(amount !== undefined ? {amount} : {})});
  const sendSay = async (e: React.FormEvent) => { e.preventDefault(); const t = say.trim(); if (!t) return; setSay(''); await post('/poker/say', {text: t}); };

  if (!auth) return <main className="poker"><div className="lobby"><h1>德扑</h1><p>这个浏览器还没登录。先打开 <a href="/">聊天页面</a> 登录，再回来。</p></div></main>;
  if (!v) return <main className="poker"><div className="lobby"><p className="muted">{err ?? '摆桌子…'}</p></div></main>;

  const m = v.match;
  const L2 = v.ledger;
  const ledger = L2.matches ? `打了 ${L2.matches} 场 · 你赢 ${L2.nana} · DD 赢 ${L2.dd} · 累计你 ${L2.nanaNet >= 0 ? '+' : ''}${L2.nanaNet}` : '还没打过';
  const talkNow = (w: Who) => {
    if (phone) return null;
    if (isWhite() && (!m || m.over || m.hand?.result)) return null;
    const t = v.talk.filter((x) => x.who === w && m && x.hand === m.handNo).at(-1); return t?.text ?? null;
  };

  return (
    <main className={`poker${m ? ' playing' : ''}`}>
      <header className="bar">
        <a className="back" href="/">‹ 聊天</a>
        <h1>德扑</h1>
        {m && !m.over && m.startedBy === 'dd' && <span className="by">DD 开的</span>}
        <span className="ledger" title="总账">{ledger}</span>
        {phone && m && (
          <button type="button" className="pk-talk-btn" aria-label="这一场说的话" title="这一场说的话" onClick={() => setTalkOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z" /></svg>
          </button>
        )}
      </header>

      {!m ? (
        <div className="lobby">
          <p>和 DD 单挑。各 2000 分，盲注 10/20。</p>
          <button type="button" className="big" disabled={busy} onClick={() => void post('/poker/start')}>开一场</button>
          {!!v.past.length && <Past past={v.past} />}
        </div>
      ) : (
        <div className="play">
          <div className="main">
          <section className="table" aria-label="牌桌">
            <Seat who="dd" m={m} h={h} talk={talkNow('dd')} />
            {phone && <TableSay who="dd" recent={v.talk.slice(-2)} onOpen={() => setTalkOpen(true)} />}
            <div className="middle">
              <div className="board" aria-label="公共牌">
                {[0, 1, 2, 3, 4].map((i) => (h?.board[i] ? <Card key={i} c={h.board[i]} /> : <span key={i} className="card slot" aria-hidden="true" />))}
              </div>
              <div className="pot">底池 {h ? (h.result ? h.result.won : h.pot + h.bets.nana + h.bets.dd) : 0}{h && !h.result && <span className="street"> · {STREET[h.street]}</span>}</div>
            </div>
            {phone && <TableSay who="nana" recent={v.talk.slice(-2)} onOpen={() => setTalkOpen(true)} />}
            <Seat who="nana" m={m} h={h} talk={talkNow('nana')} />
          </section>

          <section className="controls" aria-label="操作">
            {isWhite() ? (
              <div className="wstate">{err ? <span className="warn">{err}</span>
                : v.call.state === 'missed' || v.call.state === 'error' || (h && !h.result && h.toAct === 'dd') ? <CallState v={v} onRetry={() => void post('/poker/retry')} />
                : m.over ? <span className="res">这一场打完了：{m.winner === 'nana' ? '你赢了' : m.winner === 'dd' ? 'DD 赢了' : '打平了'}（你 {m.stacks.nana}，DD {m.stacks.dd}），{m.handNo} 手</span>
                : h?.result ? <span className="res">第 {h.no} 手：{resultLine(h.result)}</span>
                : h ? <span>{lastMove(h)}</span> : null}</div>
            ) : <>
            {err && <div className="state warn">{err}</div>}
            <CallState v={v} onRetry={() => void post('/poker/retry')} />
            {h?.result && (
              <div className={`state result ${h.result.winner === 'nana' ? 'win' : h.result.winner === 'dd' ? 'lose' : ''}`}>第 {h.no} 手：{resultLine(h.result)}</div>
            )}
            {m.over && (
              <div className="state result">这一场打完了{m.endedEarly ? '（你说先到这）' : ''}：{m.winner === 'nana' ? '你赢了' : m.winner === 'dd' ? 'DD 赢了' : '打平了'}（你 {m.stacks.nana}，DD {m.stacks.dd}），一共 {m.handNo} 手。</div>
            )}
            </>}

            {L && h && (
              <div className="acts">
                <button type="button" className="fold" disabled={busy} onClick={() => void act('fold')}>弃牌</button>
                {L.check ? <button type="button" disabled={busy} onClick={() => void act('check')}>过牌</button>
                  : <button type="button" disabled={busy} onClick={() => void act('call')}>跟 {L.call}{L.call === m.stacks.nana ? '（全下）' : ''}</button>}
                {L.raise && (
                  <form className="raise" onSubmit={(e) => { e.preventDefault(); if (raiseOk && !busy) void act('raise', raiseN!); }}>
                    <div className="quick">{quick(h, L).map((q) => <button key={q.label} type="button" className={raiseN === q.to ? 'on' : ''} onClick={() => setRaiseTo(String(q.to))}>{q.label}</button>)}</div>
                    <label className="to">
                      <span>{Math.max(h.bets.nana, h.bets.dd) === 0 ? '下注' : '加注到'}</span>
                      <input type="text" inputMode="numeric" value={raiseTo} aria-label="加注到多少" aria-invalid={!raiseOk}
                        onChange={(e) => setRaiseTo(e.target.value.replace(/[^\d]/g, ''))} onFocus={(e) => e.target.select()} />
                    </label>
                    <button type="submit" className="go" disabled={busy || !raiseOk}>
                      {!raiseOk ? `${L.raise.min}～${L.raise.max}` : raiseN === L.raise.max ? `全下 ${raiseN}` : `${Math.max(h.bets.nana, h.bets.dd) === 0 ? '下注' : '加注到'} ${raiseN}`}
                    </button>
                  </form>
                )}
              </div>
            )}

            {h?.result && !m.over && (
              <div className="acts">
                <button type="button" className="go" disabled={busy} onClick={() => void post('/poker/next')}>下一手</button>
                {h.result.how === 'fold' && <button type="button" disabled={busy} onClick={() => void post('/poker/show')}>给他看我的牌</button>}
                <button type="button" className="quiet" disabled={busy} onClick={() => { if (confirm('这一场就打到这？')) void post('/poker/end'); }}>结束这一场</button>
              </div>
            )}
            {m.over && <div className="acts"><button type="button" className="go big" disabled={busy} onClick={() => void post('/poker/start')}>再开一场</button></div>}
          </section>
          </div>

          <aside className="chat" aria-label="说话">
            {!phone && <TalkList talk={v.talk} hand={m.over ? undefined : m.handNo} />}
            <form className="say" onSubmit={(e) => void sendSay(e)}>
              <input value={say} onChange={(e) => setSay(e.target.value)} maxLength={300} placeholder="说一句（他下次出手时看到）" aria-label="说一句" />
              <button type="submit" disabled={busy || !say.trim()}>说</button>
            </form>
          </aside>
          {phone && talkOpen && (
            <div className="pk-sheet" onClick={() => setTalkOpen(false)}>
              <div className="pk-sheet-box" role="dialog" aria-label="这一场说的话" onClick={(e) => e.stopPropagation()}>
                <header><b>这一场说的话</b><button type="button" aria-label="关上" onClick={() => setTalkOpen(false)}>×</button></header>
                <TalkList talk={v.talk} hand={m.over ? undefined : m.handNo} />
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

function Seat({who, m, h, talk}: {who: Who; m: Match; h: Hand | null; talk: string | null}) {
  const {urls} = useAvatars();
  const cards = h?.hole[who];
  const bet = h?.bets[who] ?? 0;
  const won = h?.result && h.result.winner === who;
  const best = h?.result?.hands?.[who];
  return (
    <div className={`seat ${who}${h?.toAct === who ? ' turn' : ''}${won ? ' won' : ''}`}>
      {talk && !isWhite() && <div className="bubble">{talk}</div>}
      <div className="who">
        <img src={urls[who]} alt="" />
        <span className="name">{who === 'dd' ? 'DD' : '你'}</span>
        {h && <span className={`blind ${h.button === who ? 'sb' : 'bb'}`} title={h.button === who ? '庄家，下小盲' : '下大盲'}>{h.button === who ? '小盲' : '大盲'}</span>}
        <span className="stack">{m.stacks[who]}</span>
      </div>
      <div className="hole">
        {h ? (cards ? cards.map((c) => <Card key={c} c={c} />) : [<Card key="a" back />, <Card key="b" back />]) : null}
        {talk && isWhite() && <button type="button" className="saydots" title={who === 'dd' ? '他说了一句' : '你说了一句'}
          onClick={() => window.dispatchEvent(new CustomEvent('dd-poker-said', {detail: who}))}><i /><i /><i /></button>}
      </div>
      {best && <div className="best">{best.name}</div>}
      {bet > 0 && <div className="bet">{bet}</div>}
    </div>
  );
}

function TableSay({who, recent, onOpen}: {who: Who; recent: Talk[]; onOpen: () => void}) {
  const mine = recent.filter((t) => t.who === who);
  if (!mine.length) return null;
  return (
    <div className={`tsay ${who}`}>
      {mine.map((t) => <button type="button" key={`${t.at}:${t.text}`} className="tsay-b" onClick={onOpen}><span>{t.text}</span></button>)}
    </div>
  );
}

function TalkList({talk, hand}: {talk: Talk[]; hand?: number}) {
  const box = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [talk.length]);
  const seen = useRef(talk.length);
  const [flash, setFlash] = useState(-1);
  useEffect(() => {
    if (talk.length > seen.current) { setFlash(talk.length - 1); const t = setTimeout(() => setFlash(-1), 900); seen.current = talk.length; return () => clearTimeout(t); }
    seen.current = talk.length;
  }, [talk.length]);
  useEffect(() => {
    const on = (e: Event) => {
      const who = (e as CustomEvent<Who>).detail;
      const i = talk.map((t, j) => (t.who === who && t.hand === hand ? j : -1)).filter((j) => j >= 0).pop();
      box.current?.querySelectorAll('li:not(.empty)')[i ?? -1]?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    };
    window.addEventListener('dd-poker-said', on);
    return () => window.removeEventListener('dd-poker-said', on);
  }, [talk, hand]);
  const last = talk.length - 1;
  return (
    <ol className="talk" aria-label="这一场说的话" ref={box}
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}>
      {!talk.length && <li className="empty">这一场还没人说话</li>}
      {talk.map((t, i) => (
        <li key={i} className={`${t.who}${i === flash ? ' flash' : ''}${i === last && t.hand === hand ? ' last' : ''}`}>
          {(i === 0 || talk[i - 1].hand !== t.hand) && <span className="hand">第 {t.hand} 手</span>}
          <b>{t.who === 'nana' ? '你' : 'DD'}</b><span className="t">{t.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Past({past}: {past: Past[]}) {
  const day = (t: number) => new Date(t).toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});
  return (
    <ol className="past" aria-label="打过的">
      {[...past].reverse().map((x) => (
        <li key={x.id}><span>{day(x.startedAt)}</span><span>{x.hands} 手</span>
          <span className={x.winner === 'nana' ? 'win' : x.winner === 'dd' ? 'lose' : ''}>{x.winner === 'nana' ? '你赢' : x.winner === 'dd' ? 'DD 赢' : '平'}（{x.stacks.nana}:{x.stacks.dd}）</span></li>
      ))}
    </ol>
  );
}
