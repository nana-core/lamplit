import type {AvatarView, BoxView, AvatarWho, KaomojiMine, DayCount, DayPage, SearchResult, SearchWho, StudyView, ShelfBook, ShelfProgress, DevicesView, HistoryPage, LegacyPage, MarkView, SessionInfo, ShadowView, StatusView, TopicsView, WakeView} from './types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
}
const PREFIX = '/ui/api';
let authListeners: (() => void)[] = [];
export const onAuthLost = (fn: () => void) => { authListeners.push(fn); return () => { authListeners = authListeners.filter((f) => f !== fn); }; };
export function authLost() { for (const fn of authListeners) fn(); }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(PREFIX + path, {...init, credentials: 'same-origin',
    headers: {'x-dd-ui': '1', ...(init.body ? {'content-type': 'application/json'} : {}), ...(init.headers ?? {})}});
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch {  }
  if (!res.ok) {
    if (res.status === 401) authLost();
    const b = (body ?? {}) as {error?: string; message?: string};
    throw new ApiError(res.status, b.error ?? `HTTP_${res.status}`, b.message);
  }
  return body as T;
}
const post = <T>(path: string, body: unknown) => call<T>(path, {method: 'POST', body: JSON.stringify(body)});

const early = new Map<string, Promise<unknown>>();
export function prefetch() {
  for (const path of ['/history?limit=60', '/status']) {
    const p = fetch(PREFIX + path, {credentials: 'same-origin', headers: {'x-dd-ui': '1'}})
      .then(async (res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json() as Promise<unknown>; });
    p.catch(() => {});
    early.set(path, p);
  }
}
function first<T>(path: string): Promise<T> {
  const p = early.get(path);
  if (!p) return call<T>(path);
  early.delete(path);
  return (p as Promise<T>).catch(() => call<T>(path));
}

export const api = {
  session: () => call<SessionInfo>('/session'),
  status: () => first<StatusView>('/status'),
  history: (before?: number, limit = 60) => (before === undefined && limit === 60 ? first<HistoryPage>('/history?limit=60')
    : call<HistoryPage>(`/history?${new URLSearchParams({...(before !== undefined ? {before: String(before)} : {}), limit: String(limit)})}`)),
  legacy: (before?: number, limit = 100) => call<LegacyPage>(`/legacy?${new URLSearchParams({...(before !== undefined ? {before: String(before)} : {}), limit: String(limit)})}`),
  days: () => call<{days: DayCount[]}>('/days'),
  day: (d: string) => call<DayPage>(`/day?${new URLSearchParams({d})}`),
  search: (q: string, who: SearchWho) => call<SearchResult>(`/search?${new URLSearchParams({q, who})}`),
  topics: () => call<TopicsView>('/topics'),
  box: (refresh = false) => call<BoxView>(`/box${refresh ? '?refresh=1' : ''}`),
  boxItem: (id: number) => call<{id: number; title: string | null; text: string}>(`/box/item?id=${id}`),
  study: (refresh = false) => call<StudyView>(`/study${refresh ? '?refresh=1' : ''}`),
  books: () => call<{books: ShelfBook[]}>('/books'),
  uploadBook: (file: File, meta: {title?: string; author?: string} = {}) => {
    const q = new URLSearchParams({name: file.name, ...(meta.title ? {title: meta.title} : {}), ...(meta.author ? {author: meta.author} : {})});
    return call<{book: ShelfBook; duplicate: boolean}>(`/books/upload?${q}`, {method: 'POST', body: file, headers: {'content-type': 'application/octet-stream'}});
  },
  bookMeta: (id: string, meta: {title?: string; author?: string; cover?: string | null}) => post<ShelfBook>(`/books/${id}/meta`, meta),
  bookProgress: (id: string, p: {fraction: number; cfi?: string | null; label?: string | null}) => post<ShelfProgress>(`/books/${id}/progress`, p),
  deleteBook: (id: string) => post<{removed: boolean}>(`/books/${id}/delete`, {}),
  bookFile: async (id: string) => {
    const res = await fetch(`${PREFIX}/books/${id}/file`, {credentials: 'same-origin', headers: {'x-dd-ui': '1'}});
    if (!res.ok) { if (res.status === 401) authLost(); throw new ApiError(res.status, `HTTP_${res.status}`); }
    return res.blob();
  },
  attachment: (id: string, i: number) => call<{mediaType: string; base64: string}>(`/attachment?${new URLSearchParams({id, i: String(i)})}`),
  send: (text: string, attachments: unknown[]) => post<{uuid: string}>('/send', {text, attachments}),
  interrupt: () => post<{interrupted: boolean}>('/interrupt', {}),
  rewind: (uuid: string) => post<{resumeAt: string}>('/rewind', {uuid}),
  controls: (patch: {model?: string; effort?: string}) => post<{model: string; effort: string}>('/controls', patch),
  wake: (patch: {enabled?: boolean; intervalMinutes?: number}) => post<WakeView>('/wake', patch),
  gardenReconnect: () => post<unknown>('/garden/reconnect', {}),
  avatars: () => call<AvatarView>('/avatars'),
  avatarUpload: (base64: string) => post<AvatarView & {id: string}>('/avatars/upload', {base64}),
  avatarChoose: (who: AvatarWho, id: string) => post<AvatarView>('/avatars/choose', {who, id}),
  avatarDelete: (id: string) => post<AvatarView>('/avatars/delete', {id}),
  kaomoji: () => call<KaomojiMine>('/kaomoji'),
  kaomojiAdd: (group: string, text: string) => post<KaomojiMine>('/kaomoji/add', {group, text}),
  kaomojiDelete: (group: string, text: string, builtin: boolean) => post<KaomojiMine>('/kaomoji/delete', {group, text, builtin}),
  deleteAlarm: (id: string) => post<WakeView>('/alarms/delete', {id}),
  marks: () => call<{marks: MarkView[]}>('/marks'),
  mark: (b: {item: string; quote: string; mark: string; note?: string}) => post<{id: number; found: boolean}>('/marks', b),
  unmark: (id: number) => post<{deleted: boolean}>('/marks/delete', {id}),
  shadow: () => call<{recalls: ShadowView[]; verdicts: string[]}>('/shadow?limit=200'),
  shadowFeedback: (b: {id: string; verdict: string; note: string | null}) => post<{feedback: unknown}>('/shadow/feedback', b),
  mumuStop: (id: string) => post<{stopped: boolean}>('/mumu/stop', {id}),
  mumuDismiss: (id: string) => post<{dismissed: boolean}>('/mumu/dismiss', {id}),
  homeMumu: () => call<HomeMumuView>('/home-mumu'),
  homeMumuSend: (text: string, attachments: HomeMumuAttachment[] = []) => post<{uuid?: string; error?: string; saved?: string[]}>('/home-mumu/send', {text, attachments}),
  homeMumuImage: (id: string, i: number) => call<{mediaType: string; base64: string}>(`/home-mumu/image?${new URLSearchParams({id, i: String(i)})}`),
  homeMumuStop: () => post<{stopped: boolean}>('/home-mumu/stop', {}),
  group: () => call<GroupView>('/group'),
  groupSend: (text: string) => post<{line: GroupLine | null}>('/group/send', {text}),
  pair: async (code: string) => {
    const res = await fetch('/ui/pair', {method: 'POST', credentials: 'same-origin', headers: {'x-dd-ui': '1', 'content-type': 'application/json'}, body: JSON.stringify({code})});
    const b = (await res.json().catch(() => ({}))) as {error?: string};
    if (!res.ok) throw new ApiError(res.status, b.error ?? `HTTP_${res.status}`);
  },
  presence: (page: string, active: boolean) => post<{ok: boolean}>('/presence', {page, active}),
  devices: () => call<DevicesView>('/devices'),
  pairCode: () => post<{code: string; expiresAt: number; url: string}>('/devices/pair', {}),
  revokeDevice: (id: string) => post<{revoked: boolean}>('/devices/revoke', {id}),
  pushInfo: () => call<{available: boolean; publicKey: string | null; subscribed: boolean}>('/push'),
  pushSubscribe: (subscription: unknown) => post<{subscribed: boolean}>('/push/subscribe', {subscription}),
  pushUnsubscribe: () => post<{subscribed: boolean}>('/push/unsubscribe', {}),
  pushTest: () => post<{result: string}>('/push/test', {}),
};

export interface StreamEvent {seq: number; kind: string; at?: string; [k: string]: unknown}

export function openStream(onEvent: (ev: StreamEvent) => void, cursor: {boot: string | null; seq: number}, onGap: () => void, onAuth?: () => void): {stop: () => void; kick: () => void} {
  let stopped = false, kicked = false, ctrl: AbortController | null = null;
  const run = async () => {
    while (!stopped) {
      ctrl = new AbortController();
      try {
        const res = await fetch(`${PREFIX}/events?${new URLSearchParams({after: String(cursor.seq), ...(cursor.boot ? {boot: cursor.boot} : {})})}`,
          {headers: {'x-dd-ui': '1'}, credentials: 'same-origin', signal: ctrl.signal});
        if (res.status === 401) { onAuth?.(); stopped = true; return; }
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const {value, done} = await reader.read();
          if (done) break;
          buf += dec.decode(value, {stream: true});
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as StreamEvent;
            if (ev.kind === 'hello') {
              const boot = String(ev.boot);
              if (ev.gap || (cursor.boot && cursor.boot !== boot)) { cursor.boot = boot; cursor.seq = 0; onGap(); }
              cursor.boot = boot;
              continue;
            }
            if (ev.kind === 'ping') continue;
            if (typeof ev.seq === 'number') cursor.seq = Math.max(cursor.seq, ev.seq);
            onEvent(ev);
          }
        }
      } catch {  }
      if (!stopped && !kicked) await new Promise((r) => setTimeout(r, 2000));
      kicked = false;
    }
  };
  void run();
  return {stop: () => { stopped = true; ctrl?.abort(); }, kick: () => { if (stopped) return; kicked = true; ctrl?.abort(); }};
}

export type HomeMumuItem = {kind: 'nana' | 'mumu' | 'peer' | 'sent' | 'step' | 'group' | 'groupsaid'; at: string | null; text: string; name?: string; to?: string; queued?: boolean;
  id?: string | null; images?: number[]; imageCount?: number;
  files?: {name: string; path: string; size: number | null}[]};
export type HomeMumuAttachment = {name: string; mediaType: string; base64: string};
export type GroupLine = {id: number; at: string; from: 'nana' | 'dd' | 'mumu'; text: string; to?: ('dd' | 'mumu')[]};
export type GroupView = {version: number; lines: GroupLine[]; held: number; cap: number; answering: {dd: boolean; mumu: boolean}; mumuOn: boolean};
export type HomeMumuView = {name: string; live: boolean; busy: boolean; problem: string | null; context: {total: number; max: number; pct: number} | null; items: HomeMumuItem[]};
