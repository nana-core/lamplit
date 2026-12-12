import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import './model-picker.css';

const EFFORT_LABEL: Record<string, string> = {low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh', max: 'Max'};
const effortLabel = (e: string) => EFFORT_LABEL[e] ?? e;

export function ModelPicker({model, effort, models, efforts, busy, onChange, compact = false}: {
  model: string; effort: string; models: {value: string; label: string}[]; efforts: string[]; busy: boolean;
  onChange: (patch: {model?: string; effort?: string}) => Promise<void>;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [pos, setPos] = useState<{left: number; top: number} | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const full = models.find((m) => m.value === model)?.label ?? model;
  const label = compact ? full.replace(/\s*·\s*1M$/, '') : full;

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect(), w = menu.current?.offsetWidth ?? 220;
      setPos({left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: r.bottom + 6});
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  useEffect(() => { if (!open) { setEffortOpen(false); setError(null); } }, [open]);

  const pick = async (patch: {model?: string; effort?: string}) => {
    if ((patch.model ?? model) === model && (patch.effort ?? effort) === effort) { setOpen(false); return; }
    setSaving(true); setError(null);
    try { await onChange(patch); setOpen(false); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setSaving(false); }
  };
  const locked = busy || saving;

  return (
    <>
      <button ref={btn} type="button" className="model-pick" aria-haspopup="menu" aria-expanded={open}
        title={busy ? '他在回复，回完再换' : '换模型 / effort'} onClick={() => setOpen((o) => !o)}>
        <span className="model-pick-name">{label}</span>
        <span className="model-pick-effort">{compact ? `· ${effortLabel(effort)}` : effortLabel(effort)}</span>
      </button>
      {open && createPortal(
        <div ref={menu} className="model-menu" role="menu" aria-label="模型和 effort" style={pos ? {left: pos.left, top: pos.top} : {visibility: 'hidden'}}>
          <div className="model-menu-head">模型{busy ? ' · 他在回复，回完再换' : ''}</div>
          {models.map((m) => (
            <button key={m.value} type="button" role="menuitemradio" aria-checked={m.value === model} className="model-menu-item"
              disabled={locked} onClick={() => void pick({model: m.value})}>
              <span>{m.label}</span>{m.value === model && <Check />}
            </button>
          ))}
          <hr />
          <button type="button" className="model-menu-item" aria-expanded={effortOpen} onClick={() => setEffortOpen((x) => !x)}>
            <span>Effort</span><span className="model-menu-val">{effortLabel(effort)}<i className={`model-menu-caret${effortOpen ? ' open' : ''}`} aria-hidden="true">›</i></span>
          </button>
          {effortOpen && efforts.map((x) => (
            <button key={x} type="button" role="menuitemradio" aria-checked={x === effort} className="model-menu-item sub"
              disabled={locked} onClick={() => void pick({effort: x})}>
              <span>{effortLabel(x)}</span>{x === effort && <Check />}
            </button>
          ))}
          <div className="model-menu-note">换模型那一轮会整份重写一次缓存</div>
          {error && <div className="model-menu-note bad" role="alert">{error}</div>}
        </div>,
        document.body,
      )}
    </>
  );
}

const Check = () => <svg className="model-menu-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>;
