"use client";

import {
  memo,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import {
  posterPreviewPrefetchUrl,
  posterThumbSrcSet,
  WALL_THUMB_SIZES,
  type WallPoster,
} from "@/lib/wall";
import {
  columnWidth,
  estimatePosterAspect,
  focusPosterView,
  hitTestQuad,
  lookaheadPosterIndices,
  measurePosters,
  nearestQuad,
  quadBounds,
  visibleQuads,
  visibleTiles,
  type WallQuad,
  type WallTile,
  type WallView,
} from "@/lib/wall-geometry";
import {
  driftFocal,
  driftHome,
  driftQuads,
  driftSequence,
  driftSpecks,
  fishQuad,
  fishSlope,
  flyDrift,
  focusDriftView,
  isProminent,
  mergeScenery,
  morphQuads,
  spawnFish,
  swimFish,
  type DriftFish,
  type DriftView,
} from "@/lib/wall-drift";
import type { FishSprite } from "@/lib/drift-fish";
import type { ImagePosition } from "./transitions";
import { createWallWebGL } from "./wall-webgl";
import styles from "./wall-surface.module.css";

export type WallSurfaceHandle = {
  getPosterPosition: (
    posterId: number,
    preferredKey?: string,
  ) => ImagePosition | null;
  getVisiblePositions: () => Map<number, ImagePosition>;
  getAspect: (posterId: number) => number | null;
  focusPoster: (posterId: number) => void;
};

type Props = {
  ref?: Ref<WallSurfaceHandle>;
  posters: WallPoster[];
  active: boolean;
  onOpen: (
    poster: WallPoster,
    source: ImagePosition,
    tileKey?: string,
    viaKeyboard?: boolean,
  ) => void;
  resetKey: number;
};

type Layout = "wall" | "drift";

type Sample = { x: number; y: number; t: number };

type Drag = {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  hadPinch: boolean;
  samples: Sample[];
};

type Pinch = {
  distance: number;
  zoom: number;
  midX: number;
  midY: number;
};

const home: WallView = { x: 0, y: 0, zoom: 0.85 };
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));
const placeholder =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='3' height='4'/%3E";
const prefetchedPreviews = new Set<string>();
const ASPECT_CACHE_KEY = "mars-wall-aspects-v1";
const HOVER_MS = 220;
const VELOCITY_WINDOW_MS = 90;
const FLICK_STALE_MS = 45;
const FRICTION = 0.0042; // exponential decay per ms (~240ms time constant)
const MAX_VELOCITY = 0.03; // columns per ms
const STOP_VELOCITY = 0.00004;
const MORPH_MS = 950;
const DRAG_DEPTH = 1.5; // the depth that tracks the pointer while panning drift
const FLY_PER_PIXEL = 0.0026;
const FLY_PER_PINCH = 1.6; // depth travelled per e-fold of finger spread
const FLY_EASE_MS = 120;
const MAX_FLY = 5;
const FISH_FRAME_MS = 24; // lands on every second frame at 60 Hz, about 30 fps
const FIRST_FISH_MS = 2500;
const FISH_REST_MS = [25000, 45000]; // drift is idle between visits
const FISH_LOST_MS = 6000;

function prefetchPreview(preview: string | null) {
  if (typeof window === "undefined") return;
  const url = posterPreviewPrefetchUrl(preview, window.innerWidth);
  if (!url || prefetchedPreviews.has(url)) return;
  prefetchedPreviews.add(url);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
}

function readAspectCache(): Record<string, number> {
  try {
    const raw = localStorage.getItem(ASPECT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function writeAspectCache(cache: Record<string, number>) {
  try {
    localStorage.setItem(ASPECT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage is optional (e.g. private mode or full quota).
  }
}

// Keep high-frequency gesture state and WebGL rendering completely outside React.
// Coalesce pointer, pinch, resize, and texture events into one render per frame
// and stay idle at 0fps whenever the wall is at rest.
function mountSurface(
  wall: HTMLElement,
  canvas: HTMLCanvasElement,
  slider: HTMLInputElement,
  posters: readonly WallPoster[],
  isActive: () => boolean,
  onOpen: (
    poster: WallPoster,
    source: ImagePosition,
    tileKey?: string,
    viaKeyboard?: boolean,
  ) => void,
  onFallbackTiles: (tiles: WallTile[]) => void,
) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const aspectCache = readAspectCache();
  const measured = new Set<number>();
  const aspects = posters.map((poster, i) => {
    const cached = aspectCache[String(poster.id)];
    if (typeof cached === "number" && Number.isFinite(cached) && cached > 0.1) {
      measured.add(i);
      return cached;
    }
    return estimatePosterAspect(poster.variants);
  });
  const posterIndexById = new Map<number, number>(
    posters.map((p, i) => [p.id, i]),
  );

  let offsets = measurePosters(aspects);
  let dirtyOffsets = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let view: WallView = { ...home };
  let layout: Layout = "wall";
  let camera: DriftView = { ...driftHome };
  const sequence = driftSequence(posters.length);
  let morphStart = -Infinity;
  let fishSprite: FishSprite | null = null;
  let fishRequested = false;
  let fish: DriftFish | null = null;
  let fishDrawnAt = 0;
  let fishSeenAt = 0;
  let fishDelay = FIRST_FISH_MS;
  let fishTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;
  let flyLeft = 0;
  let flyX = 0;
  let flyY = 0;
  let wallWidth = wall.clientWidth;
  let wallHeight = wall.clientHeight;
  let wallOffsetX = 0;
  let wallOffsetY = 0;
  let lastSliderZoom = -1;
  let lastQuads: WallQuad[] = [];
  let lastPrefetchX = Infinity;
  let lastPrefetchY = Infinity;
  let lastPrefetchZoom = -1;
  let velocityX = 0;
  let velocityY = 0;

  const pointers = new Map<number, { x: number; y: number }>();
  let drag: Drag | null = null;
  let pinch: Pinch | null = null;
  let redraw = 0;
  let animation = 0;

  let hoveredKey: string | null = null;
  let hoverKeyForDraw: string | null = null;
  let hoverFrom = 0;
  let hoverTarget = 0;
  let hoverAmount = 0;
  let hoverStart = 0;

  let renderer: ReturnType<typeof createWallWebGL> = null;

  // End any glide, coast or flight before another gesture takes over.
  function halt() {
    cancelAnimationFrame(animation);
    animation = 0;
    velocityX = 0;
    velocityY = 0;
    flyLeft = 0;
  }

  // Pixels per pan unit, shared by dragging, flicks and wheel panning.
  function panStep() {
    return layout === "drift"
      ? driftFocal(wallWidth, wallHeight) / DRAG_DEPTH
      : columnWidth(wallWidth, wallHeight, view.zoom);
  }

  function panBy(x: number, y: number) {
    if (layout === "drift") {
      camera.x -= x;
      camera.y -= y;
    } else {
      view.x += x;
      view.y += y;
    }
  }

  function quadsFor(target: Layout) {
    return target === "drift"
      ? driftQuads(wallWidth, wallHeight, camera, aspects, sequence)
      : visibleQuads(wallWidth, wallHeight, view, offsets);
  }

  // Ignore dim background copies when something needs a real on-screen print.
  function readableQuads() {
    return layout === "drift" ? lastQuads.filter(isProminent) : lastQuads;
  }

  function schedule() {
    if (!redraw) redraw = requestAnimationFrame(draw);
  }

  function scheduleAspectSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeAspectCache(aspectCache), 400);
  }

  function measure(index: number, aspect: number) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    measured.add(index);
    const poster = posters[index];
    const rounded = Math.round(aspect * 1000) / 1000;
    if (poster && aspectCache[String(poster.id)] !== rounded) {
      aspectCache[String(poster.id)] = rounded;
      scheduleAspectSave();
    }
    if (Math.abs(aspects[index] - aspect) > 0.005) {
      aspects[index] = aspect;
      dirtyOffsets = true;
      schedule();
    }
  }

  renderer = createWallWebGL(canvas, posters, measure, schedule);
  const usingWebGL = renderer !== null;

  function syncSize() {
    wallWidth = wall.clientWidth;
    wallHeight = wall.clientHeight;
    const rect = wall.getBoundingClientRect();
    wallOffsetX = rect.left;
    wallOffsetY = rect.top;
    renderer?.resize(wallWidth, wallHeight);
  }

  function setHover(nextKey: string | null) {
    if (nextKey === hoveredKey) return;
    hoveredKey = nextKey;
    const now = performance.now();
    if (nextKey) {
      hoverKeyForDraw = nextKey;
      hoverFrom = 0;
      hoverTarget = 1;
      hoverStart = now;
    } else if (hoverKeyForDraw) {
      hoverFrom = hoverAmount;
      hoverTarget = 0;
      hoverStart = now;
    }
    schedule();
  }

  function canSwim() {
    return (
      layout === "drift" && !reduce.matches && !document.hidden && isActive()
    );
  }

  // Wake the canvas for the next fish frame, or for the next visit.
  function wakeForFish(delay: number) {
    clearTimeout(fishTimer);
    fishTimer = setTimeout(() => {
      fishTimer = undefined;
      if (!canSwim()) return;
      if (!fish) {
        fish = spawnFish(wallWidth, wallHeight, camera);
        fishDrawnAt = fishSeenAt = performance.now();
      }
      schedule();
    }, delay);
  }

  function updateFish(now: number): WallQuad | null {
    if (!fishSprite) {
      if (canSwim() && !fishRequested) {
        fishRequested = true;
        void import("@/lib/drift-fish")
          .then(({ createFishSprite }) => {
            if (destroyed) return;
            fishSprite = createFishSprite();
            schedule();
          })
          .catch(() => {
            // The fish is decoration; the water works without it.
          });
      }
      return null;
    }
    if (!fish) {
      if (canSwim() && fishTimer === undefined) wakeForFish(fishDelay);
      return null;
    }
    // Clamp long gaps so a paused fish resumes where it stopped.
    fish = swimFish(fish, Math.min(100, now - fishDrawnAt) / 1000);
    fishDrawnAt = now;
    const quad = fishQuad(fish, wallWidth, wallHeight, camera);
    if (quad) {
      fishSeenAt = now;
      fishSprite.draw(fish.phase, fish.direction, fishSlope(fish));
      renderer?.setFish(fishSprite.canvas);
    } else if (now - fishSeenAt > (fish.age > 3 ? 0 : FISH_LOST_MS)) {
      fish = null;
      const [min, max] = FISH_REST_MS;
      fishDelay = min + Math.random() * (max - min);
      if (canSwim()) wakeForFish(fishDelay);
      return null;
    }
    if (canSwim() && fishTimer === undefined) wakeForFish(FISH_FRAME_MS);
    return quad;
  }

  function triggerLookahead() {
    // Drift loads prints while they are still dark in the distance.
    if (layout === "drift") return;
    if (!usingWebGL || !renderer || !wallWidth || !wallHeight) return;
    const movedEnough =
      Math.hypot(view.x - lastPrefetchX, view.y - lastPrefetchY) > 0.18 ||
      Math.abs(view.zoom - lastPrefetchZoom) > 0.06;
    if (!movedEnough) return;
    const done = renderer.prefetch(
      lookaheadPosterIndices(
        wallWidth,
        wallHeight,
        view,
        offsets,
        velocityX,
        velocityY,
      ),
    );
    if (done) {
      lastPrefetchX = view.x;
      lastPrefetchY = view.y;
      lastPrefetchZoom = view.zoom;
    }
  }

  function draw() {
    redraw = 0;
    if (dirtyOffsets) {
      offsets = measurePosters(aspects);
      dirtyOffsets = false;
    }

    const sliderZoom = Math.round(view.zoom * 100);
    if (sliderZoom !== lastSliderZoom) {
      lastSliderZoom = sliderZoom;
      slider.value = String(sliderZoom);
    }

    if (!usingWebGL) {
      lastQuads = visibleQuads(wallWidth, wallHeight, view, offsets);
      onFallbackTiles(visibleTiles(wallWidth, wallHeight, view, offsets));
      return;
    }

    const now = performance.now();
    let animatingHover = false;
    if (hoverKeyForDraw) {
      const progress = reduce.matches
        ? 1
        : clamp((now - hoverStart) / HOVER_MS, 0, 1);
      const ease = 1 - (1 - progress) ** 3;
      hoverAmount = hoverFrom + (hoverTarget - hoverFrom) * ease;
      if (progress < 1) {
        animatingHover = true;
      } else if (hoverTarget === 0) {
        hoverKeyForDraw = null;
        hoverAmount = 0;
      }
    }

    lastQuads = quadsFor(layout);
    const morph = reduce.matches
      ? 1
      : clamp((now - morphStart) / MORPH_MS, 0, 1);
    const morphEase =
      morph < 0.5 ? 4 * morph ** 3 : 1 - (2 - 2 * morph) ** 3 / 2;
    let scene =
      morph < 1
        ? morphQuads(
            quadsFor(layout === "drift" ? "wall" : "drift"),
            lastQuads,
            morphEase,
          )
        : lastQuads;
    const water = layout === "drift" ? morphEase : 1 - morphEase;
    if (water > 0) {
      const scenery = driftSpecks(wallWidth, wallHeight, camera);
      const swimmer = updateFish(now);
      if (swimmer) scenery.push(swimmer);
      scene = mergeScenery(scene, scenery, water);
    } else {
      fish = null;
    }
    const needsMore = renderer!.render(
      scene,
      wallWidth,
      wallHeight,
      hoverKeyForDraw,
      hoverAmount,
      reduce.matches,
      { amount: water, x: camera.x, z: camera.z },
    );

    triggerLookahead();

    if (animatingHover || needsMore || morph < 1) {
      schedule();
    }
  }

  function tween(step: (ease: number) => void, duration: number) {
    halt();
    const start = performance.now();
    function tick(now: number) {
      const progress = reduce.matches
        ? 1
        : clamp((now - start) / duration, 0, 1);
      step(1 - (1 - progress) ** 3);
      cancelAnimationFrame(redraw);
      draw();
      if (progress < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }

  function moveTo(end: WallView, duration = 420) {
    const from = { ...view };
    tween((ease) => {
      view = {
        x: from.x + (end.x - from.x) * ease,
        y: from.y + (end.y - from.y) * ease,
        zoom: from.zoom + (end.zoom - from.zoom) * ease,
      };
    }, duration);
  }

  function moveCamera(end: DriftView, duration = 420) {
    const from = { ...camera };
    tween((ease) => {
      camera = {
        x: from.x + (end.x - from.x) * ease,
        y: from.y + (end.y - from.y) * ease,
        z: from.z + (end.z - from.z) * ease,
      };
    }, duration);
  }

  // Ease wheel notches into one continuous flight toward the pointer.
  function flyBy(distance: number, clientX: number, clientY: number) {
    flyX = clientX - wallOffsetX - wallWidth / 2;
    flyY = clientY - wallOffsetY - wallHeight / 2;
    const advance = (amount: number) => {
      const focal = driftFocal(wallWidth, wallHeight);
      camera = flyDrift(camera, amount, flyX, flyY, focal);
    };
    if (reduce.matches) {
      halt();
      advance(distance);
      schedule();
      return;
    }
    const flying = flyLeft !== 0;
    if (!flying) halt();
    flyLeft = clamp(flyLeft + distance, -MAX_FLY, MAX_FLY);
    if (flying) return;
    let lastTime = performance.now();
    function tick(now: number) {
      const dt = clamp(now - lastTime, 1, 32);
      lastTime = now;
      const amount =
        Math.abs(flyLeft) < 0.002
          ? flyLeft
          : flyLeft * (1 - Math.exp(-dt / FLY_EASE_MS));
      flyLeft -= amount;
      advance(amount);
      cancelAnimationFrame(redraw);
      draw();
      animation = flyLeft !== 0 ? requestAnimationFrame(tick) : 0;
    }
    animation = requestAnimationFrame(tick);
  }

  function setLayout(next: Layout, animate = true) {
    if (!usingWebGL || next === layout) return;
    stop();
    setHover(null);
    const now = performance.now();
    // Reversing midway resumes from the mirrored point of the same transition.
    const elapsed = Math.min(MORPH_MS, now - morphStart);
    layout = next;
    morphStart = animate ? now - (MORPH_MS - elapsed) : -Infinity;
    schedule();
  }

  function coast(vx0: number, vy0: number) {
    halt();
    velocityX = clamp(vx0, -MAX_VELOCITY, MAX_VELOCITY);
    velocityY = clamp(vy0, -MAX_VELOCITY, MAX_VELOCITY);
    let lastTime = performance.now();
    function tick(now: number) {
      const dt = Math.min(32, Math.max(1, now - lastTime));
      lastTime = now;
      const decay = Math.exp(-FRICTION * dt);
      const factor = (1 - decay) / FRICTION;
      panBy(velocityX * factor, velocityY * factor);
      velocityX *= decay;
      velocityY *= decay;
      cancelAnimationFrame(redraw);
      draw();
      if (Math.hypot(velocityX, velocityY) > STOP_VELOCITY) {
        animation = requestAnimationFrame(tick);
      } else {
        velocityX = 0;
        velocityY = 0;
        animation = 0;
      }
    }
    animation = requestAnimationFrame(tick);
  }

  function zoomAt(nextZoom: number, anchorX?: number, anchorY?: number) {
    halt();
    const clamped = clamp(nextZoom, 0.7, 1.65);
    if (
      anchorX !== undefined &&
      anchorY !== undefined &&
      wallWidth > 0 &&
      wallHeight > 0 &&
      clamped !== view.zoom
    ) {
      const oldStep = columnWidth(wallWidth, wallHeight, view.zoom);
      const newStep = columnWidth(wallWidth, wallHeight, clamped);
      const relX = anchorX - wallOffsetX - wallWidth / 2;
      const relY = anchorY - wallOffsetY - wallHeight / 2;
      view.x += relX * (1 / newStep - 1 / oldStep);
      view.y += relY * (1 / newStep - 1 / oldStep);
    }
    view.zoom = clamped;
    schedule();
  }

  function setZoom(value: number) {
    zoomAt(value);
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    setHover(null);
    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? wallHeight
          : 1;
    const pinching = event.ctrlKey || event.metaKey;
    if (layout === "drift") {
      flyBy(
        pinching
          ? -event.deltaY * unit * 0.012 * FLY_PER_PINCH
          : -event.deltaY * unit * FLY_PER_PIXEL,
        event.clientX,
        event.clientY,
      );
      if (event.deltaX && !pinching) {
        panBy((-event.deltaX * unit) / panStep(), 0);
        schedule();
      }
      return;
    }
    if (pinching) {
      zoomAt(
        view.zoom * Math.exp(-event.deltaY * 0.012),
        event.clientX,
        event.clientY,
      );
      return;
    }
    halt();
    const step = panStep();
    panBy((-event.deltaX * unit) / step, (-event.deltaY * unit) / step);
    schedule();
  }

  function pairPoints():
    | [{ x: number; y: number }, { x: number; y: number }]
    | null {
    if (pointers.size < 2) return null;
    const it = pointers.values();
    const a = it.next().value;
    const b = it.next().value;
    return a && b ? [a, b] : null;
  }

  function beginPinch() {
    const pair = pairPoints();
    if (!pair) return;
    const [a, b] = pair;
    pinch = {
      distance: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
      zoom: view.zoom,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
    if (drag) {
      drag.moved = true;
      drag.hadPinch = true;
      drag.samples.length = 0;
    }
    wall.classList.add(styles.panning);
    setHover(null);
  }

  function down(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (usingWebGL && event.target !== canvas && event.target !== wall) return;
    halt();

    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 1) {
      if (usingWebGL && isActive()) {
        const hit = hitTestQuad(
          lastQuads,
          event.clientX - wallOffsetX,
          event.clientY - wallOffsetY,
        );
        if (hit && posters[hit.index]) {
          prefetchPreview(posters[hit.index].preview);
        }
      }
      if (usingWebGL && event.isTrusted) {
        try {
          wall.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic or detached pointers.
        }
      }
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        hadPinch: false,
        samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
      };
    } else if (pointers.size === 2) {
      if (event.isTrusted) {
        try {
          wall.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic or detached pointers.
        }
      }
      beginPinch();
    }
  }

  function move(event: PointerEvent) {
    const tracked = pointers.get(event.pointerId);
    if (tracked) {
      tracked.x = event.clientX;
      tracked.y = event.clientY;
    }

    if (pinch && pointers.size >= 2) {
      const pair = pairPoints();
      if (!pair) return;
      const [a, b] = pair;
      const dist = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y));
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      if (layout === "drift") {
        const focal = driftFocal(wallWidth, wallHeight);
        const step = panStep();
        camera = flyDrift(
          camera,
          Math.log(dist / pinch.distance) * FLY_PER_PINCH,
          midX - wallOffsetX - wallWidth / 2,
          midY - wallOffsetY - wallHeight / 2,
          focal,
        );
        panBy((midX - pinch.midX) / step, (midY - pinch.midY) / step);
        pinch.distance = dist;
        pinch.midX = midX;
        pinch.midY = midY;
        schedule();
        return;
      }
      const oldStep = columnWidth(wallWidth, wallHeight, view.zoom);
      const nextZoom = clamp(pinch.zoom * (dist / pinch.distance), 0.7, 1.65);
      const newStep = columnWidth(wallWidth, wallHeight, nextZoom);
      const relX = midX - wallOffsetX - wallWidth / 2;
      const relY = midY - wallOffsetY - wallHeight / 2;
      view.x +=
        relX * (1 / newStep - 1 / oldStep) + (midX - pinch.midX) / newStep;
      view.y +=
        relY * (1 / newStep - 1 / oldStep) + (midY - pinch.midY) / newStep;
      view.zoom = nextZoom;
      pinch.midX = midX;
      pinch.midY = midY;
      schedule();
      return;
    }

    if (drag && event.pointerId === drag.id) {
      if (event.pointerType === "mouse" && !(event.buttons & 1)) {
        stop();
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (
          Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <
          5
        ) {
          return;
        }
        if (!usingWebGL && event.isTrusted) {
          wall.setPointerCapture(event.pointerId);
        }
        drag.moved = true;
        wall.classList.add(styles.panning);
        setHover(null);
      }

      const step = panStep();
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.samples.push({
        x: event.clientX,
        y: event.clientY,
        t: event.timeStamp,
      });
      const cutoff = event.timeStamp - VELOCITY_WINDOW_MS;
      while (drag.samples.length > 2 && drag.samples[1].t < cutoff) {
        drag.samples.shift();
      }

      panBy(dx / step, dy / step);
      velocityX = dx / step / 16;
      velocityY = dy / step / 16;
      schedule();
      return;
    }

    if (
      usingWebGL &&
      !drag &&
      !pinch &&
      event.pointerType === "mouse" &&
      canHover.matches &&
      isActive()
    ) {
      const hit = hitTestQuad(
        lastQuads,
        event.clientX - wallOffsetX,
        event.clientY - wallOffsetY,
      );
      setHover(hit ? hit.key : null);
    }
  }

  function stop() {
    pointers.clear();
    drag = null;
    pinch = null;
    halt();
    wall.classList.remove(styles.panning);
  }

  function openQuad(quad: WallQuad, viaKeyboard: boolean) {
    const poster = posters[quad.index];
    if (!poster || !isActive()) return;
    const rect = wall.getBoundingClientRect();
    wallOffsetX = rect.left;
    wallOffsetY = rect.top;
    const src =
      renderer?.getSource(quad.index) ||
      poster.thumbnail ||
      poster.preview ||
      "";
    onOpen(
      poster,
      { src, rect: quadBounds(quad, rect.left, rect.top) },
      quad.key,
      viaKeyboard,
    );
  }

  function up(event: PointerEvent) {
    pointers.delete(event.pointerId);

    if (pinch) {
      if (pointers.size < 2) {
        pinch = null;
        if (pointers.size === 1) {
          const [remainingId, pos] = pointers.entries().next().value!;
          drag = {
            id: remainingId,
            startX: pos.x,
            startY: pos.y,
            x: pos.x,
            y: pos.y,
            moved: true,
            hadPinch: true,
            samples: [],
          };
        } else {
          stop();
        }
      }
      return;
    }

    if (!drag || event.pointerId !== drag.id) return;
    const { moved, hadPinch, samples } = drag;
    stop();

    if (!moved && !hadPinch) {
      if (usingWebGL && isActive()) {
        const rect = wall.getBoundingClientRect();
        wallOffsetX = rect.left;
        wallOffsetY = rect.top;
        const hit = hitTestQuad(
          lastQuads,
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
        if (hit) openQuad(hit, false);
      }
      return;
    }

    if (moved && !hadPinch && !reduce.matches && samples.length >= 2) {
      const latest = samples[samples.length - 1];
      if (event.timeStamp - latest.t < FLICK_STALE_MS) {
        const earliest = samples[0];
        const dt = latest.t - earliest.t;
        if (dt >= 8) {
          const step = panStep();
          const vx = (latest.x - earliest.x) / step / dt;
          const vy = (latest.y - earliest.y) / step / dt;
          if (Math.hypot(vx, vy) > 0.00025) {
            coast(vx, vy);
          }
        }
      }
    }
  }

  function cancel(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) stop();
  }

  function leave() {
    setHover(null);
  }

  // Native dialogs block new gestures, but a previous fling can still be moving.
  function pauseForDialog(event: FocusEvent) {
    if (event.target instanceof Element && event.target.closest("dialog[open]"))
      stop();
  }

  function keyboard(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      wall.closest("[inert]") ||
      (event.target !== document.body && !wall.contains(event.target as Node))
    )
      return;
    const dx =
      Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const dy =
      Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (!dx && !dy) return;
    event.preventDefault();
    if (layout === "drift") {
      moveCamera({ ...camera, x: camera.x + dx, y: camera.y + dy * 1.35 });
      return;
    }
    moveTo({ x: view.x - dx, y: view.y - dy * 1.35, zoom: view.zoom });
  }

  function getPosterPosition(
    posterId: number,
    preferredKey?: string,
  ): ImagePosition | null {
    const index = posterIndexById.get(posterId);
    if (index === undefined) return null;
    const poster = posters[index];
    const quad =
      (preferredKey
        ? lastQuads.find((q) => q.key === preferredKey && q.index === index)
        : null) ?? nearestQuad(readableQuads(), index, wallWidth, wallHeight);
    if (!quad) return null;
    const rect = wall.getBoundingClientRect();
    wallOffsetX = rect.left;
    wallOffsetY = rect.top;
    const src =
      renderer?.getSource(index) || poster.thumbnail || poster.preview || "";
    return { src, rect: quadBounds(quad, rect.left, rect.top) };
  }

  function getVisiblePositions(): Map<number, ImagePosition> {
    const result = new Map<number, ImagePosition>();
    const distances = new Map<number, number>();
    const rect = wall.getBoundingClientRect();
    wallOffsetX = rect.left;
    wallOffsetY = rect.top;
    const cx = wallWidth / 2;
    const cy = wallHeight / 2;

    for (const q of readableQuads()) {
      const poster = posters[q.index];
      if (!poster) continue;
      const mx = (q.x0 + q.x1) / 2;
      const my = (q.y0L + q.y1L + q.y0R + q.y1R) / 4;
      const dist = Math.hypot(mx - cx, my - cy);
      if (dist < (distances.get(poster.id) ?? Infinity)) {
        distances.set(poster.id, dist);
        const src =
          renderer?.getSource(q.index) ||
          poster.thumbnail ||
          poster.preview ||
          "";
        result.set(poster.id, {
          src,
          rect: quadBounds(q, rect.left, rect.top),
        });
      }
    }
    return result;
  }

  function getAspect(posterId: number): number | null {
    const index = posterIndexById.get(posterId);
    if (index === undefined || !measured.has(index)) return null;
    return aspects[index];
  }

  function centerPoster(index: number) {
    if (nearestQuad(readableQuads(), index, wallWidth, wallHeight)) return;
    if (layout === "drift") {
      moveCamera(focusDriftView(index, camera, sequence), 320);
    } else {
      moveTo(focusPosterView(index, offsets, view.zoom), 320);
    }
  }

  function openPosterByIndex(index: number, viaKeyboard: boolean) {
    const poster = posters[index];
    if (!poster || !isActive()) return;
    prefetchPreview(poster.preview);
    const quad = nearestQuad(readableQuads(), index, wallWidth, wallHeight);
    if (quad) {
      openQuad(quad, viaKeyboard);
      return;
    }
    if (layout === "drift") {
      camera = focusDriftView(index, camera, sequence);
    } else {
      view = focusPosterView(index, offsets, view.zoom);
    }
    draw();
    const centered = nearestQuad(readableQuads(), index, wallWidth, wallHeight);
    if (centered) {
      openQuad(centered, viaKeyboard);
    } else {
      const rect = wall.getBoundingClientRect();
      onOpen(
        poster,
        {
          src:
            renderer?.getSource(index) ||
            poster.thumbnail ||
            poster.preview ||
            "",
          rect: {
            left: rect.left + wallWidth / 2,
            top: rect.top + wallHeight / 2,
            width: 1,
            height: 1,
          },
        },
        undefined,
        viaKeyboard,
      );
    }
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  wall.addEventListener("wheel", wheel, { signal, passive: false });
  wall.addEventListener("pointerdown", down, { signal });
  wall.addEventListener("pointermove", move, { signal });
  wall.addEventListener("pointerup", up, { signal });
  wall.addEventListener("pointercancel", cancel, { signal });
  wall.addEventListener("pointerleave", leave, { signal });
  window.addEventListener("keydown", keyboard, { signal });
  window.addEventListener("focusin", pauseForDialog, { signal });
  document.addEventListener("visibilitychange", schedule, { signal });
  const resizeObserver = new ResizeObserver(() => {
    syncSize();
    schedule();
  });
  resizeObserver.observe(wall);

  syncSize();
  draw();

  return {
    usingWebGL,
    measureFromImage(index: number, image: HTMLImageElement) {
      if (!image.naturalWidth || !image.naturalHeight) return;
      measure(index, image.naturalWidth / image.naturalHeight);
    },
    setZoom,
    setLayout,
    stepZoom(direction: number) {
      if (layout === "drift") {
        moveCamera({ ...camera, z: camera.z + direction * 0.75 }, 700);
      } else {
        moveTo({ ...view, zoom: clamp(view.zoom + direction * 0.2, 0.7, 1.65) });
      }
    },
    reset() {
      if (layout === "wall") {
        moveTo(home, 700);
        return;
      }
      // After a long trip, skip ahead and only glide the last stretch home.
      const far = Math.hypot(camera.x, camera.y, camera.z) / 6;
      if (far > 1) {
        camera = { x: camera.x / far, y: camera.y / far, z: camera.z / far };
      }
      moveCamera(driftHome, 700);
    },
    stop,
    resume() {
      syncSize();
      schedule();
    },
    getPosterPosition,
    getVisiblePositions,
    getAspect,
    centerPoster,
    openPosterByIndex,
    destroy() {
      destroyed = true;
      clearTimeout(saveTimer);
      clearTimeout(fishTimer);
      stop();
      setHover(null);
      cancelAnimationFrame(redraw);
      listeners.abort();
      resizeObserver.disconnect();
      renderer?.destroy();
    },
  };
}

export const WallSurface = memo(function WallSurface({
  ref,
  posters,
  active,
  onOpen,
  resetKey,
}: Props) {
  const wall = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const controller = useRef<ReturnType<typeof mountSurface> | null>(null);
  const activeRef = useRef(active);
  const openRef = useRef(onOpen);
  const [fallbackTiles, setFallbackTiles] = useState<WallTile[] | null>(null);
  const [layout, setLayout] = useState<Layout>("wall");
  const layoutRef = useRef(layout);

  activeRef.current = active;
  openRef.current = onOpen;

  useLayoutEffect(() => {
    const surface = mountSurface(
      wall.current!,
      canvas.current!,
      slider.current!,
      posters,
      () => activeRef.current,
      (poster, source, tileKey, viaKeyboard) =>
        openRef.current(poster, source, tileKey, viaKeyboard),
      setFallbackTiles,
    );
    controller.current = surface;
    surface.setLayout(layoutRef.current, false);
    if (surface.usingWebGL) {
      setFallbackTiles(null);
    }
    return () => {
      surface.destroy();
      controller.current = null;
    };
  }, [posters]);

  useLayoutEffect(() => {
    if (!active) controller.current?.stop();
    else controller.current?.resume();
  }, [active]);

  useLayoutEffect(() => {
    if (resetKey) controller.current?.reset();
  }, [resetKey]);

  useImperativeHandle(
    ref,
    () => ({
      getPosterPosition: (posterId, preferredKey) =>
        controller.current?.getPosterPosition(posterId, preferredKey) ?? null,
      getVisiblePositions: () =>
        controller.current?.getVisiblePositions() ?? new Map(),
      getAspect: (posterId) => controller.current?.getAspect(posterId) ?? null,
      focusPoster: (posterId) => {
        const button = wall.current?.querySelector<HTMLButtonElement>(
          `button[data-wall-focus="${posterId}"]`,
        );
        button?.focus({ preventScroll: true });
      },
    }),
    [],
  );

  const isFallback = fallbackTiles !== null;
  const drifting = layout === "drift" && !isFallback;

  function chooseLayout(next: Layout) {
    layoutRef.current = next;
    setLayout(next);
    controller.current?.setLayout(next);
  }

  return (
    <div
      className={styles.surface}
      data-webgl={isFallback ? "false" : "true"}
      inert={!active}
    >
      <section
        data-view="wall"
        tabIndex={-1}
        ref={wall}
        className={styles.wall}
        aria-label="Poster wall"
      >
        <canvas
          ref={canvas}
          className={styles.canvas}
          aria-hidden="true"
          hidden={isFallback}
        />
        {!isFallback ? (
          <div className={styles.srList}>
            {posters.map((poster, index) => (
              <button
                key={poster.id}
                type="button"
                className={styles.srButton}
                data-wall-focus={poster.id}
                onFocus={() => controller.current?.centerPoster(index)}
                onClick={() => controller.current?.openPosterByIndex(index, true)}
              >
                {poster.title}
              </button>
            ))}
          </div>
        ) : (
          fallbackTiles.map(
            ({ key, index, width, height, transform, priority }) => {
              const poster = posters[index];
              if (!poster) return null;
              return (
                <button
                  type="button"
                  key={key + ":" + poster.id}
                  style={{ width, height, transform }}
                  className={styles.tile}
                  data-wall-focus={poster.id}
                  aria-label={poster.title}
                  onPointerDown={() => {
                    if (active) prefetchPreview(poster.preview);
                  }}
                  onClick={(event) => {
                    const image = event.currentTarget.querySelector("img");
                    if (image && active) {
                      onOpen(
                        poster,
                        {
                          src: image.currentSrc || image.src,
                          rect: image.getBoundingClientRect(),
                        },
                        key,
                        event.detail === 0,
                      );
                    }
                  }}
                >
                  {/* Thumbnails are already sized by the storage service. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={poster.thumbnail ?? poster.preview ?? placeholder}
                    srcSet={posterThumbSrcSet(poster.thumbnail)}
                    sizes={WALL_THUMB_SIZES}
                    fetchPriority={priority ? "high" : undefined}
                    alt={poster.title}
                    data-wall-poster={poster.id}
                    draggable={false}
                    decoding="async"
                    onLoad={(event) =>
                      controller.current?.measureFromImage(
                        index,
                        event.currentTarget,
                      )
                    }
                    onError={(event) => {
                      const img = event.currentTarget;
                      const source = img.getAttribute("src");
                      if (source === placeholder) return;
                      img.removeAttribute("srcset");
                      img.removeAttribute("sizes");
                      if (poster.preview && source !== poster.preview) {
                        img.src = poster.preview;
                      } else {
                        img.src = placeholder;
                      }
                    }}
                  />
                  <span aria-hidden="true">{poster.title}</span>
                </button>
              );
            },
          )
        )}
      </section>
      <div role="group" aria-label="Wall controls" className={styles.dock}>
        {!isFallback && (
          <>
            {(["wall", "drift"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={styles.layout}
                aria-pressed={layout === option}
                onClick={() => chooseLayout(option)}
              >
                {option === "wall" ? "Wall" : "Drift"}
              </button>
            ))}
            <span aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          aria-label={drifting ? "Fly back" : "Zoom out"}
          onClick={() => controller.current?.stepZoom(-1)}
        >
          <Minus size={20} />
        </button>
        <input
          ref={slider}
          type="range"
          hidden={drifting}
          min={70}
          max={165}
          defaultValue={home.zoom * 100}
          aria-label="Wall zoom"
          onInput={(event) =>
            controller.current?.setZoom(event.currentTarget.valueAsNumber / 100)
          }
        />
        <button
          type="button"
          aria-label={drifting ? "Fly forward" : "Zoom in"}
          onClick={() => controller.current?.stepZoom(1)}
        >
          <Plus size={20} />
        </button>
        <span aria-hidden="true" />
        <button
          type="button"
          aria-label="Reset view"
          onClick={() => controller.current?.reset()}
        >
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
});
