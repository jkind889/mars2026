// All world coordinates are in column widths. Resizing or zooming the viewport
// leaves the same point of the poster wall under the center of the screen.
export type WallView = { x: number; y: number; zoom: number };

export type WallTile = {
  key: string;
  index: number;
  width: number;
  height: number;
  transform: string;
  priority?: boolean;
};

// Perspective-projected screen-space trapezoid for a single poster tile.
// Left and right edges are vertical; wL and wR carry projective 1/depth so
// WebGL hardware interpolation matches the CSS matrix3d homography exactly.
export type WallQuad = {
  key: string;
  index: number;
  x0: number;
  x1: number;
  y0L: number;
  y1L: number;
  y0R: number;
  y1R: number;
  wL: number;
  wR: number;
  priority: boolean;
  light?: number; // 0 fades into the background, 1 is full color (default)
  alpha?: number; // opacity, 1 by default
  depth?: number; // distance from the drift camera
  sprite?: "speck" | "fish"; // scenery drawn without a poster
};

export type QuadRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const gap = 0.034;
const mod = (n: number, length: number) => ((n % length) + length) % length;

export function columnWidth(width: number, height: number, zoom: number) {
  return (
    Math.max(width / 7.15, Math.min(width / 2.94, height / 3.68), 96) * zoom
  );
}

export function measurePosters(aspects: number[]) {
  const offsets = [0];
  for (const aspect of aspects) {
    const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 0.742;
    const height = (1 - gap) / Math.max(0.1, Math.min(10, ratio));
    offsets.push(offsets[offsets.length - 1] + height + gap);
  }
  return offsets;
}

// Start directly at the first visible poster even after dragging many laps.
function findRow(offsets: number[], position: number) {
  let lo = 0;
  let hi = offsets.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (offsets[mid] <= position) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function visibleQuads(
  width: number,
  height: number,
  view: WallView,
  offsets: number[],
): WallQuad[] {
  const count = offsets.length - 1;
  if (!count || !width || !height) return [];

  const step = columnWidth(width, height, view.zoom);
  const cx = width / 2;
  const cy = height / 2;
  const radius = (cx * 1.23) / step + 0.55;
  const tileWidth = step * (1 - gap);
  const depth = (x: number) => 1 / (1 + 0.11 * (x / cx) ** 2);
  const loop = offsets[count];
  const stride = count < 10 ? Math.max(1, Math.floor((count - 1) / 2)) : 5;
  const quads: WallQuad[] = [];

  for (let c = Math.ceil(-view.x - radius); c <= -view.x + radius; c++) {
    // Project the left and right edges separately so every row follows the curve.
    const x = (c + view.x) * step - tileWidth / 2;
    const left = depth(x);
    const right = depth(x + tileWidth);
    const start = cx + x * left;
    const end = cx + (x + tileWidth) * right;
    if (end < 0 || start > width) continue;
    const wL = 1 / left;
    const wR = 1 / right;
    const limit = cy / Math.min(left, right) / step;

    const first = mod(c * stride, count);
    const center = (offsets[first] + offsets[first + 1] - gap) / 2;
    const base = view.y - center + 0.16 * Math.sin(c * 8);
    const top = -limit - base;
    let lap = Math.floor(top / loop);
    let index = findRow(offsets, mod(top, loop));
    let y = base + lap * loop + offsets[index];

    while (y < limit) {
      const rowHeight = offsets[index + 1] - offsets[index];
      const tileHeight = rowHeight - gap;
      if (y + tileHeight > -limit) {
        const y0 = y * step;
        const y1 = (y + tileHeight) * step;
        quads.push({
          key: `${c}:${lap}:${index}`,
          index,
          x0: start,
          x1: end,
          y0L: cy + y0 * left,
          y1L: cy + y1 * left,
          y0R: cy + y0 * right,
          y1R: cy + y1 * right,
          wL,
          wR,
          priority:
            Math.abs(c + view.x) < 1.25 && Math.abs(y + tileHeight / 2) < 1.1,
        });
      }
      y += rowHeight;
      if (++index === count) {
        index = 0;
        lap++;
      }
    }
  }
  return quads;
}

export function hitTestQuad(
  quads: readonly WallQuad[],
  x: number,
  y: number,
): WallQuad | null {
  for (let i = quads.length - 1; i >= 0; i--) {
    const q = quads[i];
    if ((q.alpha ?? 1) < 0.5 || (q.light ?? 1) < 0.1) continue;
    if (x < q.x0 || x > q.x1) continue;
    const span = q.x1 - q.x0;
    if (span <= 0) continue;
    const t = (x - q.x0) / span;
    const top = q.y0L + (q.y0R - q.y0L) * t;
    const bottom = q.y1L + (q.y1R - q.y1L) * t;
    if (y >= top && y <= bottom) return q;
  }
  return null;
}

export function quadBounds(
  quad: WallQuad,
  offsetX = 0,
  offsetY = 0,
): QuadRect {
  const left = Math.min(quad.x0, quad.x1) + offsetX;
  const right = Math.max(quad.x0, quad.x1) + offsetX;
  const top = Math.min(quad.y0L, quad.y0R) + offsetY;
  const bottom = Math.max(quad.y1L, quad.y1R) + offsetY;
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
}

export function nearestQuad(
  quads: readonly WallQuad[],
  posterIndex: number,
  width: number,
  height: number,
): WallQuad | null {
  const cx = width / 2;
  const cy = height / 2;
  let best: WallQuad | null = null;
  let bestDist = Infinity;
  for (const q of quads) {
    if (q.index !== posterIndex) continue;
    const mx = (q.x0 + q.x1) / 2;
    const my = (q.y0L + q.y1L + q.y0R + q.y1R) / 4;
    const dist = Math.hypot(mx - cx, my - cy);
    if (dist < bestDist) {
      bestDist = dist;
      best = q;
    }
  }
  return best;
}

export function focusPosterView(
  posterIndex: number,
  offsets: readonly number[],
  zoom: number,
): WallView {
  const count = offsets.length - 1;
  if (!count || posterIndex < 0 || posterIndex >= count) {
    return { x: 0, y: 0, zoom };
  }
  const firstCenter = (offsets[0] + offsets[1] - gap) / 2;
  const targetCenter =
    (offsets[posterIndex] + offsets[posterIndex + 1] - gap) / 2;
  return { x: 0, y: firstCenter - targetCenter, zoom };
}

export function estimatePosterAspect(
  variants: readonly { label: string }[],
  fallback = 0.742,
): number {
  for (const variant of variants) {
    const match = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i.exec(
      variant.label,
    );
    if (!match) continue;
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return Math.max(0.35, Math.min(3, w / h));
    }
  }
  return fallback;
}

// Collect unique poster indices in a 1-tile ring around the viewport,
// biased slightly in the current pan/flick velocity direction so textures
// can decode and upload before entering the screen.
export function lookaheadPosterIndices(
  width: number,
  height: number,
  view: WallView,
  offsets: number[],
  vx = 0,
  vy = 0,
  maxCount = 24,
): number[] {
  const count = offsets.length - 1;
  if (!count || !width || !height) return [];

  const leadX = Math.max(-1.2, Math.min(1.2, vx * 160));
  const leadY = Math.max(-1.2, Math.min(1.2, vy * 160));
  const expanded = visibleQuads(
    width * 1.45,
    height * 1.45,
    { x: view.x + leadX, y: view.y + leadY, zoom: view.zoom },
    offsets,
  );
  const onScreen = new Set(
    visibleQuads(width, height, view, offsets).map((q) => q.index),
  );
  const result: number[] = [];
  const seen = new Set<number>();
  for (const q of expanded) {
    if (onScreen.has(q.index) || seen.has(q.index)) continue;
    seen.add(q.index);
    result.push(q.index);
    if (result.length >= maxCount) break;
  }
  return result;
}

export function visibleTiles(
  width: number,
  height: number,
  view: WallView,
  offsets: number[],
): WallTile[] {
  const count = offsets.length - 1;
  if (!count || !width || !height) return [];

  const baseStep = columnWidth(width, height, 1);
  const baseWidth = baseStep * (1 - gap);
  const step = columnWidth(width, height, view.zoom);
  const cx = width / 2;
  const cy = height / 2;
  const radius = (cx * 1.23) / step + 0.55;
  const tileWidth = step * (1 - gap);
  const depth = (x: number) => 1 / (1 + 0.11 * (x / cx) ** 2);
  const loop = offsets[count];
  const stride = count < 10 ? Math.max(1, Math.floor((count - 1) / 2)) : 5;
  const tiles: WallTile[] = [];

  for (let c = Math.ceil(-view.x - radius); c <= -view.x + radius; c++) {
    // Project the left and right edges separately so every row follows the curve.
    const x = (c + view.x) * step - tileWidth / 2;
    const left = depth(x);
    const right = depth(x + tileWidth);
    const q = left / right;
    const start = cx + x * left;
    const end = cx + (x + tileWidth) * right;
    if (end < 0 || start > width) continue;
    const limit = cy / Math.min(left, right) / step;

    const first = mod(c * stride, count);
    const center = (offsets[first] + offsets[first + 1] - gap) / 2;
    const base = view.y - center + 0.16 * Math.sin(c * 8);
    const top = -limit - base;
    let lap = Math.floor(top / loop);
    let index = findRow(offsets, mod(top, loop));
    let y = base + lap * loop + offsets[index];

    while (y < limit) {
      const rowHeight = offsets[index + 1] - offsets[index];
      if (y + rowHeight - gap > -limit) {
        const baseHeight = (rowHeight - gap) * baseStep;
        const matrix = [
          (end * q - start) / baseWidth,
          (cy * (q - 1)) / baseWidth,
          0,
          (q - 1) / baseWidth,
          0,
          left * view.zoom,
          0,
          0,
          0,
          0,
          1,
          0,
          start,
          cy + y * step * left,
          0,
          1,
        ];
        tiles.push({
          key: `${c}:${lap}:${index}`,
          index,
          width: baseWidth,
          height: baseHeight,
          transform: `matrix3d(${matrix.join(",")})`,
          priority:
            Math.abs(c + view.x) < 1.25 &&
            Math.abs(y + (rowHeight - gap) / 2) < 1.1,
        });
      }
      y += rowHeight;
      if (++index === count) {
        index = 0;
        lap++;
      }
    }
  }
  return tiles;
}
