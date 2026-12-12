import {TZ} from '../ui/common';
import {Fragment, useCallback, useEffect, useRef, useState} from 'react';
import {api, ApiError, type HomeMumuAttachment, type HomeMumuItem, type HomeMumuView} from '../api';
import {SafeMarkdown} from '../ui/SafeMarkdown';
import './home-mumu.css';

export const peerName = (n: string | undefined) => (n && /^dd-[0-9a-f]{1,4}$/i.test(n) ? 'DD' : n || '别的窗口');
const hm = (at: string | null) => (at ? new Date(at).toLocaleTimeString('zh-CN', {timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false}) : '');

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_PENDING = 8, MAX_IMAGE = 5 * 1024 * 1024, MAX_FILE = 18 * 1024 * 1024, MAX_TOTAL = 28 * 1024 * 1024;
type Pending = HomeMumuAttachment & {size: number};
const dataOf = (f: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onerror = () => reject(new Error('读取失败'));
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
  r.readAsDataURL(f);
});
export const sizeText = (n: number | null | undefined) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export async function readMumuFiles(files: File[], have: Pending[] = []): Promise<{ok: Pending[]; errors: string[]}> {
  const ok: Pending[] = [], errors: string[] = [];
  let total = have.reduce((n, p) => n + p.size, 0);
  for (const f of files) {
    const name = f.name || '未命名';
    const image = IMAGE_TYPES.includes(f.type);
    if (have.length + ok.length >= MAX_PENDING) { errors.push(`一次最多 ${MAX_PENDING} 个：${name} 没加上`); continue; }
    if (image && f.size > MAX_IMAGE) { errors.push(`图片超过 5 MB：${name}`); continue; }
    if (!image && f.size > MAX_FILE) { errors.push(`文件超过 18 MB：${name}`); continue; }
    if (total + f.size > MAX_TOTAL) { errors.push(`这一次加起来超过 28 MB：${name} 没加上，分开发`); continue; }
    try { ok.push({name, mediaType: image ? f.type : f.type || 'application/octet-stream', base64: await dataOf(f), size: f.size}); total += f.size; }
    catch { errors.push(`读不出来：${name}`); }
  }
  return {ok, errors};
}
const shown = new Map<string, string>();
function HmImage({id, i}: {id: string; i: number}) {
  const key = `${id}:${i}`;
  const [src, setSrc] = useState<string | null>(shown.get(key) ?? null);
  useEffect(() => {
    if (src) return;
    let alive = true;
    api.homeMumuImage(id, i).then((a) => { const u = `data:${a.mediaType};base64,${a.base64}`; shown.set(key, u); if (alive) setSrc(u); }).catch(() => {});
    return () => { alive = false; };
  }, [id, i, key, src]);
  return src ? <a href={src} target="_blank" rel="noreferrer"><img className="hm-img" src={src} alt="图片" /></a> : <span className="hm-file">〔图片〕</span>;
}
function HerAttachments({g}: {g: HomeMumuItem}) {
  const pics = g.id && g.images?.length ? g.images.map((i) => <HmImage key={i} id={g.id!} i={i} />)
    : g.imageCount ? Array.from({length: g.imageCount}, (_, i) => <span key={i} className="hm-file">〔图片〕</span>) : [];
  if (!pics.length && !g.files?.length) return null;
  return (
    <div className="hm-atts">
      {pics}
      {g.files?.map((f, i) => <span key={i} className="hm-file" title={f.path}>📎 {f.name}{f.size != null ? ` · ${sizeText(f.size)}` : ' · 不在了'}</span>)}
    </div>
  );
}

export function groupItems(items: HomeMumuItem[]): (HomeMumuItem | {kind: 'steps'; steps: HomeMumuItem[]})[] {
  const out: (HomeMumuItem | {kind: 'steps'; steps: HomeMumuItem[]})[] = [];
  for (const it of items) {
    const last = out.at(-1);
    if (it.kind === 'step' && last?.kind === 'steps') last.steps.push(it);
    else if (it.kind === 'step') out.push({kind: 'steps', steps: [it]});
    else out.push(it);
  }
  return out;
}

export function HomeMumu({pollMs = 3000}: {pollMs?: number}) {
  const [v, setV] = useState<HomeMumuView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const load = useCallback(async () => {
    try { setV(await api.homeMumu()); setErr(null); }
    catch (e) { setErr(e instanceof ApiError && e.code === 'HOME_MUMU_OFF' ? '在家的木木没开' : '读不到木木'); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), pollMs); return () => clearInterval(t); }, [load, pollMs]);
  useEffect(() => { const el = list.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [v?.items.length]);
  const add = async (files: File[]) => {
    if (!files.length) return;
    const {ok, errors} = await readMumuFiles(files, pending);
    setPending((p) => [...p, ...ok]);
    setFileErr(errors.length ? errors.join('；') : null);
  };
  const send = async () => {
    const t = draft.trim();
    if ((!t && !pending.length) || sending) return;
    setSending(true); setFileErr(null); setSendErr(null);
    try {
      const r = await api.homeMumuSend(t, pending.map(({name, mediaType, base64}) => ({name, mediaType, base64})));
      if (r.error) setSendErr(r.error); else { setDraft(''); setPending([]); stick.current = true; }
    } catch (e) {
      setSendErr(e instanceof ApiError && e.code === 'EGRESS_BLOCKED' ? '出口不对，先不发'
        : e instanceof ApiError && (e.code === 'INVALID_ATTACHMENT' || e.code === 'TOO_MANY_ATTACHMENTS' || e.status === 413) ? '附件太大或不对，没发出去'
        : `没发出去（${e instanceof Error ? e.message : e}）`);
    }
    finally { setSending(false); void load(); }
  };
  const groups = groupItems((v?.items ?? []).filter((x) => x.kind !== 'groupsaid'));
  return (
    <section className="hm" aria-label="在家的木木">
      <div className="hm-head">
        <b>在家的木木</b>
        <small>{v ? (v.busy ? '在说…' : v.live ? '在家' : '还没起来，说一句就起') : '读取中…'}{v?.context ? ` · 上下文 ${Math.round(v.context.pct)}%` : ''}</small>
        {v?.busy && <button type="button" className="hm-stop" onClick={() => void api.homeMumuStop().then(load)}>停</button>}
      </div>
      <div className="hm-list" ref={list} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {!groups.length && v && <p className="muted hm-empty">还没说过话。DD 也能找它：它在窗口列表里就叫「木木」。</p>}
        {groups.map((g, i) => (
          <Fragment key={i}>
            {g.kind === 'steps' ? (
              <details className="hm-steps"><summary>木木做了 {g.steps.length} 步：{g.steps.at(-1)!.text}</summary>
                {g.steps.map((s, j) => <div key={j}>{s.text}</div>)}</details>
            ) : g.kind === 'group' ? (
              <p className="hm-group" role="note">👥 群聊来消息 · {hm(g.at)}（在群聊里看）</p>
            ) : g.kind === 'nana' ? (
              <div className={`hm-msg hm-nana${g.queued ? ' hm-queued' : ''}`}><span className="hm-who">你 · {g.queued ? '等它说完上一句' : hm(g.at)}</span>
                <HerAttachments g={g} />{g.text && <div className="hm-body">{g.text}</div>}</div>
            ) : g.kind === 'peer' ? (
              <div className="hm-msg hm-peer"><span className="hm-who">{peerName(g.name)} 发给木木 · {hm(g.at)}</span><div className="hm-body">{g.text}</div></div>
            ) : g.kind === 'sent' ? (
              <div className="hm-msg hm-sent"><span className="hm-who">木木 发给 {peerName(g.to)} · {hm(g.at)}</span><div className="hm-body"><SafeMarkdown text={g.text} /></div></div>
            ) : (
              <div className="hm-msg hm-mumu"><span className="hm-who">木木 · {hm(g.at)}</span><div className="hm-body"><SafeMarkdown text={g.text} /></div></div>
            )}
          </Fragment>
        ))}
      </div>
      {(err || v?.problem) && <p className="hm-err">{err ?? v?.problem}</p>}
      {sendErr && <p className="hm-err" role="alert">{sendErr}</p>}
      {fileErr && <p className="hm-err" role="alert">{fileErr}</p>}
      {pending.length > 0 && (
        <div className="pending-tray hm-tray" aria-label="要一起发给木木的">
          {pending.map((p, i) => (
            <span key={i} className="pending-chip" title={`${p.name} · ${sizeText(p.size)}`}>
              {IMAGE_TYPES.includes(p.mediaType) ? <img src={`data:${p.mediaType};base64,${p.base64}`} alt={p.name} /> : <span className="pending-file">文件</span>}
              <span className="pending-name">{p.name}</span>
              <button type="button" aria-label={`移除 ${p.name}`} onClick={() => setPending((x) => x.filter((_, j) => j !== i))}>×</button>
            </span>
          ))}
        </div>
      )}
      <form className="hm-form" onSubmit={(e) => { e.preventDefault(); void send(); }} onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void add([...e.dataTransfer.files]); }}>
        <button type="button" className="hm-attach" aria-label="给木木加图片或文件" title="加图片或文件（也可以粘贴、拖进来）" onClick={() => fileInput.current?.click()}>＋</button>
        <input ref={fileInput} type="file" multiple hidden data-testid="hm-file" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <textarea value={draft} rows={2} placeholder="跟木木说…" onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => { const files = [...e.clipboardData.files]; if (files.length) { e.preventDefault(); void add(files); } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); void send(); } }} />
        <button type="submit" disabled={sending || (!draft.trim() && !pending.length)}>发</button>
      </form>
    </section>
  );
}
