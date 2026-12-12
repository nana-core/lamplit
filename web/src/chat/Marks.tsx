import {useEffect, useRef, useState, type RefObject} from 'react';
import {api} from '../api';
import type {MarkView} from '../types';

export const NANA_MARKS = [
  {mark: '喜欢', icon: '♡', hint: '喜欢这段'},
  {mark: '意外', icon: '✦', hint: '没想到'},
  {mark: '漏了', icon: '?', hint: '他该想起来没想起来，或者想错了'},
];
const iconOf = (mark: string) => NANA_MARKS.find((m) => m.mark === mark)?.icon ?? '·';
const short = (s: string, n = 40) => { const a = Array.from(s.replace(/\s+/g, ' ').trim()); return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join(''); };

export function MarkLines({marks, onDelete}: {marks?: MarkView[]; onDelete: (id: number) => void}) {
  if (!marks?.length) return null;
  return (
    <div className="msg-marks">
      {marks.map((m) => (
        <p key={m.id} className={`mark-line${m.by === 'DD' ? ' by-dd' : ''}`}>
          <span className="mark-kind">{m.by === 'DD' ? 'DD 标了 ' : ''}{iconOf(m.mark)} {m.mark}</span>
          <span className="mark-quote">「{short(m.quote)}」</span>
          {m.note && <span className="mark-note">{m.note}</span>}
          {m.by === 'Nana' && <button type="button" className="mark-del" title="撤掉这个标记" aria-label="撤掉这个标记" onClick={() => onDelete(m.id)}>×</button>}
        </p>
      ))}
    </div>
  );
}

type Sel = {item: string; quote: string; x: number; y: number};
const itemOf = (n: Node | null) => ((n instanceof Element ? n : n?.parentElement)?.closest('[data-item]') as HTMLElement | null) ?? null;

export function MarkPicker({root, onMarked}: {root: RefObject<HTMLElement | null>; onMarked: () => void}) {
  const [sel, setSel] = useState<Sel | null>(null);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const notingRef = useRef(false);
  notingRef.current = noting;

  useEffect(() => {
    const read = () => {
      if (notingRef.current) return;
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) { setSel(null); return; }
      const a = itemOf(s.anchorNode), f = itemOf(s.focusNode);
      const quote = s.toString().trim();
      if (!a || a !== f || !root.current?.contains(a) || !quote || Array.from(quote).length > 600) { setSel(null); return; }
      const r = s.getRangeAt(0).getBoundingClientRect();
      setSel({item: a.dataset.item ?? '', quote, x: r.left + r.width / 2, y: r.top});
      setErr(null);
    };
    let t: number | undefined;
    const later = () => { window.clearTimeout(t); t = window.setTimeout(read, 200); };
    document.addEventListener('selectionchange', later);
    const el = root.current;
    el?.addEventListener('scroll', later, {passive: true});
    return () => { document.removeEventListener('selectionchange', later); el?.removeEventListener('scroll', later); window.clearTimeout(t); };
  }, [root]);

  if (!sel) return null;
  const close = () => { setSel(null); setNoting(false); setNote(''); setErr(null); window.getSelection()?.removeAllRanges(); };
  async function pick(mark: string) {
    if (!sel) return;
    setBusy(true); setErr(null);
    try { await api.mark({item: sel.item, quote: sel.quote, mark, ...(note.trim() ? {note: note.trim()} : {})}); close(); onMarked(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const style = coarse ? undefined : {left: Math.min(Math.max(sel.x, 140), window.innerWidth - 140), top: Math.max(8, sel.y - (noting ? 84 : 46))};
  return (
    <div className={`mark-picker${coarse ? ' docked' : ''}`} style={style} role="toolbar" aria-label="标记这段" onMouseDown={(e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}>
      {noting && (
        <input className="mark-note-input" autoFocus maxLength={300} placeholder="附一句（可不填）" value={note} disabled={busy}
          onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') close(); }} />
      )}
      <div className="mark-btns">
        {NANA_MARKS.map((m) => (
          <button key={m.mark} type="button" className="mark-btn" title={m.hint} disabled={busy} onClick={() => void pick(m.mark)}>{m.icon} {m.mark}</button>
        ))}
        {!noting && <button type="button" className="mark-btn subtle" disabled={busy} onClick={() => setNoting(true)}>＋一句</button>}
        <button type="button" className="mark-btn subtle" aria-label="不标" title="不标" onClick={close}>×</button>
      </div>
      {err && <p className="mark-err" role="alert">没标上：{err}</p>}
    </div>
  );
}
