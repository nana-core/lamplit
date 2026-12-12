import {useCallback, useEffect, useRef, useState} from 'react';
import {api} from '../api';
import {Notice} from '../ui/common';
import type {ShelfBook} from '../types';

export const ACCEPT = '.epub,.txt,.mobi,.azw3,.azw,.fb2,.fbz,.cbz';
const OK_EXT = /\.(epub|txt|mobi|azw3|azw|fb2|fbz|cbz)$/i;

async function readMeta(file: File): Promise<{title?: string; author?: string; cover?: string | null}> {
  if (/\.txt$/i.test(file.name)) return {};
  try {
    const {openBookFile, bookTitle, bookAuthor, coverDataUrl} = await import('../reader/Reader');
    const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() ?? 'epub';
    const book = await openBookFile(file, ext, file.name);
    const blob = await Promise.resolve(book.getCover?.()).catch(() => null);
    const out = {title: bookTitle(book) || undefined, author: bookAuthor(book) || undefined, cover: blob ? await coverDataUrl(blob) : null};
    book.destroy?.();
    return out;
  } catch { return {}; }
}

const pct = (f: number) => (f >= 0.995 ? '读完了' : `${Math.max(1, Math.round(f * 100))}%`);

export function Shelf({title}: {title?: string} = {}) {
  const [books, setBooks] = useState<ShelfBook[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api.books().then((r) => { setBooks(r.books); setErr(null); }).catch((e) => setErr((e as Error).message));
  }, []);
  useEffect(() => { load(); }, [load]);
  const closeEdit = useCallback(() => { setEditing(null); load(); }, [load]);

  const importFiles = useCallback(async (files: File[]) => {
    const said: string[] = [];
    for (const f of files) {
      if (!OK_EXT.test(f.name)) { said.push(`《${f.name}》这种格式还打不开（能导：EPUB、TXT、MOBI、AZW3、FB2、CBZ）。`); continue; }
      setBusy((b) => [...b, f.name]);
      try {
        const meta = await readMeta(f);
        const r = await api.uploadBook(f, {title: meta.title, author: meta.author});
        if (r.duplicate) said.push(`《${r.book.title}》已经在书架上了。`);
        else if (meta.cover) await api.bookMeta(r.book.id, {cover: meta.cover}).catch(() => {});
      } catch (e) {
        said.push(`《${f.name}》没导进来：${(e as Error).message}`);
      } finally {
        setBusy((b) => b.filter((n) => n !== f.name));
      }
    }
    setNotes(said);
    load();
  }, [load]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) void importFiles(files);
  };

  return (
    <section className={`shelf${over ? ' over' : ''}`} aria-label="书架"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }} onDrop={onDrop}>
      <div className="shelf-head">
        {title && <h3 className="shelf-name"><b>{title}</b>{books && <span>{books.length} 本</span>}</h3>}
        <button type="button" className="shelf-import" onClick={() => input.current?.click()}>＋ 导入书</button>
        <span className="shelf-hint">EPUB、TXT、MOBI、AZW3、FB2 都行，也可以直接拖进来</span>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden aria-label="选书"
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void importFiles(fs); }} />
      </div>
      {busy.length > 0 && <p className="shelf-busy">正在放上书架：{busy.map((n) => `《${n.replace(/\.[^.]+$/, '')}》`).join('')}</p>}
      {notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
      {err && <Notice tone="bad" role="alert">读不到书架：{err}</Notice>}
      {books && !books.length && !busy.length && <p className="empty shelf-empty">书架还是空的。点「导入书」，或者把书拖到这里。</p>}
      <ol className="shelf-grid">
        {books?.map((b) => (
          <li key={b.id} className="shelf-item">
            <a className="shelf-open" href={`/read?id=${b.id}`} aria-label={`读《${b.title}》`}>
              {b.cover ? <img className="shelf-cover" src={b.cover} alt="" /> : (
                <span className="shelf-cover shelf-plain" aria-hidden="true">
                  <span className="shelf-plain-title">{b.title}</span>
                  {b.author && <span className="shelf-plain-author">{b.author}</span>}
                </span>
              )}
              {b.progress && <span className="shelf-bar"><span style={{width: `${Math.round(b.progress.fraction * 100)}%`}} /></span>}
            </a>
            <div className="shelf-info">
              <span className="shelf-title">{b.title}</span>
              <span className="shelf-sub">{b.progress ? pct(b.progress.fraction) : '还没读'}{b.author ? ` · ${b.author}` : ''}</span>
              <button type="button" className="shelf-more" aria-label={`《${b.title}》的更多`} aria-expanded={editing === b.id}
                onClick={() => setEditing((x) => (x === b.id ? null : b.id))}>⋯</button>
            </div>
            {editing === b.id && <Edit book={b} onDone={closeEdit} />}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Edit({book, onDone}: {book: ShelfBook; onDone: () => void}) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author ?? '');
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onDone(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);
  const run = async (what: string, job: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await job(); onDone(); } catch (e) { setErr(`${what}没成：${(e as Error).message}`); setBusy(false); }
  };
  return (
    <div className="shelf-veil" onClick={(e) => { if (e.target === e.currentTarget) onDone(); }}>
      <div className="shelf-edit" role="dialog" aria-label={`《${book.title}》`}>
        <p className="shelf-edit-head">《{book.title}》</p>
        <label>书名<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></label>
        <label>作者<input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} /></label>
        <div className="shelf-edit-row">
          <button type="button" disabled={busy} onClick={() => void run('保存', () => api.bookMeta(book.id, {title, author}))}>保存</button>
          {!sure ? <button type="button" className="danger" disabled={busy} onClick={() => setSure(true)}>从书架拿掉</button>
            : <button type="button" className="danger on" disabled={busy} onClick={() => void run('拿掉', () => api.deleteBook(book.id))}>真的拿掉（文件也删）</button>}
        </div>
        {err && <p className="shelf-edit-err" role="alert">{err}</p>}
      </div>
    </div>
  );
}
