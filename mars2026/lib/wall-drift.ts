import { columnWidth, type WallQuad } from "./wall-geometry";

// Drift scatters flat posters through an endless 3D lattice. The camera looks
// down +z. One world unit is the width of a standard portrait print, and a
// print at depth 1 is drawn at the focal length in CSS pixels.
export type DriftView = { x: number; y: number; z: number };

export type DriftSequence = {
  count: number;
  column: number;
  row: number;
  layer: number;
};

export const driftHome: DriftView = { x: 0, y: 0, z: 0 };

const CELL_X = 2.7;
const CELL_Y = 3.4;
const LAYER_GAP = 0.55;
const NEAR = 0.6; // fully transparent, about to pass the camera
const NEAR_SOLID = 0.95;
const FAR_LIT = 1.9; // full brightness up to here
const FAR = 5.8; // completely faded into the background
const FOCUS_DEPTH = 1.05;
const STANDARD_ASPECT = 0.742;

const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));
const mod = (n: number, length: number) => ((n % length) + length) % length;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const smooth = (t: number) => t * t * (3 - 2 * t);

const lightAt = (depth: number) =>
  (1 - clamp((depth - FAR_LIT) / (FAR - FAR_LIT), 0, 1)) ** 1.6;
const alphaAt = (depth: number) =>
  smooth(clamp((depth - NEAR) / (NEAR_SOLID - NEAR), 0, 1));

export function driftFocal(width: number, height: number) {
  return columnWidth(width, height, 1.05);
}

// Walk the catalog with a fixed stride on each axis instead of picking at
// random, and choose the strides that keep copies of a print furthest apart.
// The layer stride is coprime with the catalog size, so flying forward
// eventually reaches every print.
export function driftSequence(count: number): DriftSequence {
  if (count < 2) return { count, column: 0, row: 0, layer: 1 };

  // Cell offsets near the origin, closest first. Opposite offsets are
  // equivalent, so half of the neighborhood is enough.
  const offsets: { col: number; row: number; layer: number; d: number }[] = [];
  for (let layer = 0; layer <= 10; layer++) {
    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        if (!layer && (row < 0 || (!row && col <= 0))) continue;
        const d = Math.hypot(col * CELL_X, row * CELL_Y, layer * LAYER_GAP);
        offsets.push({ col, row, layer, d });
      }
    }
  }
  offsets.sort((a, b) => a.d - b.d);

  // Large catalogs have plenty of good strides, so sample instead of trying all.
  const skip = Math.ceil(count / 80);
  let best = { column: 0, row: 0, d: -1 };
  for (let column = 0; column < count; column += skip) {
    for (let row = 0; row < count; row += skip) {
      const clash = offsets.find(
        (o) => (o.col * column + o.row * row + o.layer) % count === 0,
      );
      const d = clash ? clash.d : Infinity;
      if (d > best.d) best = { column, row, d };
    }
  }

  // Scaling every stride keeps the spacing but separates catalog neighbors,
  // which often belong to the same series.
  let scale = Math.max(1, Math.round(count * 0.382));
  while (gcd(scale, count) !== 1) scale++;
  return {
    count,
    column: (best.column * scale) % count,
    row: (best.row * scale) % count,
    layer: scale % count,
  };
}

function posterAt(s: DriftSequence, col: number, row: number, layer: number) {
  return mod(col * s.column + row * s.row + layer * s.layer, s.count);
}

// Stable pseudo-random value in [-1, 1) for each lattice cell.
function jitter(col: number, row: number, layer: number, salt: number) {
  let h =
    Math.imul(col, 374761393) ^
    Math.imul(row, 668265263) ^
    Math.imul(layer, 1440662683) ^
    Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 2147483648 - 1;
}

function cellCenter(col: number, row: number, layer: number) {
  return {
    x: (col + 0.34 * jitter(col, row, layer, 1)) * CELL_X + layerShiftX(layer),
    y: (row + 0.3 * jitter(col, row, layer, 2)) * CELL_Y + layerShiftY(layer),
    z: layer * LAYER_GAP + 0.2 * LAYER_GAP * jitter(col, row, layer, 3),
  };
}

// Offset whole layers so prints do not line up into tunnels.
const layerShiftX = (layer: number) => 0.5 * CELL_X * jitter(0, 0, layer, 4);
const layerShiftY = (layer: number) => 0.5 * CELL_Y * jitter(0, 0, layer, 5);

// Quads are returned far to near, so later quads paint over earlier ones.
export function driftQuads(
  width: number,
  height: number,
  view: DriftView,
  aspects: readonly number[],
  sequence: DriftSequence,
): WallQuad[] {
  if (!sequence.count || !width || !height) return [];
  const focal = driftFocal(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const found: { depth: number; quad: WallQuad }[] = [];

  const lastLayer = Math.ceil((view.z + FAR) / LAYER_GAP);
  for (
    let layer = Math.floor((view.z + NEAR) / LAYER_GAP);
    layer <= lastLayer;
    layer++
  ) {
    const reach = Math.max(NEAR, (layer + 0.2) * LAYER_GAP - view.z) / focal;
    const midX = (view.x - layerShiftX(layer)) / CELL_X;
    const midY = (view.y - layerShiftY(layer)) / CELL_Y;
    // Leave room for cell jitter plus half of the largest print.
    const spanX = (cx * reach) / CELL_X + 0.8;
    const spanY = (cy * reach) / CELL_Y + 0.8;

    for (let row = Math.ceil(midY - spanY); row <= midY + spanY; row++) {
      for (let col = Math.ceil(midX - spanX); col <= midX + spanX; col++) {
        const center = cellCenter(col, row, layer);
        const depth = center.z - view.z;
        if (depth <= NEAR || depth >= FAR) continue;

        const index = posterAt(sequence, col, row, layer);
        const aspect = clamp(aspects[index] || STANDARD_ASPECT, 0.4, 2.5);
        const scale = focal / depth;
        // Equal area keeps landscape prints from looking smaller.
        const halfW = (Math.sqrt(aspect / STANDARD_ASPECT) * scale) / 2;
        const halfH = halfW / aspect;
        const x = cx + (center.x - view.x) * scale;
        const y = cy + (center.y - view.y) * scale;
        if (
          x + halfW < 0 ||
          x - halfW > width ||
          y + halfH < 0 ||
          y - halfH > height
        )
          continue;

        found.push({
          depth,
          quad: {
            key: `d:${layer}:${row}:${col}`,
            index,
            x0: x - halfW,
            x1: x + halfW,
            y0L: y - halfH,
            y1L: y + halfH,
            y0R: y - halfH,
            y1R: y + halfH,
            wL: 1,
            wR: 1,
            priority: depth < 2,
            light: lightAt(depth),
            alpha: alphaAt(depth),
            depth,
          },
        });
      }
    }
  }
  return found.sort((a, b) => b.depth - a.depth).map((item) => item.quad);
}

const SPECK_CELL = 2.6;
const SPECK_LAYER = 0.6;

// Particles suspended in the water. They fill the gaps between prints with
// something that shows depth, and only move when the camera does.
export function driftSpecks(
  width: number,
  height: number,
  view: DriftView,
): WallQuad[] {
  if (!width || !height) return [];
  const focal = driftFocal(width, height);
  const specks: WallQuad[] = [];
  const last = Math.floor((view.z + FAR) / SPECK_LAYER);
  for (let k = Math.ceil((view.z + NEAR) / SPECK_LAYER); k <= last; k++) {
    const depth = k * SPECK_LAYER - view.z;
    const scale = focal / depth;
    const spanX = width / 2 / scale / SPECK_CELL + 0.5;
    const spanY = height / 2 / scale / SPECK_CELL + 0.5;
    const midX = view.x / SPECK_CELL;
    const midY = view.y / SPECK_CELL;
    // Fade at both ends so whole layers never pop in or out.
    const fade = alphaAt(depth) * clamp((FAR - depth) / 1.5, 0, 1);
    for (let row = Math.ceil(midY - spanY); row <= midY + spanY; row++) {
      for (let col = Math.ceil(midX - spanX); col <= midX + spanX; col++) {
        const wx = (col + 0.5 * jitter(col, row, k, 6)) * SPECK_CELL;
        const wy = (row + 0.5 * jitter(col, row, k, 7)) * SPECK_CELL;
        const x = width / 2 + (wx - view.x) * scale;
        const y = height / 2 + (wy - view.y) * scale;
        const size = 0.5 + 0.5 * jitter(col, row, k, 8);
        const r = Math.max(1.1, (0.011 + 0.016 * size) * scale);
        specks.push({
          ...flatQuad(x, y, r, r),
          key: "speck",
          alpha: fade * (0.22 + 0.4 * size),
          depth,
          sprite: "speck",
        });
      }
    }
  }
  return specks;
}

function flatQuad(x: number, y: number, halfW: number, halfH: number) {
  return {
    index: -1,
    x0: x - halfW,
    x1: x + halfW,
    y0L: y - halfH,
    y1L: y + halfH,
    y0R: y - halfH,
    y1R: y + halfH,
    wL: 1,
    wR: 1,
    priority: false,
  };
}

export type DriftFish = {
  x: number;
  y: number;
  z: number;
  direction: 1 | -1;
  phase: number;
  age: number;
};

const FISH_LENGTH = 2.9;
const FISH_ASPECT = 256 / 160; // matches the sprite canvas
const FISH_SPEED = 1.15; // units per second

// Start just outside the left or right edge, behind the closest prints.
export function spawnFish(
  width: number,
  height: number,
  view: DriftView,
  random = Math.random,
): DriftFish {
  const depth = 2.2 + random() * 0.8;
  const scale = driftFocal(width, height) / depth;
  const direction = random() < 0.5 ? 1 : -1;
  return {
    x: view.x - direction * (width / 2 / scale + FISH_LENGTH / 2),
    y: view.y + (random() - 0.5) * 0.55 * (height / scale),
    z: view.z + depth,
    direction,
    phase: random() * 6,
    age: 0,
  };
}

const fishBob = (age: number) => 0.35 * Math.sin(age * 0.55);

export function fishSlope(fish: DriftFish) {
  return (0.35 * 0.55 * Math.cos(fish.age * 0.55)) / FISH_SPEED;
}

export function swimFish(fish: DriftFish, seconds: number): DriftFish {
  return {
    ...fish,
    x: fish.x + fish.direction * FISH_SPEED * seconds,
    phase: fish.phase + seconds * 4.2,
    age: fish.age + seconds,
  };
}

// Returns null while the fish is outside the visible volume.
export function fishQuad(
  fish: DriftFish,
  width: number,
  height: number,
  view: DriftView,
): WallQuad | null {
  const depth = fish.z - view.z;
  if (depth <= NEAR || depth >= FAR) return null;
  const scale = driftFocal(width, height) / depth;
  const halfW = (FISH_LENGTH * scale) / 2;
  const halfH = halfW / FISH_ASPECT;
  const x = width / 2 + (fish.x - view.x) * scale;
  const y = height / 2 + (fish.y + fishBob(fish.age) - view.y) * scale;
  if (
    x + halfW < 0 ||
    x - halfW > width ||
    y + halfH < 0 ||
    y - halfH > height
  )
    return null;
  return {
    ...flatQuad(x, y, halfW, halfH),
    key: "fish",
    light: lightAt(depth),
    alpha: alphaAt(depth),
    depth,
    sprite: "fish",
  };
}

// Slot scenery between prints by depth. Both lists may include quads without a
// depth (wall prints in a transition), which scenery stays behind.
export function mergeScenery(
  quads: readonly WallQuad[],
  scenery: readonly WallQuad[],
  opacity: number,
): WallQuad[] {
  const rest = scenery
    .map((s) => ({ ...s, alpha: (s.alpha ?? 1) * opacity }))
    .sort((a, b) => b.depth! - a.depth!);
  const inFront = quads.at(-1)?.depth !== undefined;
  const result: WallQuad[] = inFront ? [] : rest.splice(0);
  let next = 0;
  for (const quad of quads) {
    while (
      next < rest.length &&
      quad.depth !== undefined &&
      rest[next].depth! > quad.depth
    )
      result.push(rest[next++]);
    result.push(quad);
  }
  for (; next < rest.length; next++) result.push(rest[next]);
  return result;
}

// Prints that are close enough to read, as opposed to background scenery.
export function isProminent(quad: WallQuad) {
  return (quad.light ?? 1) > 0.5 && (quad.alpha ?? 1) > 0.9;
}

// Move along the ray under the pointer so that point stays fixed on screen.
export function flyDrift(
  view: DriftView,
  distance: number,
  relX: number,
  relY: number,
  focal: number,
): DriftView {
  return {
    x: view.x + (relX / focal) * distance,
    y: view.y + (relY / focal) * distance,
    z: view.z + distance,
  };
}

// Find the closest copy of a print ahead of the camera and frame it.
export function focusDriftView(
  index: number,
  view: DriftView,
  sequence: DriftSequence,
): DriftView {
  if (index < 0 || index >= sequence.count) return view;
  const col0 = Math.round(view.x / CELL_X);
  const row0 = Math.round(view.y / CELL_Y);
  const layer0 = Math.ceil((view.z + FOCUS_DEPTH) / LAYER_GAP);
  for (let r = 0; r <= sequence.count; r++) {
    for (let layer = layer0; layer <= layer0 + r; layer++) {
      for (let row = row0 - r; row <= row0 + r; row++) {
        for (let col = col0 - r; col <= col0 + r; col++) {
          if (posterAt(sequence, col, row, layer) !== index) continue;
          const center = cellCenter(col, row, layer);
          return { x: center.x, y: center.y, z: center.z - FOCUS_DEPTH };
        }
      }
    }
  }
  return view;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Fly each print to a copy of itself in the next layout. Prints without a
// partner fade, since the two layouts rarely show the same number of copies.
export function morphQuads(
  from: readonly WallQuad[],
  to: readonly WallQuad[],
  t: number,
): WallQuad[] {
  const waiting = new Map<number, WallQuad[]>();
  for (const quad of from) {
    const copies = waiting.get(quad.index);
    if (copies) copies.push(quad);
    else waiting.set(quad.index, [quad]);
  }
  // Drift lists run far to near, so match from the end to pair the prints
  // people can actually see.
  const partners = new Map<string, WallQuad>();
  for (let i = to.length - 1; i >= 0; i--) {
    const partner = waiting.get(to[i].index)?.pop();
    if (partner) partners.set(to[i].key, partner);
  }

  const result: WallQuad[] = [];
  const paired = new Set(partners.values());
  for (const quad of from) {
    const alpha = (quad.alpha ?? 1) * Math.max(0, 1 - t * 2);
    if (!paired.has(quad) && alpha > 0) result.push({ ...quad, alpha });
  }
  for (const quad of to) {
    const a = partners.get(quad.key);
    if (!a) {
      result.push({ ...quad, alpha: (quad.alpha ?? 1) * t });
      continue;
    }
    result.push({
      ...quad,
      x0: mix(a.x0, quad.x0, t),
      x1: mix(a.x1, quad.x1, t),
      y0L: mix(a.y0L, quad.y0L, t),
      y1L: mix(a.y1L, quad.y1L, t),
      y0R: mix(a.y0R, quad.y0R, t),
      y1R: mix(a.y1R, quad.y1R, t),
      wL: mix(a.wL, quad.wL, t),
      wR: mix(a.wR, quad.wR, t),
      light: mix(a.light ?? 1, quad.light ?? 1, t),
      alpha: mix(a.alpha ?? 1, quad.alpha ?? 1, t),
    });
  }
  return result;
}
