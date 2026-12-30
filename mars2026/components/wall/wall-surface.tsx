"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import {
  posterPreviewPrefetchUrl,
  posterThumbSrcSet,
  WALL_THUMB_SIZES,
  type WallPoster,
} from "@/lib/wall";
import {
  columnWidth,
  measurePosters,
  visibleTiles,
  type WallTile,
  type WallView,
} from "@/lib/wall-geometry";
import styles from "./wall-surface.module.css";

type Props = {
  posters: WallPoster[];
  active: boolean;
  onOpen: (poster: WallPoster, source: HTMLImageElement) => void;
  resetKey: number;
};

type Drag = {
  id: number;
  x: number;
  y: number;
  time: number;
  vx: number;
  vy: number;
  moved: boolean;
};

const home = { x: 0, y: 0, zoom: 0.85 };
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));
const placeholder =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='3' height='4'/%3E";
const prefetchedPreviews = new Set<string>();

function prefetchPreview(preview: string | null) {
  if (typeof window === "undefined") return;
  const url = posterPreviewPrefetchUrl(preview, window.innerWidth);
  if (!url || prefetchedPreviews.has(url)) return;
  prefetchedPreviews.add(url);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
}

// Keep high-frequency gesture state outside React. Coalesce pointer, resize and
// thumbnail measurement events into a single render per animation frame.
function mountSurface(
  wall: HTMLElement,
  slider: HTMLInputElement,
  count: number,
  tileNodes: Map<string, HTMLButtonElement>,
  latestTransforms: Map<string, string>,
  render: (tiles: WallTile[]) => void,
) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const aspects = Array<number>(count).fill(0.742);
  let offsets = measurePosters(aspects);
  let wallWidth = wall.clientWidth;
  let wallHeight = wall.clientHeight;
  let lastSliderZoom = -1;
  let lastTiles: WallTile[] = [];
  let dirty = false;
  let view = { ...home };
  let drag: Drag | null = null;
  let redraw = 0;
  let animation = 0;

  function draw() {
    redraw = 0;
    if (dirty) {
      offsets = measurePosters(aspects);
      dirty = false;
    }
    const sliderZoom = Math.round(view.zoom * 100);
    if (sliderZoom !== lastSliderZoom) {
      lastSliderZoom = sliderZoom;
      slider.value = String(sliderZoom);
    }
    const next = visibleTiles(wallWidth, wallHeight, view, offsets);
    let canPatchInPlace = next.length === lastTiles.length;
    if (canPatchInPlace) {
      for (let i = 0; i < next.length; i++) {
        const a = next[i];
        const b = lastTiles[i];
        if (
          a.key !== b.key ||
          a.width !== b.width ||
          a.height !== b.height ||
          !tileNodes.has(a.key)
        ) {
          canPatchInPlace = false;
          break;
        }
      }
    }
    lastTiles = next;
    if (canPatchInPlace) {
      for (let i = 0; i < next.length; i++) {
        const tile = next[i];
        latestTransforms.set(tile.key, tile.transform);
        tileNodes.get(tile.key)!.style.transform = tile.transform;
      }
      return;
    }
    latestTransforms.clear();
    for (let i = 0; i < next.length; i++) {
      latestTransforms.set(next[i].key, next[i].transform);
    }
    render(next);
  }

  function schedule() {
    if (!redraw) redraw = requestAnimationFrame(draw);
  }

  function measure(index: number, image: HTMLImageElement) {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    if (aspects[index] !== ratio) {
      aspects[index] = ratio;
      dirty = true;
      schedule();
    }
  }

  function moveTo(end: WallView, duration = 420) {
    cancelAnimationFrame(animation);
    const start = performance.now();
    const from = { ...view };
    function tick(now: number) {
      const progress = reduce.matches
        ? 1
        : clamp((now - start) / duration, 0, 1);
      const ease = 1 - (1 - progress) ** 3;
      view = {
        x: from.x + (end.x - from.x) * ease,
        y: from.y + (end.y - from.y) * ease,
        zoom: from.zoom + (end.zoom - from.zoom) * ease,
      };
      cancelAnimationFrame(redraw);
      draw();
      if (progress < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }

  function setZoom(value: number) {
    cancelAnimationFrame(animation);
    view.zoom = clamp(value, 0.7, 1.65);
    schedule();
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      setZoom(view.zoom * Math.exp(-event.deltaY * 0.012));
      return;
    }
    cancelAnimationFrame(animation);
    const step = columnWidth(wallWidth, wallHeight, view.zoom);
    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? wallHeight
          : 1;
    view.x -= (event.deltaX * unit) / step;
    view.y -= (event.deltaY * unit) / step;
    schedule();
  }

  function down(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    cancelAnimationFrame(animation);
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      vx: 0,
      vy: 0,
      moved: false,
    };
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.pointerType === "mouse" && !(event.buttons & 1)) {
      stop();
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      // Capture only after crossing the threshold so ordinary taps stay native
      // button clicks, while dragging across other posters never opens one.
      if (event.isTrusted) wall.setPointerCapture(event.pointerId);
      drag.moved = true;
      wall.classList.add(styles.panning);
    }

    const step = columnWidth(wallWidth, wallHeight, view.zoom);
    const dt = Math.max(8, event.timeStamp - drag.time);
    drag.vx = drag.vx * 0.6 + (0.4 * dx) / step / dt;
    drag.vy = drag.vy * 0.6 + (0.4 * dy) / step / dt;
    drag.time = event.timeStamp;
    drag.x = event.clientX;
    drag.y = event.clientY;
    view.x += dx / step;
    view.y += dy / step;
    schedule();
  }

  function stop() {
    drag = null;
    cancelAnimationFrame(animation);
    wall.classList.remove(styles.panning);
  }

  function up(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, time, vx, vy } = drag;
    stop();
    if (moved && !reduce.matches && event.timeStamp - time < 70) {
      moveTo(
        {
          x: view.x + clamp(vx * 130, -2, 2),
          y: view.y + clamp(vy * 130, -2, 2),
          zoom: view.zoom,
        },
        440,
      );
    }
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
    moveTo({ x: view.x - dx, y: view.y - dy * 1.35, zoom: view.zoom });
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  wall.addEventListener("wheel", wheel, { signal, passive: false });
  wall.addEventListener("pointerdown", down, { signal });
  wall.addEventListener("pointermove", move, { signal });
  wall.addEventListener("pointerup", up, { signal });
  wall.addEventListener("pointercancel", stop, { signal });
  window.addEventListener("keydown", keyboard, { signal });
  window.addEventListener("focusin", pauseForDialog, { signal });
  const resize = new ResizeObserver(() => {
    wallWidth = wall.clientWidth;
    wallHeight = wall.clientHeight;
    schedule();
  });
  resize.observe(wall);
  draw();

  return {
    measure,
    setZoom,
    stepZoom: (by: number) =>
      moveTo({ ...view, zoom: clamp(view.zoom + by, 0.7, 1.65) }),
    reset: () => moveTo(home, 700),
    stop,
    destroy() {
      stop();
      cancelAnimationFrame(redraw);
      listeners.abort();
      resize.disconnect();
    },
  };
}

export const WallSurface = memo(function WallSurface({
  posters,
  active,
  onOpen,
  resetKey,
}: Props) {
  const wall = useRef<HTMLElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const tileNodes = useRef(new Map<string, HTMLButtonElement>());
  const latestTransforms = useRef(new Map<string, string>());
  const controller = useRef<ReturnType<typeof mountSurface> | null>(null);
  const [tiles, setTiles] = useState<WallTile[]>([]);

  useLayoutEffect(() => {
    const surface = mountSurface(
      wall.current!,
      slider.current!,
      posters.length,
      tileNodes.current,
      latestTransforms.current,
      setTiles,
    );
    controller.current = surface;
    return () => {
      surface.destroy();
      controller.current = null;
    };
  }, [posters]);

  useLayoutEffect(() => {
    for (const tile of tiles) {
      const node = tileNodes.current.get(tile.key);
      const transform = latestTransforms.current.get(tile.key) ?? tile.transform;
      if (node) node.style.transform = transform;
    }
  }, [tiles]);

  useLayoutEffect(() => {
    if (!active) controller.current?.stop();
  }, [active]);

  useLayoutEffect(() => {
    if (resetKey) controller.current?.reset();
  }, [resetKey]);

  return (
    <div className={styles.surface} inert={!active}>
      <section
        data-view="wall"
        tabIndex={-1}
        ref={wall}
        className={styles.wall}
        aria-label="Poster wall"
      >
        {tiles.map(({ key, index, width, height, priority }) => {
          const poster = posters[index];
          if (!poster) return null;
          return (
            <button
              type="button"
              key={key + ":" + poster.id}
              ref={(node) => {
                if (node) {
                  tileNodes.current.set(key, node);
                  const current = latestTransforms.current.get(key);
                  if (current) node.style.transform = current;
                } else {
                  tileNodes.current.delete(key);
                }
              }}
              style={{ width, height }}
              className={styles.tile}
              aria-label={poster.title}
              onPointerDown={() => {
                if (active) prefetchPreview(poster.preview);
              }}
              onClick={(event) => {
                const image = event.currentTarget.querySelector("img");
                if (image && active) onOpen(poster, image);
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
                  controller.current?.measure(index, event.currentTarget)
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
        })}
      </section>
      <div role="group" aria-label="Wall controls" className={styles.dock}>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => controller.current?.stepZoom(-0.2)}
        >
          <Minus size={20} />
        </button>
        <input
          ref={slider}
          type="range"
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
          aria-label="Zoom in"
          onClick={() => controller.current?.stepZoom(0.2)}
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
