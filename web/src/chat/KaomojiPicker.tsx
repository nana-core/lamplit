import {useEffect, useRef, useState} from 'react';
import {ApiError, api} from '../api';
import type {KaomojiMine} from '../types';
import {MINE, dropRecent, loadRecent, mergeKaomoji, pushRecent} from './kaomoji';

interface Props {
  disabled: boolean;
  onPick: (k: string) => void;
}

const RECENT = '最近';

export function KaomojiPicker({disabled, onPick}: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => loadRecent());
  const [mine, setMine] = useState<KaomojiMine | null>(null);
  const [tab, setTab] = useState<string>(() => (loadRecent().length ? RECENT : ''));
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    api.kaomoji().then(setMine).catch(() => {  });
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  function close() { setOpen(false); setEditing(false); setErr(null); }

  const {groups, builtin} = mergeKaomoji(mine);
  const tabs = [
    ...(recent.length ? [{name: RECENT, items: recent}] : []),
    ...groups.filter((g) => g.items.length > 0 || editing || g.name === tab),
  ];
  const shown = tabs.find((g) => g.name === tab) ?? tabs[0];
  const target = shown.name === RECENT ? MINE : shown.name;

  function pick(k: string) {
    if (editing) return;
    setRecent(pushRecent(k));
    close();
    onPick(k);
  }
  async function save(p: Promise<KaomojiMine>) {
    setErr(null);
    try { setMine(await p); return true; }
    catch (e) {
      const code = e instanceof ApiError ? e.code : (e as Error).message;
      setErr(code === 'INVALID_KAOMOJI' ? '要一行、80 个字以内' : code === 'TOO_MANY' ? '改动太多了，存不下' : `没存上：${code}`);
      return false;
    }
  }
  function remove(k: string) {
    if (shown.name === RECENT) { setRecent(dropRecent(k)); return; }
    void save(api.kaomojiDelete(shown.name, k, builtin(shown.name, k)));
  }
  async function add() {
    const t = draft.trim();
    if (!t) return;
    if (await save(api.kaomojiAdd(target, t))) { setDraft(''); setTab(target); }
  }

  return (
    <div className="kao" ref={box}>
      <button type="button" className="btn attach-btn kao-btn" aria-label="颜文字" title="颜文字" aria-expanded={open} disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M8.6 10.2h.01M15.4 10.2h.01" /><path d="M8.8 14c.9 1.2 2 1.8 3.2 1.8s2.3-.6 3.2-1.8" /></svg>
      </button>
      {open && (
        <div className={`kao-panel${editing ? ' editing' : ''}`} role="dialog" aria-label="选一个颜文字">
          <div className="kao-head">
            <div className="kao-tabs" role="tablist">
              {tabs.map((g) => (
                <button key={g.name} type="button" role="tab" aria-selected={g.name === shown.name} className={g.name === shown.name ? 'on' : ''}
                  onClick={() => setTab(g.name)}>{g.name}</button>
              ))}
            </div>
            <button type="button" className={`kao-edit${editing ? ' on' : ''}`} aria-pressed={editing} onClick={() => { setEditing((x) => !x); setErr(null); }}>
              {editing ? '完成' : '编辑'}
            </button>
          </div>
          <div className="kao-grid" role="tabpanel" aria-label={shown.name}>
            {shown.items.length === 0 && <p className="kao-empty">{editing ? '这里还空着，在下面加一个' : '这里还空着'}</p>}
            {shown.items.map((k) => (
              <span key={k} className="kao-cell">
                <button type="button" className="kao-item" onClick={() => pick(k)} tabIndex={editing ? -1 : 0}>{k}</button>
                {editing && <button type="button" className="kao-x" aria-label={`删掉 ${k}`} onClick={() => remove(k)}>×</button>}
              </span>
            ))}
          </div>
          {editing && (
            <div className="kao-add">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="粘贴一个颜文字" aria-label="新的颜文字" maxLength={200}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }} />
              <button type="button" disabled={!draft.trim()} onClick={() => void add()}>加到「{target}」</button>
            </div>
          )}
          {err && <p className="kao-err" role="alert">{err}</p>}
        </div>
      )}
    </div>
  );
}
