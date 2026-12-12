import {TZ} from '../ui/common';
import {useCallback, useEffect, useRef, useState} from 'react';
import {api, ApiError, type GroupLine, type GroupView} from '../api';
import {SafeMarkdown} from '../ui/SafeMarkdown';
import './home-mumu.css';

const WHO: Record<GroupLine['from'], string> = {nana: '你', dd: 'DD', mumu: '木木'};
export const calledLine = (l: GroupLine) => (l.to?.length ? ` · 叫了 ${l.to.map((m) => WHO[m]).join('、')}` : '');
const hm = (at: string) => new Date(at).toLocaleTimeString('zh-CN', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false});

export function groupState(v: GroupView | null): string {
  if (!v) return '读取中…';
  const who = [v.answering.dd && 'DD', v.answering.mumu && '木木'].filter(Boolean);
  if (who.length) return `${who.join('、')} 在看…`;
  return v.mumuOn ? '你、DD、木木' : '你、DD（在家的木木没开）';
}

export function Group({pollMs = 2500}: {pollMs?: number}) {
  const [v, setV] = useState<GroupView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const load = useCallback(async () => {
    try { setV(await api.group()); setErr(null); }
    catch (e) { setErr(e instanceof ApiError && e.code === 'GROUP_OFF' ? '群聊没开' : '读不到群聊'); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), pollMs); return () => clearInterval(t); }, [load, pollMs]);
  useEffect(() => { const el = list.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [v?.lines.length]);
  const send = async () => {
    const t = draft.trim();
    if (!t || sending) return;
    setSending(true); setSendErr(null);
    try { await api.groupSend(t); setDraft(''); stick.current = true; }
    catch (e) { setSendErr(e instanceof ApiError && e.code === 'EGRESS_BLOCKED' ? '出口不对，先不发' : `没发出去（${e instanceof Error ? e.message : e}）`); }
    finally { setSending(false); void load(); }
  };
  const lines = v?.lines ?? [];
  return (
    <section className="hm grp" aria-label="群聊">
      <div className="hm-head"><b>群聊</b><small>{groupState(v)}</small></div>
      <div className="hm-list grp-list" ref={list} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {!lines.length && v && <p className="muted hm-empty">还没人说话。@DD、@木木 叫谁谁回；不 @ 就是刚才跟你说话的那个回，刚开头两个都叫。没被叫的下次被叫时也会看到。只跟木木说的去「木木」那一栏。</p>}
        {lines.map((l) => (
          <div key={l.id} className={`hm-msg ${l.from === 'nana' ? 'hm-nana' : `hm-mumu grp-${l.from}`}`}>
            <span className="hm-who">{WHO[l.from]} · {hm(l.at)}{calledLine(l)}</span>
            <div className="hm-body">{l.from === 'nana' ? l.text : <SafeMarkdown text={l.text} />}</div>
          </div>
        ))}
        {!!v?.held && <p className="muted grp-held" role="note">他俩说了 {v.cap / 2} 个来回，停下等你开口（后面 {v.held} 句等你说话时一起给他们）</p>}
      </div>
      {err && <p className="hm-err">{err}</p>}
      {sendErr && <p className="hm-err" role="alert">{sendErr}</p>}
      <form className="hm-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea value={draft} rows={2} placeholder="在群里说…" onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void send(); } }} />
        <button type="submit" disabled={sending || !draft.trim()}>发</button>
      </form>
    </section>
  );
}
