import {Fragment, type ReactNode} from 'react';

export function safeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  return url.href;
}

type Block =
  | {t: 'code'; lang: string; text: string}
  | {t: 'h'; level: number; text: string}
  | {t: 'quote'; lines: string[]}
  | {t: 'ul' | 'ol'; items: string[]}
  | {t: 'hr'}
  | {t: 'p'; lines: string[]};

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)\s*([\w+-]*)\s*$/.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !new RegExp('^\\s*' + fence[1] + '\\s*$').test(lines[i])) body.push(lines[i++]);
      i++;
      out.push({t: 'code', lang: fence[2], text: body.join('\n')});
      continue;
    }
    if (/^\s*$/.test(line)) { i++; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { out.push({t: 'h', level: h[1].length, text: h[2]}); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { out.push({t: 'hr'}); i++; continue; }
    if (/^\s*>/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push({t: 'quote', lines: q});
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*+]\s+/, ''));
      out.push({t: 'ul', items});
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      out.push({t: 'ol', items});
      continue;
    }
    const p: string[] = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^\s*(```|~~~)/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i])) p.push(lines[i++]);
    out.push({t: 'p', lines: p});
  }
  return out;
}

const INLINE = /(`+)([\s\S]*?)\1|!\[([^\]]*)\]\(([^)\s]*)[^)]*\)|\[([^\]]+)\]\(([^)\s]*)[^)]*\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|(https?:\/\/[^\s<>()"'`]+)/g;

export function renderInline(text: string, keyBase = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const key = `${keyBase}-${n++}`;
    if (m[1] !== undefined) {
      out.push(<code key={key} className="md-inline-code">{m[2]}</code>);
    } else if (m[3] !== undefined) {
      out.push(<span key={key} className="md-blocked" title="图片未加载（安全策略：不自动加载远程资源）">
        [图片未加载：{m[3] || '无描述'}] <span className="md-url">{m[4]}</span></span>);
    } else if (m[5] !== undefined) {
      out.push(<SafeLink key={key} href={m[6]}>{m[5]}</SafeLink>);
    } else if (m[7] !== undefined || m[8] !== undefined) {
      out.push(<strong key={key}>{m[7] ?? m[8]}</strong>);
    } else if (m[9] !== undefined) {
      out.push(<em key={key}>{m[9]}</em>);
    } else if (m[10] !== undefined) {
      out.push(<SafeLink key={key} href={m[10]}>{m[10]}</SafeLink>);
    }
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function SafeLink({href, children}: {href: string; children: ReactNode}) {
  const safe = safeHref(href);
  if (!safe) {
    return (
      <span className="md-blocked" title="已拦截：只允许 http/https 链接">
        {children} <span className="md-url">[已拦截的链接：{href}]</span>
      </span>
    );
  }
  let host = '';
  try { host = new URL(safe).host; } catch {  }
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer"
      title={`外部链接，将在新窗口打开：${safe}`}>
      {children}<span className="md-ext" aria-label={`外部链接 ${host}`}> ↗</span>
    </a>
  );
}

export function SafeMarkdown({text}: {text: string}) {
  const blocks = parseBlocks(text);
  return (
    <div className="md">
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.t) {
          case 'code':
            return <pre key={k} className="md-code" data-lang={b.lang || undefined}><code>{b.text}</code></pre>;
          case 'h': {
            const Tag = (`h${Math.min(6, b.level + 2)}`) as 'h3';
            return <Tag key={k} className="md-h">{renderInline(b.text, k)}</Tag>;
          }
          case 'hr':
            return <hr key={k} />;
          case 'quote':
            return <blockquote key={k}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{renderInline(l, `${k}-${j}`)}</Fragment>)}</blockquote>;
          case 'ul':
            return <ul key={k}>{b.items.map((it, j) => <li key={j}>{renderInline(it, `${k}-${j}`)}</li>)}</ul>;
          case 'ol':
            return <ol key={k}>{b.items.map((it, j) => <li key={j}>{renderInline(it, `${k}-${j}`)}</li>)}</ol>;
          case 'p':
            return <p key={k}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{renderInline(l, `${k}-${j}`)}</Fragment>)}</p>;
        }
      })}
    </div>
  );
}
