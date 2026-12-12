// Just the parts of foliate-js the 书房 reader uses (src/reader/).
export interface TocItem { label: string; href: string; subitems?: TocItem[] | null }
export interface FoliateBook {
  metadata?: {title?: unknown; author?: unknown; language?: unknown};
  toc?: TocItem[];
  sections: {linear?: string}[];
  getCover?: () => Promise<Blob | null> | Blob | null;
  destroy?: () => void;
}
export interface Relocate {
  fraction: number;
  section?: {current: number; total: number};
  location?: {current: number; next: number; total: number};
  tocItem?: {label?: string; href?: string} | null;
  cfi?: string;
}
export interface Paginator extends HTMLElement {
  page: number;
  pages: number;
  setStyles(css: string | [string, string]): void;
  next(): Promise<void>;
  prev(): Promise<void>;
}
export declare class View extends HTMLElement {
  book: FoliateBook;
  renderer: Paginator;
  lastLocation: Relocate | null;
  open(book: File | Blob | FoliateBook | string): Promise<void>;
  init(opts: {lastLocation?: string | null; showTextStart?: boolean}): Promise<void>;
  goTo(target: string | number): Promise<unknown>;
  goToFraction(fraction: number): Promise<void>;
  getSectionFractions(): number[];
  prev(distance?: number): Promise<void>;
  next(distance?: number): Promise<void>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  close(): void;
}
export declare class UnsupportedTypeError extends Error {}
export declare function makeBook(file: File | Blob | string): Promise<FoliateBook>;
