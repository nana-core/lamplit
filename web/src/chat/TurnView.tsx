import {useEffect, useRef, useState} from 'react';
import type {TurnStep} from '../types';
import {SafeMarkdown} from '../ui/SafeMarkdown';

type Verb = {key: string; one: string; many: (n: number) => string};
const v = (key: string, one: string, many: (n: number) => string): Verb => ({key, one, many});
const VERBS: [RegExp, Verb][] = [
  [/^remember$/, v('记一笔', '记了一笔', (n) => `记了 ${n} 笔`)],
  [/^write_journal$/, v('写日记', '写了日记', (n) => `写了 ${n} 篇日记`)],
  [/^(recall|read_memory)$/, v('翻记忆', '翻了记忆', (n) => `翻了 ${n} 次记忆`)],
  [/^get_current_time$/, v('看时间', '看了时间', (n) => `看了 ${n} 次时间`)],
  [/^get_context_status$/, v('看上下文', '看了上下文', (n) => `看了 ${n} 次上下文`)],
  [/^history_/, v('翻旧聊天', '翻了旧聊天', (n) => `翻了 ${n} 次旧聊天`)],
  [/^carry_/, v('动便签', '动了便签', (n) => `动了 ${n} 次便签`)],
  [/^(rollover_plan|window_plan)$/, v('算 rollover', '算了算 rollover', () => '算了算 rollover')],
  [/^(rollover|window_rollover)$/, v('rollover', 'rollover 了', () => 'rollover 了')],
  [/^find_capability$/, v('找工具', '找了工具', (n) => `找了 ${n} 次工具`)],
  [/^stay_quiet$/, v('不出声', '决定不出声', () => '决定不出声')],
  [/^send_voice$/, v('发语音', '发了语音', (n) => `发了 ${n} 条语音`)],
  [/^poker_start$/, v('开德扑', '开了一场德扑', () => '开了一场德扑')],
  [/^poker_act$/, v('出牌', '出了牌', (n) => `出了 ${n} 次牌`)],
  [/^poker_look$/, v('看牌桌', '看了牌桌', (n) => `看了 ${n} 次牌桌`)],
  [/^SendMessage$/, v('给窗口发消息', '给窗口发了消息', (n) => `给窗口发了 ${n} 条消息`)],
  [/^ListAgents$/, v('看开着的窗口', '看了开着的窗口', (n) => `看了 ${n} 次开着的窗口`)],
  [/^rollover_notes$/, v('翻整理', '翻了整理', (n) => `翻了 ${n} 次整理`)],
  [/^Read$/, v('读文件', '读了文件', (n) => `读了 ${n} 个文件`)],
  [/^(Grep|Glob)$/, v('找文件', '找了文件', (n) => `找了 ${n} 次文件`)],
  [/^WebSearch$/, v('搜网页', '搜了网页', (n) => `搜了 ${n} 次网页`)],
  [/^WebFetch$/, v('看网页', '看了网页', (n) => `看了 ${n} 个网页`)],
  [/^Bash$/, v('跑命令', '跑了命令', (n) => `跑了 ${n} 条命令`)],
  [/^(Edit|Write|NotebookEdit)$/, v('写文件', '写了文件', (n) => `写了 ${n} 次文件`)],
  [/^Monitor$/, v('盯后台', '开始盯后台', (n) => `开了 ${n} 个后台监视`)],
  [/^TaskStop$/, v('停后台任务', '停了后台任务', (n) => `停了 ${n} 个后台任务`)],
  [/^(Task(Create|Get|List|Update)|TodoWrite)$/, v('动任务清单', '动了任务清单', (n) => `动了 ${n} 次任务清单`)],
  [/^(Agent|Task)$/, v('请子代理', '请了子代理', (n) => `请了 ${n} 个子代理`)],
  [/^(ListMcpResources|ReadMcpResource|RefreshMcpTools)$/, v('看资源', '看了资源', (n) => `看了 ${n} 次资源`)],
];
const shortName = (name: string) => /^mcp__(?:.+?)__(.+)$/.exec(name)?.[1] ?? name;
export function toolVerb(name: string, input?: unknown): Verb {
  const n = shortName(name);
  if (n === 'invoke_capability') {
    const cap = (input && typeof input === 'object' && typeof (input as {capability_id?: unknown}).capability_id === 'string')
      ? (input as {capability_id: string}).capability_id : '工具';
    return v(`用 ${cap}`, `用了 ${cap}`, (k) => `用了 ${k} 次 ${cap}`);
  }
  for (const [re, verb] of VERBS) if (re.test(n)) return verb;
  return v(`用 ${n}`, `用了 ${n}`, (k) => `用了 ${k} 次 ${n}`);
}
const oneLine = (s: string, max = 40) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
export function toolTarget(name: string, input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const o = input as Record<string, unknown>, str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  if (shortName(name) === 'invoke_capability') {
    const a = o.arguments && typeof o.arguments === 'object' ? o.arguments as Record<string, unknown> : {};
    const first = Object.values(a).find((x) => typeof x === 'string') as string | undefined;
    return first ? oneLine(first) : '';
  }
  if (shortName(name) === 'SendMessage') return str('to') ? `→ ${oneLine(str('to'))}` : '';
  return oneLine(str('query') || str('file_path') || str('pattern') || str('url') || str('text') || str('body') || str('id') || str('eventId') || str('timezone') || str('itemId') || str('description') || str('command') || str('subject') || '');
}

export type Voice = {id: string; seconds: number; text: string};
export function voiceOf(s: TurnStep): Voice | null {
  if (s.kind !== 'tool' || shortName(s.name) !== 'send_voice' || !s.result || s.result.isError) return null;
  try {
    const r = JSON.parse(s.result.text) as {status?: unknown; id?: unknown; seconds?: unknown};
    if (r.status !== 'sent' || typeof r.id !== 'string' || !/^\d{8}-\d{6}-[0-9a-f]{6}$/.test(r.id)) return null;
    const text = typeof (s.input as {text?: unknown} | null)?.text === 'string' ? (s.input as {text: string}).text : '';
    return {id: r.id, seconds: typeof r.seconds === 'number' && r.seconds > 0 ? r.seconds : 1, text};
  } catch { return null; }
}

export function pokerStarted(s: TurnStep): boolean {
  if (s.kind !== 'tool' || shortName(s.name) !== 'poker_start' || !s.result || s.result.isError) return false;
  try { return (JSON.parse(s.result.text) as {started?: unknown}).started === true; } catch { return false; }
}

type Group = {kind: 'process'; steps: TurnStep[]} | {kind: 'text'; text: string} | {kind: 'voice'; voice: Voice} | {kind: 'poker'};
export function groupSteps(steps: TurnStep[]): Group[] {
  const out: Group[] = [];
  for (const s of steps) {
    if (s.kind === 'text') { out.push({kind: 'text', text: s.text}); continue; }
    const voice = voiceOf(s);
    if (voice) { out.push({kind: 'voice', voice}); continue; }
    const last = out.at(-1);
    if (last?.kind === 'process') last.steps.push(s); else out.push({kind: 'process', steps: [s]});
    if (pokerStarted(s)) out.push({kind: 'poker'});
  }
  return out;
}

export function summarize(steps: TurnStep[]) {
  const parts: {label: string; targets: string[]; more: boolean}[] = [];
  if (steps.some((s) => s.kind === 'thinking')) parts.push({label: '想了一下', targets: [], more: false});
  const byVerb = new Map<string, {verb: Verb; count: number; targets: string[]}>();
  let errors = 0, pending: string | null = null;
  for (const s of steps) {
    if (s.kind !== 'tool') continue;
    const verb = toolVerb(s.name, s.input), target = toolTarget(s.name, s.input);
    const e = byVerb.get(verb.key) ?? {verb, count: 0, targets: []};
    e.count++; if (target && !e.targets.includes(target)) e.targets.push(target);
    byVerb.set(verb.key, e);
    if (s.result?.isError) errors++;
    if (!s.result) pending = `${verb.key}${target ? ` ${target}` : ''}`;
  }
  for (const e of byVerb.values()) parts.push({label: e.count === 1 ? e.verb.one : e.verb.many(e.count), targets: e.targets.slice(0, 2), more: e.targets.length > 2});
  return {parts, errors, pending};
}

const CAP = 4000;
function Capped({text, className}: {text: string; className?: string}) {
  const [open, setOpen] = useState(false);
  if (text.length <= CAP || open) return <pre className={className}>{text}</pre>;
  return (
    <div>
      <pre className={className}>{text.slice(0, CAP)}</pre>
      <button type="button" className="link-btn" onClick={() => setOpen(true)}>展开全部（共 {text.length.toLocaleString('en-US')} 字）</button>
    </div>
  );
}

function ToolRow({step}: {step: Extract<TurnStep, {kind: 'tool'}>}) {
  const [open, setOpen] = useState(false);
  const status = step.result ? (step.result.isError ? 'error' : 'ok') : 'running';
  const verb = toolVerb(step.name, step.input), target = toolTarget(step.name, step.input);
  return (
    <div className={`step${open ? ' open' : ''}`}>
      <button type="button" className="step-row" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={step.name}>
        <span className="step-verb">{verb.key}</span>
        <span className="step-target">{target || shortName(step.name)}</span>
        <span className={`step-status ${status}`}>{status === 'running' ? '运行中…' : status === 'error' ? '出错' : '完成'}</span>
      </button>
      {open && (
        <div className="step-detail">
          <div className="step-label">{shortName(step.name)} · 输入</div>
          <Capped className="step-pre" text={JSON.stringify(step.input, null, 2) ?? ''} />
          {step.result && <>
            <div className="step-label">{step.result.isError ? '错误' : '结果'}</div>
            <Capped className={`step-pre${step.result.isError ? ' bad' : ''}`} text={step.result.text || '（空）'} />
          </>}
        </div>
      )}
    </div>
  );
}

export function ProcessFold({steps, live = false}: {steps: TurnStep[]; live?: boolean}) {
  const [open, setOpen] = useState(false);
  const s = summarize(steps);
  const pending = live ? s.pending : null;
  return (
    <div className={`proc${open ? ' open' : ''}`}>
      <button type="button" className="proc-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="proc-caret" aria-hidden="true">▶</span>
        <span className="proc-sum">
          {pending && <span className="proc-live"><i aria-hidden="true" />正在{pending}…</span>}
          {s.parts.map((p, i) => (
            <span key={i}>{i > 0 || pending ? ' · ' : ''}{p.label}{p.targets.map((t) => <code key={t}>{t}</code>)}{p.more ? ' …' : ''}</span>
          ))}
        </span>
        {s.errors > 0 && <span className="proc-err">· {s.errors} 次出错</span>}
      </button>
      {open && (
        <div className="proc-steps">
          {steps.map((st, i) => st.kind === 'thinking'
            ? <div key={i} className="step-thinking"><Capped text={st.text} /></div>
            : st.kind === 'tool' ? <ToolRow key={st.id} step={st} /> : null)}
        </div>
      )}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const spokenText = (t: string) => t.replace(/\[[^\]]{1,30}\]\s*/g, '').replace(/\s+/g, ' ').trim();
const PLAY_EVENT = 'dd-voice-play';
export function VoiceMessage({voice}: {voice: Voice}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(voice.seconds);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const other = (e: Event) => { if ((e as CustomEvent<string>).detail !== voice.id) audio.current?.pause(); };
    window.addEventListener(PLAY_EVENT, other);
    return () => window.removeEventListener(PLAY_EVENT, other);
  }, [voice.id]);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, {detail: voice.id}));
    a.play()?.catch?.(() => setFailed(true));
  };
  const bars = Array.from({length: 22}, (_, i) => 30 + ((voice.id.charCodeAt((i * 7) % voice.id.length) * (i + 3)) % 70));
  const done = length > 0 ? Math.min(1, at / length) : 0;
  return (
    <div className="voice">
      <div className={`voice-msg${playing ? ' playing' : ''}`}>
        <button type="button" className="voice-play" aria-label={playing ? '暂停' : '播放语音'} onClick={toggle}>{playing ? '❚❚' : '▶\uFE0E'}</button>
        <span className="voice-wave" aria-hidden="true">
          {bars.map((h, i) => <i key={i} style={{height: `${h}%`}} className={i / bars.length < done ? 'on' : ''} />)}
        </span>
        <span className="voice-time">{clock(playing || at > 0 ? at : length)}</span>
        <button type="button" className="link-btn voice-tr" aria-expanded={shown} onClick={() => setShown((x) => !x)}>{shown ? '收起' : '转文字'}</button>
      </div>
      {failed && <p className="voice-note">这条没放出来，刷新一下再试。</p>}
      {shown && <p className="voice-text" lang="en">{spokenText(voice.text) || '（没有字）'}</p>}
      <audio ref={audio} preload="none" src={`/voice/${voice.id}.mp3`}
        onPlay={() => { setPlaying(true); setFailed(false); }} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setAt(0); }} onError={() => { setPlaying(false); setFailed(true); }}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setLength(e.currentTarget.duration); }} />
    </div>
  );
}

export function TurnBody({steps, live = false}: {steps: TurnStep[]; live?: boolean}) {
  const groups = groupSteps(steps);
  return (
    <div className="turn-body">
      {groups.map((g, i) => g.kind === 'text'
        ? <div key={i} className="msg-body"><SafeMarkdown text={g.text} /></div>
        : g.kind === 'voice' ? <VoiceMessage key={i} voice={g.voice} />
        : g.kind === 'poker' ? <a key={i} className="poker-open" href="/poker">♠ 他开了一场德扑 · 去牌桌 ›</a>
        : <ProcessFold key={i} steps={g.steps} live={live && i === groups.length - 1} />)}
      {live && (groups.length === 0 || groups.at(-1)?.kind === 'text') && <p className="proc-live working"><i aria-hidden="true" />DD 在想…</p>}
    </div>
  );
}
