import {useEffect, useState, type ReactNode} from 'react';
import {wakeState} from './wake';
import {TZ, dayKey} from './common';
import type {ContextView, GardenState, StatusView, WakePanelView, MumuJob, MumuView} from '../types';

export const fmtK = (n: number) =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', {timeZone: TZ, hour: '2-digit', minute: '2-digit'});
const isToday = (ms: number) => dayKey(ms) === dayKey(Date.now());
function gap(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 1) return '不到 1 分钟';
  if (m < 60) return `${m} 分钟`;
  if (m < 1440) return `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ''}`;
  return `${Math.floor(m / 1440)} 天`;
}
function when(ms: number) {
  if (isToday(ms) || dayKey(ms) === dayKey(Date.now() - 24 * 3600 * 1000)) return dayWord(ms);
  const [, m, d] = dayKey(ms).split('-');
  return `${+m} 月 ${+d} 日 ${clock(ms)}`;
}
function dayWord(ms: number) {
  if (isToday(ms)) return `今天 ${clock(ms)}`;
  if (dayKey(ms) === dayKey(Date.now() - 24 * 3600 * 1000)) return `昨天 ${clock(ms)}`;
  const [, m, d] = dayKey(ms).split('-');
  return `${+m} 月 ${+d} 日`;
}

export function ContextBlock({ctx}: {ctx: ContextView | null}) {
  const total = ctx?.inputTokens ?? null;
  if (!ctx || total === null) return <div className="ctx"><div className="ctx-note">{ctx ? '第一轮说完后才有数字' : '读取中…'}</div></div>;
  const max = ctx.contextLimit, line = ctx.remindAt && ctx.remindAt < max ? ctx.remindAt : null;
  const pct = Math.min(100, (total / max) * 100), linePct = line ? Math.min(100, (line / max) * 100) : null;
  return (
    <div className="ctx" title={line ? `到 ${fmtK(line)} 会提醒 DD 可以换窗；换不换、什么时候换，他自己定` : undefined}>
      <div className="ctx-num"><b>{fmtK(total)}</b><span>/ {fmtK(max)} · {Math.round(pct)}%</span></div>
      <div className="ctx-bar"><i style={{width: `${pct}%`}} />{linePct !== null && <s style={{left: `${linePct}%`}} />}</div>
      <div className="ctx-note">
        {line ? (total < line ? `到 ${fmtK(line)} 提醒他换窗，还有 ${fmtK(line - total)}` : `过了 ${fmtK(line)}，已经提醒他；换不换他定`) : null}
        {ctx.rolloverPending && <><br />他要换窗了，下一轮生效</>}
        {ctx.usage?.cacheRead !== null && ctx.usage?.cacheRead !== undefined && (
          <><br />上一轮缓存读 {fmtK(ctx.usage.cacheRead)}{ctx.usage.cacheWrite ? ` · 写 ${fmtK(ctx.usage.cacheWrite)}` : ''}</>
        )}
        {ctx.windowEpoch > 0 && <><br />换过 {ctx.windowEpoch} 次窗</>}
        {ctx.start && <><br />上次换窗：{when(ctx.start.rolledAt)}</>}
        {ctx.start?.keptFrom != null && (
          <><br /><span className="ctx-start" title={ctx.start.segId ? `段 ${ctx.start.segId}` : undefined}>
            这一窗从 {when(ctx.start.keptFrom)} 开始{ctx.start.title ? `：${ctx.start.title}` : '（那段还没整理进索引）'}</span></>
        )}
        {ctx.at !== null && <><br />数字来自 {dayWord(ctx.at)} 那一轮</>}
      </div>
    </div>
  );
}

const INTERVALS = [30, 45, 55, 90, 120, 180];

export function WakeCard({panel, onSet, onDeleteAlarm}: {panel: WakePanelView; onSet: (patch: {enabled?: boolean; intervalMinutes?: number}) => void; onDeleteAlarm?: (id: string) => Promise<void>}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const w = panel.wake, minutes = Math.round(w.intervalMs / 60000);
  let big = '关着', small = '';
  const ws = wakeState(w, null, now);
  if (ws.kind === 'calling') big = '正在叫';
  else if (ws.kind === 'paused') { big = '先停了'; small = '上次没叫成，等你开口'; }
  else if (ws.kind === 'net') { big = '等出网'; small = '出口好了就叫'; }
  else if (ws.kind === 'next') { big = `${gap(ws.nextAt! - now)}后`; small = clock(ws.nextAt!); }
  else if (ws.kind === 'waiting') big = '等你先开口';
  const options = INTERVALS.includes(minutes) ? INTERVALS : [...INTERVALS, minutes].sort((a, b) => a - b);
  return (
    <div className="wake">
      <div className="wake-top">
        <span>没说话
          <select className="wake-every" aria-label="多久叫一次" value={minutes} onChange={(e) => onSet({intervalMinutes: Number(e.target.value)})}>
            {options.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          分钟叫他</span>
      </div>
      <div className="wake-when">{big}{small && <small>{small}</small>}</div>
      <div className={`wake-foot${w.alarms?.length ? ' has-alarms' : ''}`}>
        <button type="button" role="switch" aria-checked={w.enabled} aria-label="叫醒开关" className={`switch${w.enabled ? '' : ' off'}`}
          onClick={() => onSet({enabled: !w.enabled})} />
        <Alarms list={w.alarms ?? []} onDelete={onDeleteAlarm} />
      </div>
    </div>
  );
}

function Alarms({list, onDelete}: {list: NonNullable<WakePanelView['wake']['alarms']>; onDelete?: (id: string) => Promise<void>}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!list.length) return <div className="wake-alarms empty">他没定闹钟</div>;
  return (
    <ul className="wake-alarms" aria-label="他定的闹钟">
      {list.map((a) => (
        <li key={a.id}>
          <span className="alarm-when">⏰ {new Date(a.at).toLocaleString('zh-CN', {timeZone: TZ, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false})}{a.repeat !== '一次' ? ` · ${a.repeat}` : ''}</span>
          <span className="alarm-note" title={a.note}>{a.note}</span>
          {onDelete && <button type="button" className="link-btn" disabled={busy === a.id} aria-label={`删掉闹钟 ${a.note}`}
            onClick={async () => { setBusy(a.id); try { await onDelete(a.id); } finally { setBusy(null); } }}>删</button>}
        </li>
      ))}
    </ul>
  );
}

export function SideFold({label, folded, onToggle, alert, children}: {label: string; folded: boolean; onToggle: () => void; alert?: boolean; children: ReactNode}) {
  return (
    <>
      <button type="button" className="side-head side-foldbtn" aria-expanded={!folded} onClick={onToggle}>
        <span className={`side-caret${folded ? '' : ' open'}`} aria-hidden="true">▸</span>{label}
        {folded && alert && <i className="side-fold-dot" aria-label="有事" />}
      </button>
      {!folded && children}
    </>
  );
}

const GARDEN_STATUS: Record<GardenState['status'], {text: string; cls: string}> = {
  connected: {text: '连着', cls: ''}, connecting: {text: '正在连…', cls: 'warn'}, waiting: {text: '等出网', cls: 'warn'},
  idle: {text: '没连', cls: 'warn'}, stopped: {text: '停了', cls: 'bad'},
};
export function GardenLine({g, onReconnect}: {g: GardenState | null; onReconnect?: () => void}) {
  const st = g ? GARDEN_STATUS[g.status] ?? {text: g.status, cls: ''} : {text: '没开', cls: 'muted'};
  const canRetry = !!g && !!onReconnect && g.status !== 'connected' && g.status !== 'connecting';
  return (
    <div className="garden-line" title={g?.reason ?? '轮到他下棋、牌桌上 @ 他时，花园推过来叫他'}>
      <span>花园推送</span>
      <span className={st.cls}>{st.text}</span>
      {canRetry && <button type="button" className="link-btn" onClick={onReconnect}>连一下</button>}
    </div>
  );
}

const MUMU_STATUS: Record<MumuJob['status'], {text: string; cls: string}> = {
  running: {text: '在做', cls: 'warn'}, done: {text: '做完了', cls: ''}, failed: {text: '出错了', cls: 'bad'}, stopped: {text: '停了', cls: 'muted'}, interrupted: {text: '重启时断了', cls: 'muted'},
};
export function MumuCard({m, onStop, onDismiss, limit = 6}: {m: MumuView; onStop?: (id: string) => Promise<void>; onDismiss?: (id: string) => Promise<void>; limit?: number}) {
  if (!m.jobs.length) return <div className="mumu"><p className="muted mumu-empty">DD 还没叫过木木。</p></div>;
  return (
    <ul className="mumu" aria-label="DD 叫的木木">
      {m.jobs.slice(0, limit).map((j) => {
        const st = MUMU_STATUS[j.status] ?? {text: j.status, cls: ''};
        return (
          <li key={j.id} className="mumu-job" title={`${j.task}\n结果：${j.resultFile}`}>
            <div className="row"><span>{j.kind} · {clock(j.startedAt)}</span><span className={st.cls}>{st.text} · {j.minutes} 分钟</span></div>
            <div className="mumu-task">{j.task}</div>
            {j.status === 'running' && j.lastStep && <div className="mumu-step muted">最近：{j.lastStep}</div>}
            {j.review && <div className="mumu-step warn">等你审：{j.review}</div>}
            {j.review && j.status !== 'running' && onDismiss && <div className="row"><span /><button type="button" className="link-btn" title="提醒消掉；这件的结果和改动都还在" onClick={() => void onDismiss(j.id)}>知道了</button></div>}
            {j.error && <div className="mumu-step bad">{j.error}</div>}
            {j.status === 'running' && onStop && <div className="row"><span /><button type="button" className="link-btn" onClick={() => void onStop(j.id)}>停掉</button></div>}
          </li>
        );
      })}
    </ul>
  );
}

export function statusProblems(s: StatusView | null): string[] {
  if (!s) return [];
  const out: string[] = [];
  if (s.egress && s.egress.ok === false) out.push(`出口不对：${s.egress.reason ?? ''}`);
  if (!s.tools.ready) out.push(`工具服务没起来${s.tools.error ? `（${s.tools.error}）` : ''}`);
  if (s.backup && !s.backup.ok) out.push('上次备份有问题');
  if (s.backup && Date.now() - s.backup.at > 2 * 24 * 3600 * 1000) out.push('两天没备份了');
  const err = s.errors.filter((e) => Date.now() - e.at < 3600 * 1000).at(-1);
  if (err) out.push(`${clock(err.at)} 出错：${err.code}${err.message ? ` ${err.message.slice(0, 80)}` : ''}`);
  return out;
}
export function ProblemLine({s}: {s: StatusView | null}) {
  const problems = statusProblems(s);
  if (!problems.length) return null;
  return <div className="status-problem" role="alert">{problems.map((p, i) => <div key={i}>{p}</div>)}</div>;
}
