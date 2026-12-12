import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';

type Block = {label?: string; text: string};
type Item = {head: string; text: string; cues?: string[]; sub?: string};
type Tool = {name: string; description: string};
type Section = {key: string; title: string; where: string; note?: string; blocks?: Block[]; items?: Item[]; tools?: {own: Tool[]; suite: Tool[]; cc: string[]}};

const SHORT: Record<string, string> = {system: '底子', self: '关于他自己', 'her-now': '她现在', hard: '硬事实', wake: '叫醒', group: '群聊', 'home-mumu': '在家的木木', letters: '信头', window: '换窗', tools: '工具'};
const TITLE: Record<string, string> = {system: '底子', window: '换窗时的话', tools: '工具说明', hard: '外壳补的硬事实'};
const Car = () => <svg className="car" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

function meta(s: Section) {
  if (s.key === 'hard') return `${s.items?.length ?? 0} 条`;
  if (s.key === 'tools') return `${(s.tools?.own.length ?? 0) + (s.tools?.suite.length ?? 0) + (s.tools?.cc.length ?? 0)} 个`;
  if (s.key === 'window') return '';
  return (s.title.match(/（(.+?)）/) ?? [])[1] ?? '';
}

function TextBox({text, label}: {text: string; label?: string}) {
  const box = useRef<HTMLDivElement>(null);
  const [fold, setFold] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => { const b = box.current; if (b) setFold(b.scrollHeight > b.clientHeight + 4); }, [text]);
  const click = () => {
    if (!fold || String(getSelection())) return;
    if (open) {
      const b = box.current!, sc = b.closest('.pbody')!, r = b.getBoundingClientRect(), t = sc.getBoundingClientRect().top;
      setOpen(false);
      if (r.top < t) requestAnimationFrame(() => { sc.scrollTop += b.getBoundingClientRect().top - t - 16; });
    } else setOpen(true);
  };
  return (
    <>
      {label && <div className="pr-label">{label}</div>}
      <div ref={box} className={`pr-box pr-txt${fold ? ' fold' : ''}${open ? ' open' : ''}`} onClick={click}><div className="pr-pre">{text.trim()}</div></div>
    </>
  );
}

function Hard({items}: {items: Item[]}) {
  const [all, setAll] = useState(false);
  const rest = items.length - 6;
  return (
    <>
      <div className={`pr-facts${all ? ' all' : ''}`}>
        {items.map((x, i) => {
          const [who, what] = x.head.split(' · ');
          return (
            <div key={i} className={`pr-fact${i >= 6 ? ' late' : ''}`}>
              <div className="pr-who">{who}<span>{what ?? ''}</span></div>
              <div><div className="pr-ft">{x.text}</div>{x.cues && x.cues.length > 0 && <div className="pr-cue">线索：{x.cues.join('、')}</div>}</div>
            </div>
          );
        })}
      </div>
      {rest > 0 && <button type="button" className="pr-more pr-all" onClick={() => setAll(!all)}>{all ? '收起' : `其余 ${rest} 条`}</button>}
    </>
  );
}

function Group({name, children, n}: {name: string; children: ReactNode; n: number}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`pr-grp${open ? ' open' : ''}`}>
      <button type="button" className="pr-gh" onClick={() => setOpen(!open)} aria-expanded={open}>{name}<span>{n || ''}</span><Car /></button>
      {open && <div className="pr-gb">{children}</div>}
    </div>
  );
}
function ToolRow({t}: {t: Tool}) {
  const [open, setOpen] = useState(false);
  const first = (t.description || '（没有说明）').split(/(?<=[。！？])|(?<=[.!?])\s/)[0];
  return (
    <div className={`pr-tool${open ? ' open' : ''}`}>
      <button type="button" className="pr-th" onClick={() => setOpen(!open)}><code>{t.name}</code><span>{first}</span></button>
      {open && <div className="pr-tb">{t.description || '（没有说明）'}</div>}
    </div>
  );
}

function Body({s}: {s: Section}) {
  if (s.blocks) return <>{s.blocks.map((b, i) => <TextBox key={i} text={b.text} label={b.label} />)}</>;
  if (s.items && s.key === 'hard') return <Hard items={s.items} />;
  if (s.items) return <div className="pr-box pr-heads">{s.items.map((x, i) => <span key={i} title={x.text}>{x.head}</span>)}</div>;
  if (s.tools) {
    const t = s.tools;
    return (
      <>
        <Group name="外壳自己的" n={t.own.length}>{t.own.map((x) => <ToolRow key={x.name} t={x} />)}</Group>
        <Group name="工具箱（记忆、日记、书房、时间…）" n={t.suite.length}>{t.suite.length ? t.suite.map((x) => <ToolRow key={x.name} t={x} />) : <div className="pr-cue pr-gn">工具箱现在没起来，看不到。</div>}</Group>
        <Group name="Claude Code 自带的" n={t.cc.length}><div className="pr-names">{t.cc.map((n) => <code key={n}>{n}</code>)}</div><div className="pr-cue pr-gn">说明是 Claude Code 自己写的，不在这里。</div></Group>
      </>
    );
  }
  return null;
}

export function Prompts() {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fetch('/ui/api/prompts', {credentials: 'same-origin', headers: {'x-dd-ui': '1'}}).then(async (res) => {
      if (res.status === 401) return setErr('要先登录：从聊天页左边的「基底」再打开这页。');
      if (!res.ok) return setErr('这会儿没取到，过一会儿刷新试试。');
      setSections(((await res.json()) as {sections: Section[]}).sections);
    }).catch(() => setErr('这会儿没取到，过一会儿刷新试试。'));
  }, []);
  const onScroll = () => {
    const el = body.current; if (!el || !sections) return;
    const top = el.getBoundingClientRect().top + 32;
    let at: string | null = null;
    el.querySelectorAll<HTMLElement>('.pr-sec').forEach((s) => { if (s.getBoundingClientRect().top <= top) at = s.dataset.k!; });
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) at = sections.at(-1)!.key;
    setCur(at ?? sections[0].key);
  };
  const go = (k: string) => {
    const el = body.current, s = el?.querySelector<HTMLElement>(`[data-k="${k}"]`);
    if (el && s) el.scrollTo({top: el.scrollTop + s.getBoundingClientRect().top - el.getBoundingClientRect().top - 8, behavior: 'smooth'});
  };
  return (
    <div className="mem prm">
      <header className="head phead"><div className="ptitle"><b>基底</b></div></header>
      <div className="pbody" ref={body} onScroll={onScroll}>
        {err ? <p className="empty">{err}</p> : !sections ? <p className="empty">正在取…</p> : (
          <div className="pr">
            <nav className="pr-nav" aria-label="目录">{sections.map((s, i) => (
              <button type="button" key={s.key} className={(cur ?? sections[0].key) === s.key || (!cur && !i) ? 'on' : ''} onClick={() => go(s.key)}>{SHORT[s.key] ?? s.title.replace(/（.*?）/g, '')}</button>
            ))}</nav>
            <div className="pr-col">{sections.map((s) => (
              <section key={s.key} className="pr-sec" data-k={s.key}>
                <div className="sec-h"><b>{TITLE[s.key] ?? s.title.replace(/（.*?）/g, '')}</b><span>{meta(s)}</span></div>
                {s.note && <p className="pr-note">{s.note}</p>}
                <Body s={s} />
                {s.where && <div className="pr-where">{s.where}</div>}
              </section>
            ))}</div>
          </div>
        )}
      </div>
    </div>
  );
}
