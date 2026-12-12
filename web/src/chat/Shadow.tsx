import {useState} from 'react';
import type {ShadowView} from '../types';

const VERDICTS = ['对', '不对', '可有可无'];
const day = (t: string | null) => (t ? t.slice(5, 16).replace('T', ' ') : '');

export function ShadowBox({recalls, onFeedback}: {recalls?: ShadowView[]; onFeedback: (id: string, verdict: string, note: string | null) => Promise<void>}) {
  const hits = (recalls ?? []).filter((r) => r.hit || r.sieveDropped || r.noLine);
  if (!hits.length) return null;
  return <div className="msg-shadow" role="note" aria-label="试召回">{hits.map((r) => <ShadowLine key={r.id} r={r} onFeedback={onFeedback} />)}</div>;
}

function ShadowLine({r, onFeedback}: {r: ShadowView; onFeedback: (id: string, verdict: string, note: string | null) => Promise<void>}) {
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pick = r.hit ?? r.sieveDropped ?? r.noLine;
  const c = r.candidates.find((x) => x.id === pick);
  const miss = !r.hit;
  const send = async (verdict: string) => {
    setBusy(true); setErr(null);
    try { await onFeedback(r.id, verdict, note.trim() || null); setNote(''); } catch { setErr('没记上'); } finally { setBusy(false); }
  };
  return (
    <div className="shadow-line">
      {miss
        ? <p className="shadow-pointer shadow-miss"><span className="shadow-mark">试召回</span>{r.sieveDropped ? '闸门要冒，但粗筛会先把这句筛掉：' : '闸门挑了这条，但挑的话给不了（看法只能给你的话、不给他催你的话），所以不给：'}{c?.title ?? pick}</p>
        : <p className="shadow-pointer shadow-given"><span className="shadow-mark">{r.live ? '给他了' : '试召回'}</span>{r.pointer}</p>}
      <p className="shadow-why">{c ? `${c.kind === 'moment' ? '时刻' : c.kind === 'event' ? '事件卡' : '软事实'} ${c.id}${c.time ? ` · ${day(c.time)}` : ''}${c.rerank != null ? ` · 重排 ${c.rerank}` : ''}${c.prev ? ` · 是 ${c.prev} 后来的一步` : ''}` : pick}{r.herSays ? ` · 你这句：${r.herSays}${r.about ? `（${r.about}）` : ''}` : ''}{r.state ? ` · 她${r.state}` : ''}{r.why ? ` · ${r.why}` : ''}{timing(r)}
        {r.candidates.length > 1 && <button type="button" className="shadow-more" onClick={() => setOpen(!open)}>{open ? '收起候选' : `另 ${r.candidates.length - 1} 个候选`}</button>}
      </p>
      <SimLine sim={r.sim} />
      {open && <ul className="shadow-cands">{r.candidates.filter((x) => x.id !== r.hit).map((x) => <li key={x.id}>{x.title}{x.time ? `（${day(x.time)}）` : ''} · 重排 {x.rerank ?? '-'}{x.blocked ? ` · ${x.blocked}` : ''}</li>)}</ul>}
      {r.feedback ? (
        <p className="shadow-fb">你标了 <b>{r.feedback.verdict}</b>{r.feedback.note ? ` · ${r.feedback.note}` : ''}<button type="button" className="shadow-more" onClick={() => { void onFeedback(r.id, r.feedback!.verdict, null).catch(() => {}); }} hidden>改</button></p>
      ) : (
        <p className="shadow-ask">
          {VERDICTS.map((v) => <button key={v} type="button" className="btn btn-small" disabled={busy} onClick={() => void send(v)}>{v}</button>)}
          <input className="shadow-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="想说一句就写在这儿" maxLength={500} disabled={busy} />
          {err && <span className="warn">{err}</span>}
        </p>
      )}
    </div>
  );
}

function timing(r: ShadowView) {
  if (r.liveMs == null) return '';
  return r.live ? ` · 等了 ${(r.liveMs / 1000).toFixed(1)} 秒` : ` · 上线时要等 ${(r.liveMs / 1000).toFixed(1)} 秒${r.overLimit ? '（太久了，上线时这条会放弃）' : ''}`;
}

function SimLine({sim}: {sim?: ShadowView['sim']}) {
  if (!sim) return null;
  if (sim.skipped || sim.error) return <p className="shadow-sim">他的副本没看：{sim.skipped ?? sim.error}</p>;
  if (sim.mode === 'before') return (
    <div className="shadow-sim">
      <p>他的副本（还原到你这句之前，召回放在你这句前面）这样回你：{sim.quiet ? <b>选了不出声</b> : null}</p>
      {sim.text ? <blockquote className="shadow-sim-text">{sim.text}</blockquote> : null}
      {(sim.tools?.length || sim.images) ? <p>{sim.tools?.length ? `它想用 ${sim.tools.join('、')}（副本不能用工具）` : ''}{sim.tools?.length && sim.images ? '；' : ''}{sim.images ? `你这句带的 ${sim.images} 张图副本没看到` : ''}</p> : null}
    </div>
  );
  return (
    <div className="shadow-sim">
      <p>他的副本看到这行：<b>{sim.opened ? '打开了原文' : '没打开'}</b>{sim.quiet ? '，选了不出声' : ''}</p>
      {sim.text ? <blockquote className="shadow-sim-text">{sim.text}</blockquote> : null}
    </div>
  );
}
