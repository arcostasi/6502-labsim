/**
 * Structural sharing for UI snapshots: returns `next`, but with every part
 * that is value-equal to the matching part of `prev` replaced by `prev`'s own
 * object (and `prev` itself when nothing changed at all). React.memo'd panels
 * then see unchanged props as the same references and skip their renders.
 *
 * Plain objects, arrays and typed arrays are compared by value; arrays and
 * typed arrays longer than `maxScan` are compared by reference only (big
 * buffers are expected to keep their identity while unchanged).
 */
export function share<T>(prev: T, next: T, maxScan = 256): T {
  if (Object.is(prev, next)) return prev;
  if (typeof prev !== 'object' || typeof next !== 'object' || prev === null || next === null) return next;

  if (ArrayBuffer.isView(prev) || ArrayBuffer.isView(next)) {
    if (!ArrayBuffer.isView(prev) || !ArrayBuffer.isView(next)) return next;
    const a = prev as unknown as ArrayLike<number>;
    const b = next as unknown as ArrayLike<number>;
    if (a.length !== b.length || b.length > maxScan || prev.constructor !== next.constructor) return next;
    for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return next;
    return prev;
  }

  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  if (Array.isArray(prev)) {
    const p = prev as unknown[];
    const n = next as unknown as unknown[];
    if (p.length !== n.length || n.length > maxScan) return next;
    let same = true;
    const out = n.map((v, i) => {
      const s = share(p[i], v, maxScan);
      if (s !== p[i]) same = false;
      return s;
    });
    return (same ? prev : out) as T;
  }

  const p = prev as Record<string, unknown>;
  const n = next as Record<string, unknown>;
  const keys = Object.keys(n);
  let same = keys.length === Object.keys(p).length;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const s = share(p[k], n[k], maxScan);
    if (s !== p[k]) same = false;
    out[k] = s;
  }
  return (same ? prev : out) as T;
}
