// グリッド上の A* 経路探索（4方向）。結果は先頭が「次に進むタイル」の配列（開始タイルは含まない）
export type Pt = { x: number; y: number };

export function findPath(
  w: number, h: number, walkable: (x: number, y: number) => boolean, from: Pt, to: Pt, maxNodes = 20000,
): Pt[] | null {
  if (from.x === to.x && from.y === to.y) return [];
  if (!walkable(to.x, to.y)) return null;
  const N = w * h;
  const g = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const start = from.y * w + from.x, goal = to.y * w + to.x;
  // 二分ヒープ
  const heap: number[] = [], f: number[] = [];
  const push = (n: number, score: number) => {
    heap.push(n); f.push(score);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[p] <= f[i]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]]; [f[p], f[i]] = [f[i], f[p]]; i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const ln = heap.pop()!, lf = f.pop()!;
    if (heap.length) {
      heap[0] = ln; f[0] = lf;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && f[l] < f[m]) m = l;
        if (r < heap.length && f[r] < f[m]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; [f[m], f[i]] = [f[i], f[m]]; i = m;
      }
    }
    return top;
  };
  const hfn = (n: number) => Math.abs((n % w) - to.x) + Math.abs(((n / w) | 0) - to.y);
  g[start] = 0;
  push(start, hfn(start));
  let expanded = 0;
  while (heap.length) {
    const cur = pop();
    if (cur === goal) {
      const out: Pt[] = [];
      for (let n = goal; n !== start; n = came[n]) out.push({ x: n % w, y: (n / w) | 0 });
      return out.reverse();
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (++expanded > maxNodes) return null;
    const cx = cur % w, cy = (cur / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx, ny = cy + dy;
      if (!walkable(nx, ny)) continue;
      const n = ny * w + nx;
      if (closed[n]) continue;
      const ng = g[cur] + 1;
      if (ng < g[n]) { g[n] = ng; came[n] = cur; push(n, ng + hfn(n)); }
    }
  }
  return null;
}
