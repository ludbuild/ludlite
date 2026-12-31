/** Reusable world-space index of point IDs. Bucket collisions never count as hits. */
export class SpatialGrid {
  readonly #heads: Int32Array;
  readonly #mask: number;
  readonly #size: number;
  #entries: Int32Array;
  #count = 0;

  constructor(cellSize: number, capacity = 256) {
    if (!Number.isFinite(cellSize) || cellSize <= 0 || !Number.isSafeInteger(capacity) || capacity < 1)
      throw new Error("Use a positive cell size and capacity");
    this.#size = cellSize;
    this.#heads = new Int32Array(2 ** Math.ceil(Math.log2(capacity * 2)));
    this.#entries = new Int32Array(capacity * 4);
    this.#mask = this.#heads.length - 1;
    this.clear();
  }

  clear() {
    this.#heads.fill(-1);
    this.#count = 0;
  }

  #hash(x: number, y: number) {
    return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & this.#mask;
  }

  #cell(x: number) {
    const cell = Math.floor(x / this.#size);
    if ((cell | 0) !== cell) throw new Error("Expected a finite 32-bit cell coordinate");
    return cell;
  }

  insert(id: number, x: number, y: number) {
    if ((id | 0) !== id) throw new Error("Use an integer object id");
    const cx = this.#cell(x);
    const cy = this.#cell(y);
    const bucket = this.#hash(cx, cy);
    const i = this.#count * 4;
    if (i === this.#entries.length) {
      const larger = new Int32Array(i * 2);
      larger.set(this.#entries);
      this.#entries = larger;
    }
    this.#entries[i] = id;
    this.#entries[i + 1] = cx;
    this.#entries[i + 2] = cy;
    this.#entries[i + 3] = this.#heads[bucket]!;
    this.#heads[bucket] = i;
    this.#count++;
  }

  /** Broad phase only. Test distance/shape on the returned candidates. Reuse out. */
  query(x: number, y: number, radius: number, out: number[]) {
    if (!(radius >= 0)) throw new Error("Expected a non-negative radius");
    const left = this.#cell(x - radius), right = this.#cell(x + radius);
    const top = this.#cell(y - radius), bottom = this.#cell(y + radius);
    out.length = 0;
    const data = this.#entries;
    // A map-sized range is cheaper to scan once than to enumerate millions of empty cells.
    if ((right - left + 1) * (bottom - top + 1) > this.#count) {
      for (let i = 0; i < this.#count * 4; i += 4) {
        const cx = data[i + 1]!, cy = data[i + 2]!;
        if (cx >= left && cx <= right && cy >= top && cy <= bottom) out.push(data[i]!);
      }
      return out;
    }
    for (let cy = top; cy <= bottom; cy++) {
      for (let cx = left; cx <= right; cx++) {
        for (let i = this.#heads[this.#hash(cx, cy)]!; i !== -1; i = data[i + 3]!) {
          if (data[i + 1] === cx && data[i + 2] === cy) out.push(data[i]!);
        }
      }
    }
    return out;
  }
}

/** Closest approach over one tick, including stationary and fast-moving projectiles. */
export function segmentHitsCircle(x0: number, y0: number, x1: number, y1: number,
  cx: number, cy: number, radius: number) {
  const dx = x1 - x0, dy = y1 - y0;
  const length2 = dx * dx + dy * dy;
  const u = length2 === 0 ? 0 : ((cx - x0) * dx + (cy - y0) * dy) / length2;
  const t = Math.max(0, Math.min(1, u));
  return radius >= 0 && (x0 + t * dx - cx) ** 2 + (y0 + t * dy - cy) ** 2 <= radius ** 2;
}
