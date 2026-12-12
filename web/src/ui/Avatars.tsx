import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode} from 'react';
import {api} from '../api';
import {errorText} from '../useShell';
import type {AvatarView, AvatarWho} from '../types';
import './avatars.css';

const WHO_NAME: Record<AvatarWho, string> = {dd: 'DD', nana: '我'};
const DEFAULTS: Record<AvatarWho, string> = {dd: '/avatar-dd.svg', nana: '/avatar-nana.svg'};
const CACHE = 'dd-avatars';

interface Ctx {urls: Record<AvatarWho, string>; open: (who: AvatarWho) => void}
const AvatarCtx = createContext<Ctx>({urls: DEFAULTS, open: () => {}});
export const useAvatars = () => useContext(AvatarCtx);

function cached(): AvatarView | null {
  try { const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null') as AvatarView | null; return v?.choice?.dd && v.choice.nana && Array.isArray(v.library) ? v : null; } catch { return null; }
}
const urlsOf = (v: AvatarView | null): Record<AvatarWho, string> => ({dd: v?.choice.dd.url ?? DEFAULTS.dd, nana: v?.choice.nana.url ?? DEFAULTS.nana});

export function AvatarsProvider({children}: {children: ReactNode}) {
  const [view, setView] = useState<AvatarView | null>(cached);
  const [picker, setPicker] = useState<AvatarWho | null>(null);
  const apply = useCallback((v: AvatarView) => {
    setView(v);
    try { localStorage.setItem(CACHE, JSON.stringify(v)); } catch {  }
  }, []);
  const load = useCallback(() => { api.avatars().then(apply).catch(() => {  }); }, [apply]);
  useEffect(() => {
    load();
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [load]);
  const urls = urlsOf(view);
  const ctx = useMemo<Ctx>(() => ({urls: {dd: urls.dd, nana: urls.nana}, open: setPicker}), [urls.dd, urls.nana]);
  return (
    <AvatarCtx.Provider value={ctx}>
      {children}
      {picker && <AvatarPicker initial={picker} view={view} onView={apply} onClose={() => setPicker(null)} />}
    </AvatarCtx.Provider>
  );
}

export function Face({who}: {who: AvatarWho}) {
  const {urls, open} = useAvatars();
  return (
    <button type="button" className={`face-btn face-${who}`} tabIndex={-1} aria-hidden="true" title={`换${WHO_NAME[who]}的头像`} onClick={() => open(who)}>
      <img className="face" src={urls[who]} alt="" draggable={false} />
    </button>
  );
}

export function GhostFace() {
  const {urls} = useAvatars();
  return <img className="ghost-face" src={urls.dd} alt="" aria-hidden="true" draggable={false} />;
}

export function SideFace() {
  const {urls} = useAvatars();
  return <img src={urls.dd} alt="" draggable={false} />;
}

const MAX_FILE = 30 * 1024 * 1024;

function AvatarPicker({initial, view, onView, onClose}: {initial: AvatarWho; view: AvatarView | null; onView: (v: AvatarView) => void; onClose: () => void}) {
  const [who, setWho] = useState<AvatarWho>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => prev?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); if (file) setFile(null); else onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [file, onClose]);

  async function run(job: () => Promise<AvatarView>) {
    setBusy(true); setErr(null);
    try { onView(await job()); return true; } catch (e) { setErr(errorText(e)); return false; } finally { setBusy(false); }
  }
  const choose = (id: string) => void run(() => api.avatarChoose(who, id));
  const remove = (id: string) => { if (window.confirm('从图库里删掉这张？用着它的会换回自带的头像。')) void run(() => api.avatarDelete(id)); };
  function pick(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) { setErr('这不是图片。'); return; }
    if (f.size > MAX_FILE) { setErr('图太大了（超过 30MB），换一张小点的。'); return; }
    setErr(null); setFile(f);
  }
  async function upload(blob: Blob) {
    const base64 = await blobBase64(blob);
    return run(async () => { const up = await api.avatarUpload(base64); return api.avatarChoose(who, up.id); });
  }

  const current = view?.choice[who].id ?? null;
  return (
    <div className="picker-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !file) onClose(); }}>
      <div className="picker" role="dialog" aria-modal="true" aria-label="换头像" tabIndex={-1} ref={box}>
        <header className="picker-head">
          <h2>{file ? '摆一摆' : '换头像'}</h2>
          <button type="button" className="icon-btn" onClick={() => (file ? setFile(null) : onClose())} aria-label={file ? '不要这张' : '关掉'}>×</button>
        </header>
        {file ? (
          <Cropper file={file} busy={busy} onCancel={() => setFile(null)} onDone={async (blob) => { if (await upload(blob)) setFile(null); }} err={err} />
        ) : (
          <>
            <div className="picker-tabs" role="tablist" aria-label="给谁换">
              {(['dd', 'nana'] as const).map((w) => (
                <button key={w} type="button" role="tab" aria-selected={who === w} className={who === w ? 'on' : ''} onClick={() => setWho(w)}>
                  <img src={view?.choice[w].url ?? DEFAULTS[w]} alt="" draggable={false} />{WHO_NAME[w]}
                </button>
              ))}
            </div>
            <ul className="picker-grid" aria-label="图库">
              {(view?.library ?? []).map((a) => (
                <li key={a.id}>
                  <button type="button" className={`pick${a.id === current ? ' on' : ''}`} disabled={busy} aria-pressed={a.id === current} aria-label={`用这张${a.id === current ? '（正在用）' : ''}`} onClick={() => choose(a.id)}>
                    <img src={a.url} alt="" draggable={false} loading="lazy" />
                  </button>
                  {!a.builtin && <button type="button" className="pick-x" disabled={busy} aria-label="从图库里删掉" title="删掉" onClick={() => remove(a.id)}>×</button>}
                </li>
              ))}
              <li>
                <button type="button" className="pick add" disabled={busy} onClick={() => input.current?.click()} aria-label="上传新头像"><span aria-hidden="true">＋</span></button>
              </li>
            </ul>
            <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            <p className="picker-note">点一张就换上。上传的图只存在这台电脑里，手机上也看得到。</p>
            {err && <p className="msg-error warn" role="alert">{err}</p>}
          </>
        )}
      </div>
    </div>
  );
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => no(new Error('读不了这张图'));
    r.readAsDataURL(blob);
  });
}

const VIEW = 240;
const OUT = 256;

function Cropper({file, busy, err, onCancel, onDone}: {file: File; busy: boolean; err: string | null; onCancel: () => void; onDone: (png: Blob) => Promise<void>}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState<[number, number]>([0, 0]);
  const drag = useRef<{x: number; y: number; cx: number; cy: number; id: number} | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setImg(im); setSrc(url);
      const fill = Math.max(im.naturalWidth, im.naturalHeight) / Math.min(im.naturalWidth, im.naturalHeight);
      setZoom(fill); setCenter([im.naturalWidth / 2, im.naturalHeight / 2]);
    };
    im.onerror = () => setBad(true);
    im.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const w = img?.naturalWidth ?? 1, h = img?.naturalHeight ?? 1;
  const base = VIEW / Math.max(w, h);
  const fill = Math.max(w, h) / Math.min(w, h);
  const zMax = Math.max(3, fill * 3);
  const scale = base * zoom;
  const clamp = useCallback((cx: number, cy: number, s: number): [number, number] => {
    const half = VIEW / (2 * s);
    const fit = (c: number, n: number) => (n * s <= VIEW ? n / 2 : Math.min(n - half, Math.max(half, c)));
    return [fit(cx, w), fit(cy, h)];
  }, [w, h]);
  const [cx, cy] = clamp(center[0], center[1], scale);
  const left = VIEW / 2 - cx * scale, top = VIEW / 2 - cy * scale;

  const setZ = useCallback((z: number) => setZoom(Math.min(zMax, Math.max(1, z))), [zMax]);
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); setZoom((z) => Math.min(zMax, Math.max(1, z * Math.exp(-e.deltaY / 400)))); };
    el.addEventListener('wheel', onWheel, {passive: false});
    return () => el.removeEventListener('wheel', onWheel);
  }, [zMax, img]);

  const down = (e: RPointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = {x: e.clientX, y: e.clientY, cx, cy, id: e.pointerId}; };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setCenter(clamp(d.cx - (e.clientX - d.x) / scale, d.cy - (e.clientY - d.y) / scale, scale));
  };
  const up = () => { drag.current = null; };

  async function done() {
    if (!img) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = OUT;
    const g = canvas.getContext('2d');
    if (!g) return;
    const q = OUT / VIEW;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, left * q, top * q, w * scale * q, h * scale * q);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (blob) await onDone(blob);
  }

  if (bad) return <div className="cropper"><p className="msg-error warn" role="alert">这张图打不开，换一张试试。</p><div className="picker-actions"><button type="button" className="btn" onClick={onCancel}>回去</button></div></div>;
  return (
    <div className="cropper">
      <div className="crop-view" ref={viewRef} style={{width: VIEW, height: VIEW}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="img" aria-label="头像预览：拖动摆位置">
        {src && <img className="crop-img" src={src} alt="" draggable={false} style={{width: w * scale, height: h * scale, left, top}} />}
        <div className="crop-mask" aria-hidden="true" />
      </div>
      <label className="crop-zoom">
        <span>缩放</span>
        <input type="range" min={1} max={zMax} step={0.01} value={zoom} disabled={!img} onChange={(e) => setZ(Number(e.target.value))} aria-label="缩放" />
      </label>
      <p className="picker-note">拖动摆位置，圆圈里的就是头像。拉到最左是整张图。</p>
      {err && <p className="msg-error warn" role="alert">{err}</p>}
      <div className="picker-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>不要这张</button>
        <button type="button" className="btn btn-primary" onClick={() => void done()} disabled={!img || busy}>{busy ? '上传中…' : '就这样'}</button>
      </div>
    </div>
  );
}
