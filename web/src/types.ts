
export type LegacyPart =
  | {kind: 'mark'; text: string}
  | {kind: 'text'; text: string}
  | {kind: 'tool'; name: string; input: string; output: string; error: boolean; capped: boolean}
  | {kind: 'attachment'; title: string}
  | {kind: 'other'; type: string};
export interface LegacyItem {index: number; role: 'user' | 'assistant'; createdAt: number | null; source: string; parts: LegacyPart[]}
export interface LegacyPage {total: number; start: number; items: LegacyItem[]; hasEarlier: boolean}

export type TurnStep =
  | {kind: 'thinking'; text: string}
  | {kind: 'text'; text: string}
  | {kind: 'tool'; id: string; name: string; input: unknown; result: {text: string; isError: boolean} | null};

export type Origin = 'nana' | 'wake' | 'alarm' | 'relay' | 'host' | 'garden' | 'poker' | 'mail' | 'mumu' | 'group' | 'shell';
export interface UserItem {id: string; kind: 'user'; at: number | null; origin: Origin; text: string;
  attachments: {kind: 'image' | 'document'; name: string | null; index?: number; dataUrl?: string}[]; rewindable?: boolean;
  gardenKind?: 'game_turn' | 'table_mention'; shellKind?: string;
  added?: string[];
  folded?: string[]}
export interface TurnItem {id: string; kind: 'turn'; at: number | null; steps: TurnStep[]; quiet?: boolean}
export interface NoteItem {id: string; kind: 'note'; at: number | null; text: string}
export type Item = UserItem | TurnItem | NoteItem;
export interface DayCount {day: string; talk: number; all: number}
export interface DayPage {day: string; legacy: LegacyItem[]; items: Item[]; prev: string | null; next: string | null}
export type SearchWho = 'all' | 'nana' | 'dd';
export interface SearchHit {day: string; at: number | null; who: 'nana' | 'dd'; ref: string; text: string}
export interface SearchResult {q: string; who: SearchWho; total: number; hits: SearchHit[]}
export interface HisReading {id: string; at: number | null; from: number | null; to: number | null; text: string; quiet: boolean}
export interface HisBook {id: string; title: string; author: string | null; format: 'txt' | 'epub'; position: number | null; length: number | null; percent: number | null; lastAt: number | null; readings: HisReading[]}
export interface HerNote {id: string; at: number | null; text: string; quote?: string | null; chapter: string | null}
export interface HerBook {bookId: string; title: string; author: string | null; percent: number | null; finished: boolean; chapter: number | null; lastAt: number | null;
  readingSeconds: number | null; line: string | null; thoughts: HerNote[]; highlights: HerNote[]}
export interface ShelfProgress {fraction: number; cfi: string | null; label: string | null; at: number}
export interface ShelfBook {id: string; title: string; author: string | null; format: string; size: number; addedAt: number; openedAt: number | null;
  progress: ShelfProgress | null; cover: string | null}
export interface StudyView {his: {books: HisBook[]};
  hers: {configured: boolean; books: HerBook[]; fetchedAt: number | null; refreshing: boolean; error: string | null; upgrade: string | null}}
export interface TopicCard {slot: '近' | '远' | '实事'; title: string | null; failed: boolean; why: string | null; source: string | null; url: string | null;
  summary: string | null; direction: string | null; word: string | null; hn: string | null; published: string | null; fetchedAt: string | null;
  image?: string | null;
  seed: {date: string | null; why: string | null} | null; openedAt: number | null;
  said: {at: number | null; text: string} | null}
export interface TopicDay {date: string; items: TopicCard[]; wakeAt: number | null; fileOpenedAt: number | null}
export interface BoxItem {id: number; at: number | null; locked: boolean; title?: string | null; sentAt?: number | null}
export interface BoxView {items: BoxItem[]; boxError?: string}

export interface TopicsView {days: TopicDay[]; otherSeeds: {date: string | null; title: string | null; url: string | null; why: string | null; line: string}[]}
export interface HistoryPage {total: number; start: number; items: Item[]; hasEarlier: boolean; cursor: {boot: string; seq: number; head: string | null} | null}

export interface ContextView {
  contextLimit: number; remindAt: number | null; rolloverPending: boolean; windowEpoch: number;
  inputTokens: number | null; at: number | null;
  start?: {rolledAt: number; keptFrom: number | null; title: string | null; segId: string | null; segFrom: string | null} | null;
  usage: {uncached: number | null; cacheRead: number | null; cacheWrite: number | null; output: number | null} | null;
}
export interface WakeRecord {at: number; outcome: 'spoke' | 'quiet' | 'stopped' | 'error' | 'skipped'; text?: string | null; reason?: string | null}
export interface AlarmView {id: string; at: number; note: string; repeat: string}
export interface WakeView {enabled: boolean; paused: boolean; running: boolean; intervalMs: number; nextAt: number | null; history: WakeRecord[]; lastOutcome?: WakeRecord | null;
  alarms?: AlarmView[]; alarmHistory?: {alarmId: string; note: string | null; at: number; outcome: string}[]}
export interface GardenState {
  status: 'idle' | 'waiting' | 'connecting' | 'connected' | 'stopped';
  reason: string | null; since: number; connectedAt: number | null; lastEventAt: number | null; wakes: number;
  forumPending: number; queued: string[]; log?: {at: string; reason: string; outcome: string}[];
}
export interface GardenTools {configured: boolean; error: string | null; connection: {status: string; tools: number | null; error: string | null} | null}
export interface WakePanelView {wake: WakeView; garden: GardenState | null}

export interface StatusView {
  version: string; boot: string; startedAt: number; pid: number;
  presence: {state: string; busy: boolean; model: string; effort: string; sessionId: string | null; switching: boolean};
  context: ContextView;
  wake: WakeView & {garden: GardenState | null};
  egress: {ok: boolean | null; loc: string | null; at: number | null; reason: string | null; blockedToday: number} | null;
  archive: {rows: number; events: number; lastSeq: number; lastReconcile: {at: number; added: number; attachments: number; missed: number} | null};
  backup: {ok: boolean; at: number; dir?: string; files?: number; bytes?: number; problems?: string[]; error?: string} | null;
  tools: {ready: boolean; error: string | null; children: Record<string, string> | null; garden?: GardenTools};
  window: {index: number | null; sessionId: string | null};
  errors: {at: number; code: string; message: string}[];
  mumu?: MumuView | null;
}
export interface MumuJob {
  id: string; kind: '查' | '改'; task: string; status: 'running' | 'done' | 'failed' | 'stopped' | 'interrupted';
  startedAt: number; endedAt: number | null; minutes: number; lastStep: string | null; lastAt: number | null; steps: number;
  review: string | null; error: string | null; resultFile: string;
}
export interface MumuView {jobs: MumuJob[]; limits: Record<string, number>}
export interface SessionInfo {authenticated: boolean; models: {value: string; label: string}[]; efforts: string[]; via?: 'local' | 'remote'; device?: {id: string; name: string} | null}
export interface DevicesView {
  remote: string | null; current: string | null; pairPending: boolean; pairLocked: boolean; push: boolean;
  devices: {id: string; name: string; createdAt: number; lastSeenAt: number; push: boolean}[];
}

export type Pending =
  | {kind: 'image'; name: string; mediaType: string; base64: string; size: number}
  | {kind: 'pdf'; name: string; base64: string; size: number}
  | {kind: 'text'; name: string; text: string; size: number};

export type AvatarWho = 'dd' | 'nana';
export interface AvatarEntry {id: string; url: string; builtin: boolean}
export interface AvatarView {choice: Record<AvatarWho, {id: string; url: string | null}>; library: AvatarEntry[]}
export interface KaomojiEntry {group: string; text: string}
export interface KaomojiMine {added: KaomojiEntry[]; removed: KaomojiEntry[]}

export interface MarkView {id: number; item: string; quote: string; mark: string; note: string | null; by: 'Nana' | 'DD'; at: number}
export interface ShadowCandidate {id: string; kind: 'moment' | 'softfact' | 'event'; title: string; time: string | null; rerank: number | null; entity: boolean; blocked: string | null; prev?: string | null; inView?: number}
export interface ShadowView {live?: boolean; id: string; row: string; at: string; text: string; side: string; hit: string | null; pointer: string | null; state: string; why: string; judge: string | null;
  candidates: ShadowCandidate[]; feedback: {verdict: string; note: string | null; at: string} | null;
  style?: string | null; herSays?: string | null; about?: string | null; sieve?: {pass: boolean; what: string; error: string | null} | null;
  sieveDropped?: string | null; noLine?: string | null; liveMs?: number | null; overLimit?: boolean;
  sim?: {at: string | null; mode?: 'before' | 'after'; opened: boolean; quiet: boolean; text: string | null; tools?: string[]; images?: number; skipped: string | null; error: string | null} | null}
