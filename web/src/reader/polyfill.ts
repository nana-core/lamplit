
type Key = PropertyKey;
const O = Object as unknown as {groupBy?: unknown};
const M = Map as unknown as {groupBy?: unknown};

if (typeof O.groupBy !== 'function') {
  Object.defineProperty(Object, 'groupBy', {
    configurable: true, writable: true,
    value<T>(items: Iterable<T>, key: (item: T, i: number) => Key) {
      const out = Object.create(null) as Record<Key, T[]>;
      let i = 0;
      for (const item of items) { const k = key(item, i++); (out[k] ??= []).push(item); }
      return out;
    },
  });
}
if (typeof M.groupBy !== 'function') {
  Object.defineProperty(Map, 'groupBy', {
    configurable: true, writable: true,
    value<T, K>(items: Iterable<T>, key: (item: T, i: number) => K) {
      const out = new Map<K, T[]>();
      let i = 0;
      for (const item of items) { const k = key(item, i++); const a = out.get(k); if (a) a.push(item); else out.set(k, [item]); }
      return out;
    },
  });
}

export {};
