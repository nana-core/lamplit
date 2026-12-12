
export interface TxtSection { id: number; load: () => string; unload: () => void; createDocument: () => Document; size: number; linear: 'yes' }
export interface TxtBook {
  metadata: {title: string; author: string; language: string};
  dir: 'ltr';
  sections: TxtSection[];
  toc: {label: string; href: string}[];
  resolveHref: (href: string) => {index: number};
  splitTOCHref: (href: string) => [number, null];
  getTOCFragment: () => null;
  isExternal: () => boolean;
  getCover: () => null;
  destroy: () => void;
}

export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
  try { return new TextDecoder('utf-8', {fatal: true}).decode(b); }
  catch { return new TextDecoder('gb18030').decode(b); }
}

const NUM = '0-9０-９零〇一二三四五六七八九十百千万两';
export const HEADING = new RegExp(
  `^(?:第[${NUM}]+[章节回卷部篇集幕话]|(?:楔子|序章|序言|序|引子|引言|前言|后记|尾声|终章|番外|附录)(?![\\u4e00-\\u9fff]{6})|(?:chapter|part)\\s+[0-9ivxlc]+)(?:[\\s:：·、.．—-].*)?$`, 'i');

export interface Chapter { title: string; lines: string[] }

export function splitChapters(text: string, fallbackTitle = '正文', partChars = 8000): Chapter[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^[\s　]+|[\s　]+$/g, '')).filter((l) => l.length);
  const out: Chapter[] = [];
  let cur: Chapter | null = null;
  for (const l of lines) {
    if (l.length <= 40 && HEADING.test(l)) { cur = {title: l, lines: []}; out.push(cur); continue; }
    if (!cur) { cur = {title: '开头', lines: []}; out.push(cur); }
    cur.lines.push(l);
  }
  const headed = out.filter((c) => c.title !== '开头').length;
  if (headed >= 2) return out.filter((c) => c.title !== '开头' || c.lines.join('').length > 0);
  const parts: Chapter[] = [];
  let part: Chapter = {title: '', lines: []}, n = 0;
  for (const c of out) for (const l of [...(c.title !== '开头' ? [c.title] : []), ...c.lines]) {
    part.lines.push(l); n += l.length;
    if (n >= partChars) { parts.push(part); part = {title: '', lines: []}; n = 0; }
  }
  if (part.lines.length || !parts.length) parts.push(part);
  const start = (p: Chapter) => { const l = p.lines[0] ?? ''; return Array.from(l).length > 16 ? Array.from(l).slice(0, 16).join('') + '…' : l; };
  return parts.map((p, i) => ({...p, title: parts.length === 1 ? fallbackTitle : `第 ${i + 1} 部分 · ${start(p)}`}));
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function chapterHtml(c: Chapter, showTitle = true): string {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(c.title)}</title></head><body class="dd-txt">`
    + (showTitle ? `<h2>${esc(c.title)}</h2>` : '') + c.lines.map((l) => `<p>${esc(l)}</p>`).join('') + '</body></html>';
}

export function makeTxtBook(text: string, title: string): TxtBook {
  const chapters = splitChapters(text, title);
  const urls: string[] = [];
  const parts = chapters.length > 1 && chapters[0].title.startsWith('第 1 部分');
  const sections = chapters.map((c, i): TxtSection => {
    const html = chapterHtml(c, !parts);
    const blob = new Blob([html], {type: 'text/html'});
    let url: string | null = null;
    return {
      id: i, linear: 'yes', size: blob.size,
      load: () => { url ??= URL.createObjectURL(blob); urls.push(url); return url; },
      unload: () => { if (url) { URL.revokeObjectURL(url); url = null; } },
      createDocument: () => new DOMParser().parseFromString(html, 'text/html'),
    };
  });
  return {
    metadata: {title, author: '', language: 'zh-CN'},
    dir: 'ltr',
    sections,
    toc: chapters.map((c, i) => ({label: c.title, href: String(i)})),
    resolveHref: (href) => ({index: Math.max(0, Math.min(sections.length - 1, Number(String(href).split('#')[0]) || 0))}),
    splitTOCHref: (href) => [Number(String(href).split('#')[0]) || 0, null],
    getTOCFragment: () => null,
    isExternal: () => false,
    getCover: () => null,
    destroy: () => { for (const u of urls) URL.revokeObjectURL(u); },
  };
}
