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
