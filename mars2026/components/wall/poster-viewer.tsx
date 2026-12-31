"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { MAX_QUANTITY } from "@/lib/cart-items";
import { savePreview } from "@/lib/save-preview";
import {
  formatPrice,
  posterPreviewPrefetchUrl,
  posterPreviewSrcSet,
  sizeLabel,
  VIEWER_PREVIEW_SIZES,
  type WallPoster,
} from "@/lib/wall";
import styles from "./poster-wall.module.css";

const prefetched = new Set<string>();

type Props = {
  poster: WallPoster;
  variantId: number;
  onSelect: (id: number) => void;
  editId: number | null;
  getInitialAspect?: () => number | null;
  canBrowse: boolean;
  onBrowse: (direction: number) => void;
  onClose: () => void;
  onAdded: (image: HTMLImageElement) => void;
  prefetchUrls?: (string | null)[];
};

export function PosterViewer({
  poster,
  variantId,
  onSelect,
  editId,
  getInitialAspect,
  canBrowse,
  onBrowse,
  onClose,
  onAdded,
  prefetchUrls,
}: Props) {
  const { items, addItem, changeVariant, isHydrated } = useCart();
  const variant =
    poster.variants.find((v) => v.id === variantId) ?? poster.variants[0];
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );
  const offset = useRef({ x: 0, y: 0 });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inCart =
    items.find((item) => item.variantId === variant?.id)?.quantity ?? 0;
  const atLimit = !editId && inCart >= MAX_QUANTITY;

  useLayoutEffect(() => {
    if (!image.current) return;
    const aspect = getInitialAspect?.();
    if (aspect && aspect > 0) {
      image.current.style.setProperty("--aspect", String(aspect));
      return;
    }
    const thumb = document.querySelector<HTMLImageElement>(
      'img[data-wall-poster="' + poster.id + '"]',
    );
    if (thumb?.naturalHeight) {
      image.current.style.setProperty(
        "--aspect",
        String(thumb.naturalWidth / thumb.naturalHeight),
      );
    }
  }, [poster.id, getInitialAspect]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth > 0) {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!loaded || !prefetchUrls?.length) return;
    const id = setTimeout(() => {
      for (const url of prefetchUrls) {
        if (!url) continue;
        const target = posterPreviewPrefetchUrl(url, window.innerWidth);
        if (!target || prefetched.has(target)) continue;
        prefetched.add(target);
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = target;
      }
    }, 180);
    return () => clearTimeout(id);
  }, [loaded, prefetchUrls]);

  function announce(text: string) {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => setNotice(""), 2200);
  }

  function toggleZoom() {
    offset.current = { x: 0, y: 0 };
    if (image.current) image.current.style.translate = "";
    setZoomed((z) => !z);
  }

  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (zoomed) toggleZoom();
        else onClose();
      }
      if (canBrowse && !zoomed) {
        if (e.key === "ArrowLeft") onBrowse(-1);
        if (e.key === "ArrowRight") onBrowse(1);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [canBrowse, zoomed, onBrowse, onClose]);

  function move(e: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    const img = image.current;
    if (!e.isPrimary || !start || !img || !stage.current) return;
    const dx = e.clientX - start.x;
    if (!zoomed) {
      if (canBrowse) img.style.translate = dx * 0.8 + "px";
      return;
    }
    const bounds = stage.current.getBoundingClientRect();
    const limit = (value: number, range: number) =>
      Math.sign(value) * Math.min(Math.abs(value), Math.max(0, range));
    const x = limit(start.ox + dx, img.offsetWidth - bounds.width / 2);
    const y = limit(
      start.oy + e.clientY - start.y,
      img.offsetHeight - bounds.height / 2,
    );
    offset.current = { x, y };
    img.style.translate = x + "px " + y + "px";
  }

  function release(e: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!e.isPrimary || !start) return;
    drag.current = null;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (!zoomed && image.current) image.current.style.translate = "";
    if (Math.hypot(dx, dy) < 6) toggleZoom();
    else if (!zoomed && canBrowse && Math.abs(dx) > Math.max(45, Math.abs(dy)))
      onBrowse(dx < 0 ? 1 : -1);
    else if (!zoomed && dy > 80 && Math.abs(dx) < dy) onClose();
  }

  async function save() {
    setSaving(true);
    try {
      await savePreview(poster);
    } catch {
      announce("Couldn’t save the image. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (!variant || atLimit) return;
    if (editId) {
      changeVariant(editId, variant.id);
      onClose();
    } else {
      addItem(variant.id);
      if (image.current) onAdded(image.current);
      announce("Added to cart");
    }
  }

  return (
    <section
      className={styles.viewer}
      data-zoomed={zoomed}
      aria-label="Poster details"
    >
      <div className={styles.stage} ref={stage}>
        {canBrowse && !zoomed && (
          <button
            className={styles.previous}
            aria-label="Previous poster"
            onClick={() => onBrowse(-1)}
          >
            <ChevronLeft size={20} />
          </button>
        )}
        {poster.preview && !failed ? (
          <button
            className={styles.art}
            aria-label={zoomed ? "Zoom out" : "Zoom poster"}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                ox: offset.current.x,
                oy: offset.current.y,
              };
            }}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={() => {
              drag.current = null;
              if (!zoomed && image.current) image.current.style.translate = "";
            }}
            onClick={(e) => {
              if (!e.detail) toggleZoom();
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase serves a bounded preview. */}
            <img
              ref={image}
              src={poster.preview}
              srcSet={posterPreviewSrcSet(poster.preview)}
              sizes={VIEWER_PREVIEW_SIZES}
              fetchPriority="high"
              decoding="async"
              data-detail-poster={poster.id}
              alt={poster.title}
              draggable={false}
              crossOrigin="anonymous"
              style={{
                backgroundImage: poster.thumbnail
                  ? 'url("' + poster.thumbnail + '")'
                  : undefined,
              }}
              onLoad={(e) => {
                const img = e.currentTarget;
                img.style.setProperty(
                  "--aspect",
                  String(img.naturalWidth / img.naturalHeight),
                );
                setLoaded(true);
              }}
              onError={() => {
                setFailed(true);
                setZoomed(false);
              }}
            />
          </button>
        ) : (
          <p>Preview unavailable</p>
        )}
        {canBrowse && !zoomed && (
          <button
            className={styles.next}
            aria-label="Next poster"
            onClick={() => onBrowse(1)}
          >
            <ChevronRight size={20} />
          </button>
        )}
        {zoomed && (
          <button
            className={styles.unzoom}
            aria-label="Close zoom"
            onClick={toggleZoom}
          >
            <X size={20} />
          </button>
        )}
      </div>
      <div className={styles.info} hidden={zoomed}>
        <h1>{poster.title}</h1>
        {poster.description && (
          <p className={styles.description}>{poster.description}</p>
        )}
        <div className={styles.sizes} role="group" aria-label="Print size">
          {poster.variants.map((v) => (
            <button
              key={v.id}
              aria-pressed={v.id === variant?.id}
              aria-label={v.label}
              onClick={() => onSelect(v.id)}
            >
              {sizeLabel(v.label)}
            </button>
          ))}
        </div>
        <div className={styles.actions}>
          <button onClick={save} disabled={saving || failed || !poster.preview}>
            <Download size={18} />
            {saving ? "Saving…" : "Save image"}
          </button>
          <button
            onClick={submit}
            disabled={!isHydrated || !variant || atLimit}
          >
            {!variant
              ? "View only"
              : atLimit
                ? "Limit reached"
                : (editId ? "Update" : "Add to cart") +
                  " · " +
                  formatPrice(variant.price_cents, variant.currency)}
          </button>
        </div>
        <div role="status" className={styles.notice}>
          {notice}
        </div>
      </div>
    </section>
  );
}
