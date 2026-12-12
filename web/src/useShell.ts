import {useCallback, useEffect, useRef, useState} from 'react';
import {api, ApiError, authLost, onAuthLost, openStream, type StreamEvent} from './api';
import type {Item, Pending, StatusView, TurnStep, UserItem} from './types';
import {keepHistory, keepStatus, keptHistory, keptStatus} from './snapshot';

export interface LiveTurn {steps: TurnStep[]; partial: {type: 'text' | 'thinking'; text: string} | null; startedBy: UserItem['origin'] | null}
export interface ShellState {
  items: Item[]; start: number; hasEarlier: boolean; loading: boolean; error: string | null;
  liveUsers: UserItem[]; live: LiveTurn | null; busy: boolean; status: StatusView | null; notice: string | null; authLost?: boolean;
  reach?: 'unknown' | 'ok' | 'down';
}
type Block = {type: string; text?: string; thinking?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean};

const resultText = (c: unknown): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x?.type === 'text' ? x.text : x?.type === 'image' ? '［图片］' : '')).join('') : JSON.stringify(c ?? null);
export const unreachable = (e: unknown) => !(e instanceof ApiError) && e instanceof TypeError;
export const errorText = (e: unknown) => unreachable(e) ? '连不上外壳（网断了，或者电脑那边睡着了）'
  : e instanceof ApiError ? (e.message !== e.code ? e.message : e.code) : String((e as Error)?.message ?? e);

export function applyEvent(turn: LiveTurn | null, ev: StreamEvent): LiveTurn | null {
  if (ev.kind !== 'sdk') return turn;
  const m = ev.msg as {type: string; parent_tool_use_id?: string | null; event?: {type: string; content_block?: Block; delta?: {type: string; text?: string; thinking?: string}}; message?: {content?: Block[] | string}};
  if (!m || m.parent_tool_use_id) return turn;
  const t: LiveTurn = turn ? {...turn, steps: [...turn.steps]} : {steps: [], partial: null, startedBy: null};
  if (m.type === 'stream_event' && m.event) {
    const e = m.event;
    if (e.type === 'content_block_start' && (e.content_block?.type === 'text' || e.content_block?.type === 'thinking')) t.partial = {type: e.content_block.type, text: ''};
    else if (e.type === 'content_block_delta' && t.partial) {
      if (e.delta?.type === 'text_delta') t.partial = {...t.partial, text: t.partial.text + (e.delta.text ?? '')};
      else if (e.delta?.type === 'thinking_delta') t.partial = {...t.partial, text: t.partial.text + (e.delta.thinking ?? '')};
    }
    return t;
  }
  if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
    for (const b of m.message.content) {
      if (b.type === 'thinking') t.steps.push({kind: 'thinking', text: b.thinking ?? ''});
      else if (b.type === 'text' && b.text) t.steps.push({kind: 'text', text: b.text});
      else if (b.type === 'tool_use') t.steps.push({kind: 'tool', id: b.id ?? '', name: b.name ?? '', input: b.input ?? null, result: null});
    }
    t.partial = null;
    return t;
  }
  if (m.type === 'user' && Array.isArray(m.message?.content)) {
    for (const b of m.message.content) {
      if (b.type !== 'tool_result') continue;
      const i = t.steps.findIndex((s) => s.kind === 'tool' && s.id === b.tool_use_id);
      if (i >= 0) t.steps[i] = {...(t.steps[i] as Extract<TurnStep, {kind: 'tool'}>), result: {text: resultText(b.content), isError: b.is_error === true}};
    }
    return t;
  }
  return turn;
}

export function mergeNewest(items: Item[], start: number, page: {start: number; items: Item[]; hasEarlier: boolean}): {items: Item[]; start: number; hasEarlier: boolean} {
  if (!page.items.length) return {items: [], start: page.start, hasEarlier: page.hasEarlier};
  const at = items.findIndex((it) => it.id === page.items[0].id);
  if (at < 0) return {items: page.items, start: page.start, hasEarlier: page.hasEarlier};
  return {items: [...items.slice(0, at), ...page.items], start, hasEarlier: start > 0};
}

export function useShell(onReply?: (text: string, origin: UserItem['origin'] | null) => void, onReturned?: (text: string) => void) {
  const onReturnedRef = useRef(onReturned);
  onReturnedRef.current = onReturned;
  const kept = useRef<boolean | null>(null);
  const [s, setS] = useState<ShellState>(() => {
    const page = keptHistory(), status = keptStatus();
    kept.current = !!page;
    return {items: page?.items ?? [], start: page?.start ?? 0, hasEarlier: page?.hasEarlier ?? false, loading: !page, error: null,
      liveUsers: [], live: null, busy: false, status, notice: null, reach: 'unknown'};
  });
  const ref = useRef(s);
  ref.current = s;
  const cursor = useRef<{boot: string | null; seq: number}>({boot: null, seq: 0});
  const onReplyRef = useRef(onReply);
  const stoppedAt = useRef(0);
  onReplyRef.current = onReply;

  const loadStatus = useCallback(async () => {
    try { const status = await api.status(); setS((x) => ({...x, status, reach: 'ok', busy: x.live ? x.busy : status.presence.busy})); keepStatus(status); }
    catch (e) { if (unreachable(e)) setS((x) => (x.reach === 'down' ? x : {...x, reach: 'down'}));  }
  }, []);

  const refreshNewest = useCallback(async ({clearLive = false} = {}) => {
    try {
      const page = await api.history();
      const fromKept = kept.current;
      kept.current = false;
      setS((x) => ({...x, ...(fromKept ? {items: page.items, start: page.start, hasEarlier: page.hasEarlier} : mergeNewest(x.items, x.start, page)),
        loading: false, error: null, reach: 'ok', ...(clearLive ? {live: null, liveUsers: []} : {})}));
      keepHistory(page);
      return page;
    } catch (e) {
      setS((x) => ({...x, loading: false, error: errorText(e), ...(unreachable(e) ? {reach: 'down' as const} : {})}));
      return null;
    }
  }, []);

  const onEvent = useCallback((ev: StreamEvent) => {
    if (ev.kind === 'user_sent') {
      const u: UserItem = {id: String(ev.uuid), kind: 'user', at: Date.parse(String(ev.at)) || Date.now(), origin: (ev.origin as UserItem['origin']) ?? 'nana', text: String(ev.text ?? ''),
        attachments: (ev.attachments as UserItem['attachments']) ?? [], ...(Array.isArray(ev.added) && ev.added.length ? {added: ev.added as string[]} : {})};
      setS((x) => x.items.some((it) => it.id === u.id) ? x : x.liveUsers.some((it) => it.id === u.id) ? {...x, liveUsers: x.liveUsers.map((it) => (it.id === u.id ? u : it))}
        : {...x, liveUsers: [...x.liveUsers, u], live: x.live ?? {steps: [], partial: null, startedBy: u.origin}, busy: true});
      return;
    }
    if (ev.kind === 'send_failed') {
      stoppedAt.current = 0;
      setS((x) => ({...x, liveUsers: x.liveUsers.filter((u) => u.id !== ev.uuid), live: null, busy: false,
        notice: `${ev.stopped ? '停下了，这句没发给他' : `这句没发出去（${String(ev.reason ?? '')}）`}，放回输入框了${ev.files ? '；图片和文件要重新加' : ''}`}));
      onReturnedRef.current?.(String(ev.text ?? ''));
      return;
    }
    if (ev.kind === 'state') { setS((x) => ({...x, busy: ev.state === 'running'})); return; }
    if (ev.kind === 'turn_done') {
      const live = ref.current.live;
      if (ev.isError) {
        const stopped = stoppedAt.current > 0 && Date.now() - stoppedAt.current < 60000;
        setS((x) => ({...x, notice: stopped ? '停下了。' : `这一轮没有正常说完${ev.reason ? `：${String(ev.reason)}` : ev.subtype ? `（${String(ev.subtype)}）` : ''}`}));
      }
      stoppedAt.current = 0;
      if (typeof ev.reply === 'string' && ev.reply.trim()) onReplyRef.current?.(ev.reply, live?.startedBy ?? null);
      void refreshNewest({clearLive: true}).then(() => setS((x) => ({...x, live: null, liveUsers: x.items.length ? x.liveUsers.filter((u) => !x.items.some((it) => it.id === u.id)) : x.liveUsers, busy: false})));
      void loadStatus();
      return;
    }
    if (ev.kind === 'epoch_switched') {
      setS((x) => ({...x, notice: 'rollover 了：最早的几轮退出了 DD 的上下文，这里照样看得到。'}));
      void refreshNewest({clearLive: true}).then(() => setS((x) => ({...x, live: null, busy: false})));
      void loadStatus();
      return;
    }
    if (ev.kind === 'rewound') { void refreshNewest({clearLive: true}); void loadStatus(); return; }
    if (ev.kind === 'egress' || ev.kind === 'context' || ev.kind === 'error') { void loadStatus(); return; }
    if (ev.kind === 'sdk') setS((x) => { const live = applyEvent(x.live, ev); return live === x.live ? x : {...x, live, busy: true}; });
  }, [refreshNewest, loadStatus]);

  useEffect(() => {
    let stream: ReturnType<typeof openStream> | null = null, alive = true;
    (async () => {
      const page = await refreshNewest();
      if (!alive) return;
      if (page?.cursor) cursor.current = {boot: page.cursor.boot, seq: page.cursor.seq};
      stream = openStream(onEvent, cursor.current, () => { void refreshNewest({clearLive: true}); }, authLost);
    })();
    void loadStatus();
    const t = setInterval(() => void loadStatus(), 20000);
    const offAuth = onAuthLost(() => setS((x) => ({...x, authLost: true, live: null, busy: false})));
    let kickTimer: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (kickTimer) clearTimeout(kickTimer);
      kickTimer = setTimeout(() => { stream?.kick(); void loadStatus(); }, 200);
    };
    document.addEventListener('visibilitychange', kick);
    window.addEventListener('pageshow', kick);
    window.addEventListener('online', kick);
    return () => {
      alive = false; stream?.stop(); clearInterval(t); offAuth(); if (kickTimer) clearTimeout(kickTimer);
      document.removeEventListener('visibilitychange', kick); window.removeEventListener('pageshow', kick); window.removeEventListener('online', kick);
    };
  }, [refreshNewest, onEvent, loadStatus]);

  const loadEarlier = useCallback(async () => {
    const x = ref.current;
    if (!x.hasEarlier) return;
    const page = await api.history(x.start);
    setS((y) => ({...y, items: [...page.items, ...y.items], start: page.start, hasEarlier: page.hasEarlier}));
  }, []);

  const send = useCallback(async (text: string, pending: Pending[]) => {
    const wire = pending.map((p) => p.kind === 'image' ? {mediaType: p.mediaType, base64: p.base64, name: p.name}
      : p.kind === 'pdf' ? {mediaType: 'application/pdf', base64: p.base64, name: p.name} : {mediaType: 'text/plain', text: p.text, name: p.name});
    await api.send(text, wire);
  }, []);
  const stop = useCallback(async () => { stoppedAt.current = Date.now(); await api.interrupt(); }, []);
  const rewind = useCallback(async (uuid: string, newText: string | null, onKept?: (t: string) => void) => {
    const resend = newText !== null && newText.trim() ? newText : null;
    if (resend) {
      const st = await api.status().catch(() => null);
      if (st?.egress && st.egress.ok === false) throw new Error('出口不对，先不发：原话没撤，等出口好了再改');
    }
    await api.rewind(uuid);
    await refreshNewest({clearLive: true});
    if (!resend) return;
    try { await api.send(resend, []); }
    catch (e) {
      onKept?.(resend);
      setS((x) => ({...x, notice: `原话撤掉了，改好的那句没发出去（${(e as Error).message}），放回输入框了`}));
    }
  }, [refreshNewest]);
  const setControls = useCallback(async (patch: {model?: string; effort?: string}) => { await api.controls(patch); await loadStatus(); }, [loadStatus]);
  const setWake = useCallback(async (patch: {enabled?: boolean; intervalMinutes?: number}) => { await api.wake(patch); await loadStatus(); }, [loadStatus]);
  const gardenReconnect = useCallback(async () => { await api.gardenReconnect().catch(() => {}); await loadStatus(); }, [loadStatus]);
  const deleteAlarm = useCallback(async (id: string) => { await api.deleteAlarm(id); await loadStatus(); }, [loadStatus]);
  const mumuStop = useCallback(async (id: string) => { await api.mumuStop(id).catch(() => {}); await loadStatus(); }, [loadStatus]);
  const mumuDismiss = useCallback(async (id: string) => { await api.mumuDismiss(id).catch(() => {}); await loadStatus(); }, [loadStatus]);
  const clearNotice = useCallback(() => setS((x) => ({...x, notice: null})), []);

  return {...s, loadEarlier, send, stop, rewind, setControls, setWake, gardenReconnect, deleteAlarm, mumuStop, mumuDismiss, clearNotice};
}
