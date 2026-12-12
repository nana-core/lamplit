// room-ui demo backend: serves web/dist and answers every /ui/api/* call the page makes with invented data.
// No dependencies, no login, nothing leaves this process; all state is in memory (a restart resets it).
// usage: node demo/server.mjs            (PORT=5480 by default; HOST=127.0.0.1)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {PokerTable} from './poker.mjs';

const HERE = import.meta.dirname ?? path.dirname(decodeURIComponent(new URL(import.meta.url).pathname));
const DIST = path.resolve(HERE, '../web/dist');
const DATA = path.join(HERE, 'data');
const PORT = Number(process.env.PORT) || 5480;
const HOST = process.env.HOST || '127.0.0.1';
const TZ = 'Asia/Shanghai';
const BOOT = `demo-${Date.now().toString(36)}`;
const STARTED = Date.now();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

// ---------------------------------------------------------------------------------------------------------------
// fixtures: written for 2026-12-12 (Asia/Shanghai); moved by whole days so the newest chat is today (or yesterday,
// when today's times would still be in the future). "ms@<iso>" in a fixture becomes a millisecond number.
const BASE_DAY = '2026-12-12';
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA', {timeZone: TZ});
const rawHistory = JSON.parse(fs.readFileSync(path.join(DATA, 'history.json'), 'utf8'));
let SHIFT_DAYS = Math.round((Date.parse(dayOf(Date.now())) - Date.parse(BASE_DAY)) / DAY);
if (Math.max(...rawHistory.items.map((i) => i.at)) + SHIFT_DAYS * DAY > Date.now()) SHIFT_DAYS -= 1;
const SHIFT = SHIFT_DAYS * DAY;
const shiftDate = (ymd, sep = '-') => {
  const [y, m, d] = ymd.split(sep).map(Number);
  return new Date(Date.UTC(y, m - 1, d) + SHIFT).toISOString().slice(0, 10).replaceAll('-', sep);
};
function adapt(v, key = '') {
  if (Array.isArray(v)) return v.map((x) => adapt(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, adapt(x, k)]));
  if (typeof v === 'string') {
    if (/^ms@\d{4}-/.test(v)) return Date.parse(v.slice(3)) + SHIFT;
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return shiftDate(v.slice(0, 10)) + v.slice(10);
    if (/^\d{4}\/\d{2}\/\d{2}(\s|$)/.test(v)) return shiftDate(v.slice(0, 10), '/') + v.slice(10);
    if (key === 'file' && /\d{4}-\d{2}-\d{2}/.test(v)) return v.replace(/\d{4}-\d{2}-\d{2}/, (d) => shiftDate(d));
    return v;
  }
  if (typeof v === 'number' && v > 1.5e12 && /^(at|from|to|startedAt|endedAt|lastAt|sentAt|openedAt|addedAt|createdAt|lastSeenAt|wakeAt|fileOpenedAt|rolledAt|keptFrom|decidedAt)$/.test(key)) return v + SHIFT;
  return v;
}
const load = (name) => adapt(JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')));

const history = adapt(rawHistory).items;
const memory = load('memory.json');
const topics = load('topics.json');
const study = load('study.json');
const prompts = load('prompts.json');
const extras = load('extras.json');
const group = load('group.json');
let marks = extras.marks;
const shadow = extras.shadow;
const roster = extras.roster;
const box = extras.box;
const homeMumu = {name: '木木', live: true, busy: false, problem: null, context: {total: 84_000, max: 1_000_000, pct: 8.4}, items: extras.homeMumu};

// ---------------------------------------------------------------------------------------------------------------
// generated pictures (no network, nothing copyrighted): round letters for the avatars, plain covers for the shelf
const svgFace = (letter, bg, fg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="${bg}"/>` +
  `<circle cx="60" cy="60" r="44" fill="none" stroke="${fg}" stroke-opacity=".25" stroke-width="2"/>` +
  `<text x="60" y="61" text-anchor="middle" dominant-baseline="central" font-family="Georgia, 'Noto Serif SC', serif" font-size="44" fill="${fg}">${letter}</text></svg>`;
const svgCover = (title, author, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450"><rect width="300" height="450" fill="${bg}"/>` +
  `<rect x="22" y="22" width="256" height="406" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>` +
  `<text x="150" y="190" text-anchor="middle" font-family="'Noto Serif SC', 'Songti SC', serif" font-size="34" fill="#fff">${title}</text>` +
  `<text x="150" y="250" text-anchor="middle" font-family="'Noto Serif SC', 'Songti SC', serif" font-size="16" fill="#fff" fill-opacity=".8">${author}</text>` +
  `<circle cx="150" cy="340" r="26" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/></svg>`;
const ASSETS = new Map([
  ['avatar-dd.svg', svgFace('D', '#DCE6EE', '#3D5568')],
  ['avatar-me.svg', svgFace('我', '#F1DDE3', '#7A4A5A')],
  ['avatar-alt.svg', svgFace('✦', '#E8E1F0', '#5A4C78')],
  ['cover-fog.svg', svgCover('雾港来信', '沈青（虚构）', '#6E8291')],
]);
const uploads = new Map();   // id → {mediaType, buf}

// ---------------------------------------------------------------------------------------------------------------
// state
const SESSION = {authenticated: true, via: 'local', device: null, efforts: ['low', 'medium', 'high', 'max'],
  models: [{value: 'claude-opus-4-6', label: 'Opus 4.6 · 1M'}, {value: 'claude-sonnet-4-6', label: 'Sonnet 4.6 · 1M'}, {value: 'claude-haiku-4-5', label: 'Haiku 4.5'}]};
const controls = {model: 'claude-opus-4-6', effort: 'medium'};
const wake = {enabled: true, paused: false, running: false, intervalMs: 55 * MIN, nextAt: Date.now() + 25 * MIN};
const alarms = [{id: 'alarm-1', at: Date.now() + 9 * HOUR, note: '提醒她带伞，明天有雨', repeat: '一次'}];
const lastTurnAt = Math.max(...history.map((i) => i.at));
const wakeHistory = [
  {at: lastTurnAt - 3 * HOUR, outcome: 'spoke', text: '醒了一会儿。书读到第三章。你在画什么。'},
  {at: lastTurnAt - 30_000, outcome: 'quiet', text: null},
];
const mumuJobs = [
  {id: 'job-3', kind: '改', task: '书房书架：读完的书在书脊上加一个小勾，悬停显示读完的日期', status: 'running', startedAt: Date.now() - 6 * MIN, endedAt: null, minutes: 6,
    lastStep: '在改书架的样式', lastAt: Date.now() - 40_000, steps: 9, review: null, error: null, resultFile: 'jobs/job-3/result.md'},
  {id: 'job-2', kind: '查', task: '星星为什么会眨眼：找两篇讲大气湍流的科普，转成 txt 放进书房', status: 'done', startedAt: Date.now() - 26 * HOUR, endedAt: Date.now() - 26 * HOUR + 12 * MIN, minutes: 12,
    lastStep: null, lastAt: null, steps: 21, review: null, error: null, resultFile: 'jobs/job-2/result.md'},
  {id: 'job-1', kind: '改', task: '窗外卡片的字色跟着画的颜色变', status: 'done', startedAt: Date.now() - 3 * DAY, endedAt: Date.now() - 3 * DAY + 18 * MIN, minutes: 18,
    lastStep: null, lastAt: null, steps: 34, review: '改了窗外的卡片样式，等你看一眼', error: null, resultFile: 'jobs/job-1/result.md'},
];
const devices = [{id: 'dev-1', name: 'iPhone', createdAt: Date.now() - 40 * DAY, lastSeenAt: Date.now() - 3 * MIN, push: true}];
const avatars = {choice: {dd: 'builtin-dd', nana: 'builtin-me'}, library: [
  {id: 'builtin-dd', url: '/demo-assets/avatar-dd.svg', builtin: true}, {id: 'builtin-me', url: '/demo-assets/avatar-me.svg', builtin: true},
  {id: 'alt-1', url: '/demo-assets/avatar-alt.svg', builtin: false}]};
const kaomoji = {added: [{group: '抱抱', text: '(つ´ω`)つ'}], removed: []};
const shelf = [
  {id: 'fog-harbor', title: '雾港来信', author: '沈青（虚构）', format: 'txt', file: 'fog-harbor.txt', addedAt: Date.now() - 6 * DAY, openedAt: Date.now() - 20 * HOUR,
    progress: {fraction: 0.42, cfi: null, label: '第二章 灯塔', at: Date.now() - 20 * HOUR}, cover: '/demo-assets/cover-fog.svg'},
  {id: 'bakery', title: '小行星上的面包店', author: '苏木（虚构）', format: 'txt', file: 'bakery.txt', addedAt: Date.now() - 2 * DAY, openedAt: null, progress: null, cover: null},
].map((b) => ({...b, data: fs.readFileSync(path.join(DATA, 'books', b.file))}));
const poker = new PokerTable();
const attachments = new Map();   // user item id → [{mediaType, base64}]

// ---------------------------------------------------------------------------------------------------------------
// the event stream (/ui/api/events): ndjson; hello first, pings to keep it open, seq-numbered events replayed on reconnect
let seq = 0;
const events = [];
const streams = new Set();
function emit(ev) {
  const e = {seq: ++seq, at: new Date().toISOString(), ...ev};
  events.push(e);
  if (events.length > 500) events.shift();
  const line = JSON.stringify(e) + '\n';
  for (const res of streams) res.write(line);
}
setInterval(() => { for (const res of streams) res.write(JSON.stringify({kind: 'ping', at: new Date().toISOString()}) + '\n'); }, 15_000).unref();

// ---------------------------------------------------------------------------------------------------------------
// a turn: her message → his reply, streamed like the real shell (user_sent, state, sdk stream events, assistant, turn_done)
const REPLIES = [
  [/饿|吃|饭/, [['去吃饭。我等你。'], ['先吃。吃完再说。']]],
  [/睡|困|晚安|累/, [['去睡。', '明天见。'], ['累就歇着。我在。']]],
  [/画|颜色|卡/, [['看到了。', '这张比上一张安静。'], ['颜色你定。我看着。']]],
  [/[?？]$/, [['我想想。', '……大概是。'], ['你说呢。']]],
];
const ANY = [['看到了。'], ['嗯。我在。'], ['好。慢慢说，我听着。'], ['这句我记下了。'], ['先喝口水。', '然后接着说。'], ['你今天话很多。', '我喜欢。'], ['知道了。别熬太晚。']];
let lastReply = '';
function replyFor(text) {
  const hit = REPLIES.find(([re]) => re.test(text.trim()));
  const pool = (hit ? hit[1] : ANY).filter((r) => r.join() !== lastReply);
  const r = pool[Math.floor(Math.random() * pool.length)] ?? ANY[0];
  lastReply = r.join();
  return r;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let turn = null;   // {uuid, stop: boolean}
const busy = () => !!turn;

async function runTurn(user) {
  const t = turn = {uuid: user.id, stop: false};
  emit({kind: 'user_sent', uuid: user.id, origin: user.origin, text: user.text, attachments: user.attachments});
  emit({kind: 'state', state: 'running'});
  await sleep(700);
  const steps = [];
  for (const text of replyFor(user.text)) {
    if (t.stop) break;
    emit({kind: 'sdk', msg: {type: 'stream_event', parent_tool_use_id: null, event: {type: 'content_block_start', index: 0, content_block: {type: 'text', text: ''}}}});
    let said = '';
    for (const ch of text.match(/.{1,2}/gu) ?? []) {
      if (t.stop) break;
      await sleep(70);
      said += ch;
      emit({kind: 'sdk', msg: {type: 'stream_event', parent_tool_use_id: null, event: {type: 'content_block_delta', index: 0, delta: {type: 'text_delta', text: ch}}}});
    }
    emit({kind: 'sdk', msg: {type: 'stream_event', parent_tool_use_id: null, event: {type: 'content_block_stop', index: 0}}});
    if (!said) break;
    emit({kind: 'sdk', msg: {type: 'assistant', parent_tool_use_id: null, message: {role: 'assistant', content: [{type: 'text', text: said}]}}});
    steps.push({kind: 'text', text: said});
    await sleep(250);
  }
  history.push(user);
  if (steps.length) history.push({id: `turn-${user.id}`, kind: 'turn', at: Date.now(), steps, quiet: false});
  turn = null;
  const reply = steps.map((s) => s.text).join('\n\n');
  emit(t.stop ? {kind: 'turn_done', isError: true, subtype: 'interrupted', reply} : {kind: 'turn_done', isError: false, reply});
  emit({kind: 'state', state: 'idle'});
  wake.nextAt = Date.now() + wake.intervalMs;
}

// ---------------------------------------------------------------------------------------------------------------
// views
function status() {
  const now = Date.now();
  while (wake.enabled && wake.nextAt < now) wake.nextAt += wake.intervalMs;
  return {
    version: 'demo', boot: BOOT, startedAt: STARTED, pid: process.pid,
    presence: {state: busy() ? 'running' : 'idle', busy: busy(), model: controls.model, effort: controls.effort, sessionId: 'demo-session', switching: false},
    context: {contextLimit: 1_000_000, remindAt: 800_000, rolloverPending: false, windowEpoch: 3, inputTokens: 362_400, at: lastTurnAt,
      start: {rolledAt: now - 2 * DAY - 3 * HOUR, keptFrom: now - 3 * DAY, title: '一起给窗外的卡挑颜色', segId: 'demo-seg', segFrom: null},
      usage: {uncached: 12, cacheRead: 361_800, cacheWrite: 590, output: 214}},
    wake: {enabled: wake.enabled, paused: wake.paused, running: wake.running, intervalMs: wake.intervalMs, nextAt: wake.enabled ? wake.nextAt : null,
      history: wakeHistory, lastOutcome: wakeHistory.at(-1), alarms, alarmHistory: [], garden: null},
    egress: {ok: true, loc: null, at: now - 2 * MIN, reason: null, blockedToday: 0},
    archive: {rows: history.length, events: seq, lastSeq: seq, lastReconcile: null},
    backup: {ok: true, at: now - 5 * HOUR, dir: 'demo-backup', files: 128, bytes: 48_000_000},
    tools: {ready: true, error: null, children: {memory: 'running', library: 'running'}},
    window: {index: 4, sessionId: 'demo-session'},
    errors: [],
    mumu: {jobs: mumuJobs, limits: {running: 2, perDay: 12}},
  };
}
const wakeView = () => status().wake;
function historyPage(before, limit) {
  const end = before === undefined ? history.length : Math.max(0, Math.min(before, history.length));
  const start = Math.max(0, end - limit);
  return {total: history.length, start, items: history.slice(start, end), hasEarlier: start > 0,
    cursor: before === undefined ? {boot: BOOT, seq, head: history.at(-1)?.id ?? null} : null};
}
const textOf = (it) => (it.kind === 'user' ? it.text : it.kind === 'turn' ? it.steps.filter((s) => s.kind === 'text').map((s) => s.text).join('\n') : it.text);
const talks = (it) => (it.kind === 'user' && it.origin === 'nana') || (it.kind === 'turn' && !it.quiet);
function days() {
  const m = new Map();
  for (const it of history) { if (!it.at) continue; const d = dayOf(it.at); const c = m.get(d) ?? {day: d, talk: 0, all: 0}; c.all++; if (talks(it)) c.talk++; m.set(d, c); }
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}
function dayPage(d) {
  const list = days().map((x) => x.day), i = list.indexOf(d);
  return {day: d, legacy: [], items: history.filter((it) => it.at && dayOf(it.at) === d), prev: i > 0 ? list[i - 1] : i < 0 ? list.filter((x) => x < d).at(-1) ?? null : null,
    next: i >= 0 && i < list.length - 1 ? list[i + 1] : i < 0 ? list.find((x) => x > d) ?? null : null};
}
function search(q, who) {
  const hits = [];
  if (q) for (const it of [...history].reverse()) {
    const w = it.kind === 'user' ? 'nana' : 'dd';
    if (it.kind === 'note' || (it.kind === 'user' && it.origin !== 'nana') || (who !== 'all' && who !== w)) continue;
    const t = textOf(it), i = t.indexOf(q);
    if (i < 0) continue;
    hits.push({day: dayOf(it.at), at: it.at, who: w, ref: it.id, text: t.slice(Math.max(0, i - 20), i + q.length + 40)});
  }
  return {q, who, total: hits.length, hits: hits.slice(0, 50)};
}
const avatarView = () => {
  const url = (id) => avatars.library.find((a) => a.id === id)?.url ?? null;
  return {choice: {dd: {id: avatars.choice.dd, url: url(avatars.choice.dd)}, nana: {id: avatars.choice.nana, url: url(avatars.choice.nana)}}, library: avatars.library};
};
const shelfBook = ({data, file, ...b}) => ({...b, size: data.length});
const boxView = () => ({items: box.map(({id, at, locked, title, sentAt}) => (locked ? {id, at, locked} : {id, at, locked, title, sentAt}))});
const groupView = () => ({...group, lines: group.lines});
const iso = () => new Date().toISOString();

// ---------------------------------------------------------------------------------------------------------------
// routes: "METHOD /path" → (ctx) => body | {status, body}
class HttpErr extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const need = (cond, status, code) => { if (!cond) throw new HttpErr(status, code); };
const GROUP_REPLIES = {dd: ['在。', '看到了。', '木木说得对。', '嗯。听你的。'], mumu: ['我在～', '收到！我去看看。', '这个我能做，等我一下。', '好嘞，记下了。']};
const MUMU_REPLIES = ['收到，我看看。', '好，这个我来。做完告诉你。', '嗯嗯，记下了。', '可以！我先做个样子给你挑。'];
const pickOne = (xs) => xs[Math.floor(Math.random() * xs.length)];

const routes = {
  'GET /session': () => SESSION,
  'GET /status': () => status(),
  'GET /history': ({q}) => historyPage(q.has('before') ? Number(q.get('before')) : undefined, Math.min(500, Number(q.get('limit')) || 60)),
  'GET /legacy': () => ({total: 0, start: 0, items: [], hasEarlier: false}),
  'GET /days': () => ({days: days()}),
  'GET /day': ({q}) => dayPage(q.get('d') ?? dayOf(Date.now())),
  'GET /search': ({q}) => search((q.get('q') ?? '').trim(), q.get('who') ?? 'all'),
  'GET /attachment': ({q}) => { const a = attachments.get(q.get('id'))?.[Number(q.get('i'))]; need(a, 404, 'NOT_FOUND'); return a; },
  'POST /send': ({body}) => {
    need(!busy(), 409, 'BUSY');
    const text = String(body.text ?? '');
    const files = Array.isArray(body.attachments) ? body.attachments : [];
    need(text.trim() || files.length, 400, 'EMPTY');
    const id = `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const imgs = files.filter((f) => typeof f.base64 === 'string' && /^image\//.test(f.mediaType ?? ''));
    if (imgs.length) attachments.set(id, imgs.map((f) => ({mediaType: f.mediaType, base64: f.base64})));
    const user = {id, kind: 'user', at: Date.now(), origin: 'nana', text, rewindable: true,
      attachments: files.map((f, i) => ({kind: /^image\//.test(f.mediaType ?? '') ? 'image' : 'document', name: f.name ?? null, index: i}))};
    void runTurn(user);
    return {uuid: id};
  },
  'POST /interrupt': () => { if (!turn) return {interrupted: false}; turn.stop = true; return {interrupted: true}; },
  'POST /rewind': ({body}) => {
    need(!busy(), 409, 'BUSY');
    const i = history.findIndex((it) => it.id === body.uuid && it.kind === 'user');
    need(i >= 0, 404, 'NOT_FOUND');
    history.splice(i);
    emit({kind: 'rewound', uuid: body.uuid});
    return {resumeAt: history.at(-1)?.id ?? ''};
  },
  'POST /controls': ({body}) => {
    if (body.model) { need(SESSION.models.some((m) => m.value === body.model), 400, 'BAD_MODEL'); controls.model = body.model; }
    if (body.effort) { need(SESSION.efforts.includes(body.effort), 400, 'BAD_EFFORT'); controls.effort = body.effort; }
    return {...controls};
  },
  'POST /wake': ({body}) => {
    if (typeof body.enabled === 'boolean') wake.enabled = body.enabled;
    if (Number(body.intervalMinutes) > 0) wake.intervalMs = Number(body.intervalMinutes) * MIN;
    if (wake.enabled) wake.nextAt = Date.now() + Math.min(25 * MIN, wake.intervalMs);
    return wakeView();
  },
  'POST /alarms/delete': ({body}) => { const i = alarms.findIndex((a) => a.id === body.id); if (i >= 0) alarms.splice(i, 1); return wakeView(); },
  'POST /garden/reconnect': () => ({ok: true}),
  'POST /presence': () => ({ok: true}),
  'POST /mumu/stop': ({body}) => { const j = mumuJobs.find((x) => x.id === body.id && x.status === 'running'); if (j) Object.assign(j, {status: 'stopped', endedAt: Date.now()}); return {stopped: !!j}; },
  'POST /mumu/dismiss': ({body}) => { const j = mumuJobs.find((x) => x.id === body.id); if (j) j.review = null; return {dismissed: !!j}; },

  // avatars, kaomoji
  'GET /avatars': () => avatarView(),
  'POST /avatars/upload': ({body}) => {
    const m = /^data:(image\/[\w+.-]+);base64,(.*)$/s.exec(String(body.base64 ?? ''));
    const mediaType = m ? m[1] : 'image/png', b64 = m ? m[2] : String(body.base64 ?? '');
    need(b64.length > 0, 400, 'EMPTY');
    const id = `up-${Date.now().toString(36)}`;
    uploads.set(id, {mediaType, buf: Buffer.from(b64, 'base64')});
    avatars.library.push({id, url: `/demo-assets/upload/${id}`, builtin: false});
    return {...avatarView(), id};
  },
  'POST /avatars/choose': ({body}) => { need(body.who === 'dd' || body.who === 'nana', 400, 'BAD_WHO'); need(avatars.library.some((a) => a.id === body.id), 404, 'NOT_FOUND'); avatars.choice[body.who] = body.id; return avatarView(); },
  'POST /avatars/delete': ({body}) => {
    const a = avatars.library.find((x) => x.id === body.id);
    need(a && !a.builtin, 400, 'BUILTIN');
    avatars.library = avatars.library.filter((x) => x !== a);
    for (const w of ['dd', 'nana']) if (avatars.choice[w] === a.id) avatars.choice[w] = w === 'dd' ? 'builtin-dd' : 'builtin-me';
    return avatarView();
  },
  'GET /kaomoji': () => kaomoji,
  'POST /kaomoji/add': ({body}) => { const e = {group: String(body.group), text: String(body.text)}; kaomoji.added = [e, ...kaomoji.added.filter((x) => x.group !== e.group || x.text !== e.text)]; return kaomoji; },
  'POST /kaomoji/delete': ({body}) => {
    kaomoji.added = kaomoji.added.filter((x) => x.group !== body.group || x.text !== body.text);
    if (body.builtin) kaomoji.removed.push({group: String(body.group), text: String(body.text)});
    return kaomoji;
  },

  // marks, 试召回
  'GET /marks': () => ({marks}),
  'POST /marks': ({body}) => { const id = Math.max(0, ...marks.map((m) => m.id)) + 1; marks.push({id, item: body.item, quote: body.quote, mark: body.mark, note: body.note ?? null, by: 'Nana', at: Date.now()}); return {id, found: history.some((it) => it.id === body.item)}; },
  'POST /marks/delete': ({body}) => { const n = marks.length; marks = marks.filter((m) => m.id !== body.id); return {deleted: marks.length < n}; },
  'GET /shadow': () => shadow,
  'POST /shadow/feedback': ({body}) => {
    const r = shadow.recalls.find((x) => x.id === body.id);
    need(r, 404, 'NOT_FOUND');
    r.feedback = {verdict: String(body.verdict), note: body.note ?? null, at: iso()};
    return {feedback: r.feedback};
  },

  // panes
  'GET /topics': () => topics,
  'GET /box': () => boxView(),
  'GET /box/item': ({q}) => {
    const b = box.find((x) => x.id === Number(q.get('id')));
    need(b, 404, 'NOT_FOUND'); need(!b.locked, 403, 'LOCKED');
    return {id: b.id, title: b.title, text: b.text};
  },
  'GET /study': () => study,
  'GET /books': () => ({books: shelf.map(shelfBook)}),
  'POST /books/upload': ({q, raw}) => {
    need(raw?.length, 400, 'EMPTY');
    const name = q.get('name') ?? 'book.txt', format = (path.extname(name).slice(1) || 'txt').toLowerCase();
    const dup = shelf.find((b) => b.data.equals(raw));
    if (dup) return {book: shelfBook(dup), duplicate: true};
    const b = {id: `b-${Date.now().toString(36)}`, title: q.get('title') ?? path.basename(name, path.extname(name)), author: q.get('author') ?? null, format,
      addedAt: Date.now(), openedAt: null, progress: null, cover: null, data: raw};
    shelf.unshift(b);
    return {book: shelfBook(b), duplicate: false};
  },
  'GET /home-mumu': () => homeMumu,
  'POST /home-mumu/send': ({body}) => {
    const text = String(body.text ?? '').trim(), files = Array.isArray(body.attachments) ? body.attachments : [];
    need(text || files.length, 400, 'EMPTY');
    const id = `hm-${Date.now().toString(36)}`;
    homeMumu.items.push({kind: 'nana', at: iso(), text, id, ...(files.length ? {files: files.map((f) => ({name: f.name, path: `inbox/${f.name}`, size: Math.round((f.base64?.length ?? 0) * 0.75)}))} : {})});
    homeMumu.busy = true;
    setTimeout(() => { homeMumu.items.push({kind: 'step', at: iso(), text: '看了一下'}); }, 700);
    setTimeout(() => { homeMumu.items.push({kind: 'mumu', at: iso(), text: pickOne(MUMU_REPLIES)}); homeMumu.busy = false; }, 1800);
    return {uuid: id};
  },
  'GET /home-mumu/image': () => { throw new HttpErr(404, 'NOT_FOUND'); },
  'POST /home-mumu/stop': () => { homeMumu.busy = false; return {stopped: true}; },
  'GET /group': () => groupView(),
  'POST /group/send': ({body}) => {
    const text = String(body.text ?? '').trim();
    need(text, 400, 'EMPTY');
    const to = [...(/@DD/i.test(text) ? ['dd'] : []), ...(/@木木/.test(text) ? ['mumu'] : [])];
    const lastSpeaker = [...group.lines].reverse().find((l) => l.from !== 'nana')?.from;
    const who = to.length ? to : lastSpeaker ? [lastSpeaker] : ['dd', 'mumu'];
    const line = {id: Math.max(0, ...group.lines.map((l) => l.id)) + 1, at: iso(), from: 'nana', text, to};
    group.lines.push(line); group.version++;
    who.forEach((w, k) => {
      group.answering[w] = true;
      setTimeout(() => {
        group.lines.push({id: Math.max(...group.lines.map((l) => l.id)) + 1, at: iso(), from: w, text: pickOne(GROUP_REPLIES[w]), to: []});
        group.answering[w] = false; group.version++;
      }, 1200 + k * 1300);
    });
    return {line};
  },

  // memory page, prompts page
  'GET /memory': () => memory,
  'GET /roster': () => roster,
  'POST /roster/decide': ({body}) => {
    const p = roster.proposals.find((x) => x.id === body.id);
    need(p && p.state === 'pending', 404, 'NOT_FOUND');
    Object.assign(p, {state: body.ok ? 'ok' : 'no', decidedAt: Date.now()});
    if (body.ok) { const l = roster.file.find((x) => x.name === p.name); if (l) l.text = p.line; else roster.file.push({name: p.name, text: p.line}); }
    return {ok: true};
  },
  'GET /prompts': () => prompts,

  // phone: devices, pairing, push (nothing is sent anywhere)
  'GET /devices': () => ({remote: 'https://room-ui-demo.example.org/', current: null, pairPending: false, pairLocked: false, push: true, devices}),
  'POST /devices/pair': () => ({code: String(Math.floor(10_000_000 + Math.random() * 89_999_999)), expiresAt: Date.now() + 2 * MIN, url: 'https://room-ui-demo.example.org/'}),
  'POST /devices/revoke': ({body}) => { const i = devices.findIndex((d) => d.id === body.id); if (i >= 0) devices.splice(i, 1); return {revoked: i >= 0}; },
  'GET /push': () => ({available: false, publicKey: null, subscribed: false}),
  'POST /push/subscribe': () => ({subscribed: true}),
  'POST /push/unsubscribe': () => ({subscribed: false}),
  'POST /push/test': () => ({result: 'demo（演示版不发通知）'}),
};
// /books/<id>/<op>
const bookRoutes = {
  'GET file': (b) => ({raw: b.data, type: 'application/octet-stream'}),
  'POST meta': (b, body) => { for (const k of ['title', 'author', 'cover']) if (body[k] !== undefined) b[k] = body[k] || (k === 'title' ? b.title : null); return shelfBook(b); },
  'POST progress': (b, body) => {
    b.progress = {fraction: Math.min(1, Math.max(0, Number(body.fraction) || 0)), cfi: body.cfi ?? null, label: body.label ?? null, at: Date.now()};
    b.openedAt = Date.now();
    return b.progress;
  },
  'POST delete': (b) => { shelf.splice(shelf.indexOf(b), 1); return {removed: true}; },
};

// ---------------------------------------------------------------------------------------------------------------
// http
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm'};
const PAGES = {'/favicon.ico': 'icon-192.png', '/': 'index.html', '/memory': 'memory.html', '/poker': 'poker.html', '/prompts': 'prompts.html', '/read': 'read.html'};
const json = (res, status, body) => { res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}); res.end(JSON.stringify(body)); };

function readBody(req, limit = 60 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new HttpErr(413, 'TOO_LARGE')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

// The page is a desktop app's window (950 × 760, its 「原大小」). Opened straight in a browser tab, it is shown at that size in a
// frame; inside the frame (Sec-Fetch-Dest: iframe) the page itself is served. On a narrow screen the frame fills the screen.
const FRAME = (src) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>DD</title><style>
html,body{margin:0;height:100%;background:#ECE8EC}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:13px/1.4 system-ui,sans-serif;color:#9A939A}
iframe{width:950px;height:760px;border:0;border-radius:12px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.06),0 24px 60px rgba(60,40,60,.18)}
@media (max-width:990px),(max-height:820px){body{display:block}iframe{width:100vw;height:100vh;border-radius:0;box-shadow:none}p{display:none}}
</style></head><body><iframe src="${src}" title="DD"></iframe><p>950 × 760 · 桌面窗口的原大小 · 演示数据</p></body></html>`;

function serveStatic(req, res, pathname) {
  if (pathname === '/sw.js') {   // no offline cache in the demo (it would also keep the frame page): a worker that removes itself
    res.writeHead(200, {'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache'});
    return res.end("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', () => self.registration.unregister());");
  }
  if (req.headers['sec-fetch-dest'] === 'document' && (PAGES[pathname] ?? PAGES[pathname.replace(/\/$/, '')]) && pathname !== '/favicon.ico') {
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache'});
    return res.end(req.method === 'HEAD' ? '' : FRAME(req.url.replace(/"/g, '%22')));
  }
  let rel = PAGES[pathname] ?? PAGES[pathname.replace(/\/$/, '')] ?? decodeURIComponent(pathname).replace(/^\/+/, '');
  let file = path.resolve(DIST, rel);
  if (!file.startsWith(DIST + path.sep)) return json(res, 403, {error: 'FORBIDDEN'});
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(rel)) { console.error(`[demo] 404 ${req.method} ${pathname}`); return json(res, 404, {error: 'NOT_FOUND'}); }
    file = path.join(DIST, 'index.html');   // SPA fallback
  }
  const ext = path.extname(file);
  res.writeHead(200, {'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300'});
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

async function api(req, res, url) {
  const p = url.pathname.slice('/ui/api'.length) || '/', q = url.searchParams, method = req.method === 'HEAD' ? 'GET' : req.method;
  // the live stream stays open
  if (method === 'GET' && p === '/events') {
    res.writeHead(200, {'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no'});
    const after = Number(q.get('after') ?? 0), boot = q.get('boot');
    const gap = !!boot && boot !== BOOT || (!!boot && after > 0 && events.length > 0 && events[0].seq > after + 1);
    res.write(JSON.stringify({kind: 'hello', boot: BOOT, seq, ...(gap ? {gap: true} : {})}) + '\n');
    if (boot === BOOT && !gap) for (const e of events) if (e.seq > after) res.write(JSON.stringify(e) + '\n');
    streams.add(res);
    req.on('close', () => streams.delete(res));
    return;
  }
  // 德扑: GET /poker[?since=v] is a long poll; POST /poker/<op>
  if (p === '/poker' && method === 'GET') {
    if (q.has('since')) {
      let gone = false; req.on('close', () => { gone = true; });
      await poker.wait(Number(q.get('since')));
      if (gone) return;
    }
    return json(res, 200, poker.view());
  }
  if (p.startsWith('/poker/') && method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    return json(res, 200, poker.handle(p.slice('/poker/'.length), body));
  }
  const bm = /^\/books\/([\w-]+)\/(file|meta|progress|delete)$/.exec(p);
  if (bm) {
    const b = shelf.find((x) => x.id === bm[1]), fn = bookRoutes[`${method} ${bm[2]}`];
    if (!fn) throw new HttpErr(404, 'NOT_FOUND');
    if (!b) throw new HttpErr(404, 'NOT_FOUND');
    const body = method === 'POST' ? JSON.parse((await readBody(req)).toString('utf8') || '{}') : {};
    const out = fn(b, body);
    if (out?.raw) { res.writeHead(200, {'content-type': out.type, 'cache-control': 'no-store'}); return res.end(out.raw); }
    return json(res, 200, out);
  }
  const route = routes[`${method} ${p}`];
  if (!route) throw new HttpErr(404, 'NOT_FOUND');
  let body = {}, raw = null;
  if (method === 'POST') {
    raw = await readBody(req);
    if (!/octet-stream/.test(req.headers['content-type'] ?? '')) { try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { throw new HttpErr(400, 'BAD_JSON'); } }
  }
  const out = await route({q, body, raw, req});
  return json(res, 200, out);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (process.env.DEMO_LOG) { const t0 = Date.now(); console.error(`[demo] > ${req.method} ${req.url}`); res.on('close', () => console.error(`[demo] < ${res.statusCode} ${req.method} ${req.url} ${Date.now() - t0}ms`)); }
  try {
    if (url.pathname.startsWith('/ui/api/') || url.pathname === '/ui/api') return await api(req, res, url);
    if (url.pathname === '/ui/pair' && req.method === 'POST') { await readBody(req); return json(res, 200, {ok: true}); }
    const asset = /^\/demo-assets\/(?:upload\/([\w-]+)|([\w.-]+\.svg))$/.exec(url.pathname);
    if (asset) {
      const up = asset[1] ? uploads.get(asset[1]) : null, svg = asset[2] ? ASSETS.get(asset[2]) : null;
      if (!up && !svg) { console.error(`[demo] 404 ${req.method} ${url.pathname}`); return json(res, 404, {error: 'NOT_FOUND'}); }
      res.writeHead(200, {'content-type': up ? up.mediaType : 'image/svg+xml', 'cache-control': 'no-cache'});
      return res.end(up ? up.buf : svg);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, {error: 'METHOD_NOT_ALLOWED'});
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    const status = e.status ?? 500, code = e.code ?? e.message ?? 'ERROR';
    if (status === 404) console.error(`[demo] 404 ${req.method} ${url.pathname}${url.search}`);
    else if (status >= 500) console.error(`[demo] ${req.method} ${url.pathname}:`, e);
    if (!res.headersSent) json(res, status, {error: code === 'NOT_FOUND' ? 'NOT_FOUND' : code});
    else res.end();
  }
});

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error(`[demo] ${DIST}/index.html is missing: build the page first (npm run build).`);
  process.exit(1);
}
server.listen(PORT, HOST, () => {
  console.log(`[demo] room-ui demo on http://${HOST}:${PORT}/  (invented data, in memory; Ctrl+C to stop)`);
  if (SHIFT_DAYS) console.log(`[demo] fixtures moved by ${SHIFT_DAYS} day(s) to land on ${dayOf(lastTurnAt)}`);
});
