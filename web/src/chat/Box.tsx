import {useEffect, useState} from 'react';
import {api} from '../api';
import {Notice, TZ} from '../ui/common';
import {SafeMarkdown} from '../ui/SafeMarkdown';
import type {BoxItem, BoxView} from '../types';

const day = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString('zh-CN', {timeZone: TZ, month: 'long', day: 'numeric'}) : null);

const Lock = ({open}: {open: boolean}) => (
  <svg className="box-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <rect x="5" y="10.5" width="14" height="10" rx="2.4" />
    <path d={open ? 'M8.5 10.5V7.5a3.5 3.5 0 0 1 6.8-1.2' : 'M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3'} />
    <path d="M12 14.5v2.2" />
  </svg>
);

export function Box({onClose}: {onClose: () => void}) {
  const [view, setView] = useState<BoxView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<{item: BoxItem; text: string | null; err?: string} | null>(null);
  useEffect(() => { api.box().then((v) => { setView(v); setErr(null); }).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (open) setOpen(null); else onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);
  const read = (item: BoxItem) => {
    setOpen({item, text: null});
    api.boxItem(item.id).then((r) => setOpen((o) => (o?.item.id === item.id ? {item, text: r.text} : o)))
      .catch((e) => setOpen((o) => (o?.item.id === item.id ? {item, text: null, err: (e as Error).message} : o)));
  };
  const locked = view?.items.filter((i) => i.locked).length ?? 0;
  const given = view ? view.items.length - locked : 0;
  return (
    <section className="days box-page" aria-label="小黑盒">
      <header className="days-head">
        <button type="button" className="icon-btn" onClick={open ? () => setOpen(null) : onClose} aria-label={open ? '回到小黑盒' : '回到聊天'}>‹</button>
        <h2 className="days-title">{open ? (open.item.title || `第 ${open.item.id} 条`) : '小黑盒'}</h2>
        <span aria-hidden="true" />
      </header>
      <div className="days-scroll">
        {open ? (
          <article className="box-read">
            {open.err && <Notice tone="bad" role="alert">打不开：{open.err}</Notice>}
            {!open.text && !open.err && <p className="empty days-empty">读取中…</p>}
            {open.text && <SafeMarkdown text={open.text} />}
          </article>
        ) : (
          <div className="box-list">
            {err && <Notice tone="bad" role="alert">读不到小黑盒：{err}</Notice>}
            {view?.boxError && <Notice tone="warn">盒子那边没连上（{view.boxError}），只列出他给过你的。</Notice>}
            {!view && !err && <p className="empty days-empty">读取中…</p>}
            {view && <p className="topics-intro">DD 的小黑盒。锁着的只看得到第几条、哪天写的；他解锁给你的，点开就能看。{view.items.length > 0 && ` 一共 ${view.items.length} 条：锁着 ${locked}，给你的 ${given}。`}</p>}
            {view && !view.items.length && !view.boxError && <p className="empty days-empty">他还没往里写过。</p>}
            {view && view.items.length > 0 && (
              <ul className="box-grid">
                {view.items.map((i) => (
                  <li key={i.id}>
                    {i.locked ? (
                      <div className="box-card locked" aria-label={`第 ${i.id} 条，锁着`}>
                        <Lock open={false} />
                        <span className="box-no">第 {i.id} 条</span>
                        <span className="box-when">{day(i.at) ? `${day(i.at)}写的` : ' '}</span>
                        <span className="box-st">锁着</span>
                      </div>
                    ) : (
                      <button type="button" className="box-card given" onClick={() => read(i)} aria-label={`第 ${i.id} 条，给你的：${i.title ?? ''}`}>
                        <Lock open />
                        <span className="box-no">第 {i.id} 条</span>
                        {i.title && <span className="box-title">{i.title}</span>}
                        <span className="box-when">{day(i.sentAt) ? `${day(i.sentAt)}给你的` : '给你的'}</span>
                        <span className="box-st">点开看</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
