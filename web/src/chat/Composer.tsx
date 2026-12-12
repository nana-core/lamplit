import {useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent} from 'react';
import type {Pending} from '../types';
import {KaomojiPicker} from './KaomojiPicker';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: (text: string, pending: Pending[]) => Promise<void>;
  onStop: () => void;
  busy: boolean;
  lockedReason: string | null;
  lockTitle?: string | null;
  quiet?: boolean;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_PENDING = 8, MAX_IMAGE = 5 * 1024 * 1024, MAX_PDF = 18 * 1024 * 1024, MAX_TEXT = 1024 * 1024;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|ini|log|xml|html?|css|js|mjs|ts|tsx|py|go|rs|java|c|h|cpp|sh|sql|srt|vtt)$/i;
const readAs = (f: File, how: 'dataURL' | 'text') => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onerror = () => reject(new Error('读取失败'));
  r.onload = () => resolve(String(r.result));
  if (how === 'dataURL') r.readAsDataURL(f); else r.readAsText(f);
});
export async function readFiles(files: File[]): Promise<{ok: Pending[]; errors: string[]}> {
  const ok: Pending[] = [], errors: string[] = [];
  for (const f of files) {
    const name = f.name || '未命名';
    try {
      if (IMAGE_TYPES.includes(f.type)) {
        if (f.size > MAX_IMAGE) { errors.push(`图片超过 5 MB：${name}`); continue; }
        ok.push({kind: 'image', name, mediaType: f.type, base64: (await readAs(f, 'dataURL')).replace(/^data:[^,]*,/, ''), size: f.size});
      } else if (f.type === 'application/pdf' || /\.pdf$/i.test(name)) {
        if (f.size > MAX_PDF) { errors.push(`PDF 超过 18 MB：${name}`); continue; }
        ok.push({kind: 'pdf', name, base64: (await readAs(f, 'dataURL')).replace(/^data:[^,]*,/, ''), size: f.size});
      } else if (f.type.startsWith('text/') || f.type === 'application/json' || TEXT_EXT.test(name)) {
        if (f.size > MAX_TEXT) { errors.push(`文本文件超过 1 MB：${name}`); continue; }
        ok.push({kind: 'text', name, text: await readAs(f, 'text'), size: f.size});
      } else errors.push(`不支持这种文件：${name}（图片、PDF、文本可以）`);
    } catch { errors.push(`读不出来：${name}`); }
  }
  return {ok, errors};
}

export function Composer({value, onChange, onSend, onStop, busy, lockedReason, lockTitle = null, quiet = false}: Props) {
  const composing = useRef(false);
  const touch = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const fileInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const boxUsed = useRef(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const latest = useRef(value);
  latest.current = value;
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const disabled = sending || lockedReason !== null;
  const canSend = !disabled && !busy && (value.trim().length > 0 || pending.length > 0);

  async function add(files: File[]) {
    if (!files.length) return;
    const {ok, errors} = await readFiles(files);
    setPending((p) => [...p, ...ok].slice(0, MAX_PENDING));
    setErr(errors.length ? errors.join('；') : null);
  }
  async function submit() {
    if (!canSend) return;
    setSending(true); setErr(null);
    const sent = value, sentFiles = pending;
    try {
      await onSend(sent, sentFiles);
      const now = latest.current;
      onChange(now === sent ? '' : now.startsWith(sent) ? now.slice(sent.length).replace(/^\s+/, '') : now);
      setPending((p) => p.filter((x) => !sentFiles.includes(x)));
    }
    catch (e) { setErr(`没发出去：${(e as Error).message}`); }
    finally { setSending(false); }
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter') return;
    if (!(e.ctrlKey || e.metaKey)) return;
    if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    void submit();
  }
  function insert(k: string) {
    const t = box.current;
    const at = t && boxUsed.current && t.value === value ? [t.selectionStart, t.selectionEnd] : [value.length, value.length];
    onChange(value.slice(0, at[0]) + k + value.slice(at[1]));
    if (touch || !t) return;
    const caret = at[0] + k.length;
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(caret, caret); });
  }
  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...e.clipboardData.files];
    if (files.length) { e.preventDefault(); void add(files); }
  }
  function onDrop(e: DragEvent<HTMLFormElement>) {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    void add([...e.dataTransfer.files]);
  }

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); void submit(); }} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} aria-label="发送消息">
      {lockedReason !== null && (lockTitle
        ? <div className="composer-card" role="status"><i aria-hidden="true" /><b>{lockTitle}</b>{lockedReason && <span>{lockedReason}</span>}</div>
        : lockedReason && <p className="composer-locked" role="status">暂不能发送：{lockedReason}</p>)}
      {err && <p className="composer-locked" role="alert">{err}</p>}
      {pending.length > 0 && (
        <div className="pending-tray" aria-label="要一起发的文件">
          {pending.map((p, i) => (
            <span key={i} className="pending-chip" title={p.name}>
              {p.kind === 'image' ? <img src={`data:${p.mediaType};base64,${p.base64}`} alt={p.name} /> : <span className="pending-file">{p.kind === 'pdf' ? 'PDF' : 'TXT'}</span>}
              <span className="pending-name">{p.name}</span>
              <button type="button" aria-label={`移除 ${p.name}`} onClick={() => setPending((x) => x.filter((_, j) => j !== i))}>×</button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-row">
        <button type="button" className="btn attach-btn" aria-label="加图片或文件" title="加图片或文件（也可以直接粘贴、拖进来）" disabled={disabled} onClick={() => fileInput.current?.click()}>＋</button>
        <input ref={fileInput} type="file" multiple hidden accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/*,.md,.json,.csv"
          onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <KaomojiPicker disabled={disabled} onPick={insert} />
        <label htmlFor="composer-input" className="sr-only">给 DD 的消息</label>
        <textarea
          id="composer-input"
          ref={box}
          onFocus={() => { boxUsed.current = true; }}
          value={value}
          rows={1}
          placeholder={quiet ? '' : touch ? '写给 DD……' : '写给 DD……（Ctrl+Enter 发送，Enter 换行）'}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
        />
        {busy
          ? <button type="button" className="btn stop-btn" onClick={onStop} title="让 DD 停下这一轮">停下</button>
          : <button type="submit" className="btn btn-primary send-btn" disabled={!canSend} aria-busy={sending}>
              <span className="send-label">{sending ? '发送中…' : '发送'}</span>
              <svg className="send-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5 3.5 10.5l7 2.5 2.5 7z" /><path d="M20.5 3.5 10.5 13" /></svg>
            </button>}
      </div>
    </form>
  );
}
