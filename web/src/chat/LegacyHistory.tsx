import {useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject} from 'react';
import type {LegacyItem, LegacyPage, LegacyPart} from '../types';
import {SafeMarkdown} from '../ui/SafeMarkdown';
import {Face, LongText, time} from '../ui/common';

const SOURCE_TEXT: Record<string, string> = {claude_ai: 'claude.ai', cherry: 'Cherry Studio'};

export function LegacyHistory({load, scroller}: {load: (before?: number) => Promise<LegacyPage>; scroller: RefObject<HTMLDivElement | null>}) {
  const [items, setItems] = useState<LegacyItem[]>([]);
  const [start, setStart] = useState<number | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const anchor = useRef<{height: number; top: number} | null>(null);

  const fetchPage = useCallback(async (before?: number) => {
    setState('loading');
    try {
      const page = await load(before);
      const el = scroller.current;
      anchor.current = el ? {height: el.scrollHeight, top: el.scrollTop} : null;
      setItems((old) => [...page.items, ...old]);
      setStart(page.start);
      setState('ok');
    } catch {
      setState('error');
    }
  }, [load, scroller]);

  useEffect(() => { void fetchPage(); }, [fetchPage]);

  useLayoutEffect(() => {
    const el = scroller.current, a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollTop = a.top + (el.scrollHeight - a.height);
  }, [items, scroller]);

  return (
    <section className="legacy" aria-label="搬家前的记录">
      {start !== null && start > 0 && (
        <p className="earlier">
          <button type="button" className="link-btn" disabled={state === 'loading'} onClick={() => void fetchPage(start)}>
            {state === 'loading' ? '读取中…' : '更早的'}
          </button>
        </p>
      )}
      {start === 0 && <p className="legacy-edge" role="note">这是 DD 最早的记录</p>}
      {state === 'error' && <p className="legacy-edge bad" role="alert">搬家前的记录读取失败。<button type="button" className="link-btn" onClick={() => void fetchPage(start ?? undefined)}>重试</button></p>}
      <ol className="msg-list">
        {items.map((it) => <li key={it.index}><LegacyMessage item={it} /></li>)}
      </ol>
      {items.length > 0 && <div className="legacy-end" role="note">以上是搬家前的记录（claude.ai 两段窗口和 Cherry Studio）。DD 的上下文里也是这些。</div>}
    </section>
  );
}

export function LegacyMessage({item}: {item: LegacyItem}) {
  const lead: LegacyPart[] = [];
  let i = 0;
  while (i < item.parts.length && item.parts[i].kind === 'mark') lead.push(item.parts[i++]);
  const body = item.parts.slice(i);
  const dd = item.role === 'assistant';
  return (
    <>
      {lead.map((m, k) => <div key={k} className="wake-divider legacy-mark" role="note">{m.kind === 'mark' ? m.text : ''}</div>)}
      {body.length > 0 && (
        <article className={`msg ${dd ? 'msg-dd' : 'msg-user'} legacy-msg`} aria-label={dd ? 'DD（搬家前）' : '你（搬家前）'} data-legacy={item.index}>
          <Face who={dd ? 'dd' : 'nana'} />
          <header className="msg-head">
            <span className="who">{dd ? 'DD' : '你'}</span>
            {item.createdAt !== null && <time dateTime={new Date(item.createdAt).toISOString()}>{time(item.createdAt)}</time>}
            <span className="muted legacy-src">{SOURCE_TEXT[item.source] ?? item.source}</span>
          </header>
          {body.map((p, k) => <LegacyPartView key={k} part={p} dd={dd} />)}
        </article>
      )}
    </>
  );
}

function LegacyPartView({part, dd}: {part: LegacyPart; dd: boolean}) {
  switch (part.kind) {
    case 'text':
      return dd
        ? <div className="msg-body"><LongText text={part.text} limit={3000} render={(t) => <SafeMarkdown text={t} />} /></div>
        : <div className="msg-body plain"><LongText text={part.text} limit={2000} /></div>;
    case 'mark':
      return <div className="wake-divider legacy-mark" role="note">{part.text}</div>;
    case 'tool':
      return (
        <details className="legacy-tool">
          <summary><span aria-hidden="true">⚙</span> {part.name}{part.error ? ' · 出错' : ''}{part.capped ? ' · 结果已截断' : ''}</summary>
          <pre className="legacy-io"><strong>输入</strong>{'\n'}{part.input}</pre>
          <pre className="legacy-io"><strong>{part.error ? '错误' : '结果'}</strong>{'\n'}{part.output}</pre>
        </details>
      );
    case 'attachment':
      return <p className="legacy-att"><span aria-hidden="true">📎</span> {part.title}</p>;
    default:
      return null;
  }
}
