"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ShoppingBag } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { wallRoute, posterPath } from "@/lib/wall-route";
import type { WallPoster } from "@/lib/wall";
import { WallArchive } from "./wall-archive";
import { WallMenu } from "./wall-menu";
import { WallSurface } from "./wall-surface";
import { WallCart } from "./wall-cart";
import { PosterViewer } from "./poster-viewer";
import {
  fly,
  position,
  visibleImages,
  type ImagePosition,
} from "./transitions";
import styles from "./poster-wall.module.css";

// Delay each gallery until first use, then preserve its local state on back.
function useVisited(active: boolean) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  return active || visited;
}

export function PosterWall({ posters }: { posters: WallPoster[] }) {
  const path = usePathname();
  const query = useSearchParams();
  const { itemCount, isHydrated } = useCart();
  const [resetKey, setResetKey] = useState(0);
  const root = useRef<HTMLElement>(null);
  const bag = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLImageElement | null>(null);
  const sources = useRef(new Map<number, ImagePosition>());
  const [editPoster, setEditPoster] = useState<WallPoster | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [selection, setSelection] = useState<WallPoster[] | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { archive, mode, poster } = wallRoute(path, query.get("view"), posters);
  const previousArchive = useRef(archive);
  const suffix = archive ? "?view=archive" : "";
  const showWall = useVisited(mode === "wall");
  const showArchive = useVisited(mode === "archive");
  const browsing = mode === "wall" || mode === "archive";
  const editId = mode === "detail" ? editing : null;

  const sequence =
    archive && poster && !editId && selection?.includes(poster)
      ? selection
      : posters;
  const index = poster ? sequence.indexOf(poster) : -1;

  const switchView = useCallback(() => {
    window.history.pushState(null, "", archive ? "/" : "/archive");
  }, [archive]);

  const capture = useCallback(() => {
    if (!root.current) return;
    sources.current.clear();
    for (const [id, img] of visibleImages(root.current, mode)) {
      sources.current.set(id, position(img));
    }
  }, [mode]);

  // Use the browser history API so navigating the gallery never remounts the
  // surface. Both views keep their scroll, zoom and filters while hidden.
  const open = useCallback(
    (
      p: WallPoster,
      source: HTMLImageElement | null,
      results: WallPoster[] | null = null,
    ) => {
      if (source) sources.current.set(p.id, position(source));
      opener.current =
        source?.closest("button") ?? (document.activeElement as HTMLElement);
      setSelection(results);
      origin.current = source;
      window.history.pushState({ fromWall: true }, "", posterPath(p, archive));
    },
    [archive],
  );

  const close = useCallback(() => {
    capture();
    if (window.history.state?.fromWall || window.history.state?.fromCart) {
      window.history.back();
    } else {
      window.history.replaceState(
        null,
        "",
        editId ? "/cart" + suffix : archive ? "/archive" : "/",
      );
    }
  }, [archive, capture, editId, suffix]);

  function showCart() {
    capture();
    if (browsing) {
      origin.current = null;
      opener.current = document.activeElement as HTMLElement;
      window.history.pushState({ fromWall: true }, "", "/cart" + suffix);
    } else
      window.history.replaceState(
        { fromWall: !!window.history.state?.fromWall },
        "",
        "/cart" + suffix,
      );
  }

  function edit(p: WallPoster, variantId: number) {
    capture();
    // Cart availability may have been refreshed since the wall loaded.
    setEditPoster(p);
    setEditing(variantId);
    window.history.pushState(
      { fromCart: variantId },
      "",
      posterPath(p, archive, variantId),
    );
  }

  useEffect(() => {
    const restore = (event: PopStateEvent) =>
      setEditing(event.state?.fromCart ?? null);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useLayoutEffect(() => {
    const gallery = root.current;
    if (!gallery) return;
    if (sources.current.size) {
      const targets = visibleImages(gallery, mode);
      const original = origin.current;
      if (
        browsing &&
        original?.isConnected &&
        original.getBoundingClientRect().width
      ) {
        targets.set(
          Number(original.dataset.wallPoster ?? original.dataset.archivePoster),
          original,
        );
      }
      for (const [id, from] of sources.current) {
        const to = targets.get(id);
        if (to) fly(from, to);
      }
      sources.current.clear();
    }
    if (browsing) {
      // Focus the region, not the search field, to keep phone keyboards closed.
      if (previousArchive.current !== archive) {
        gallery
          .querySelector<HTMLElement>('[data-view="' + mode + '"]')
          ?.focus({ preventScroll: true });
      } else {
        opener.current?.focus({ preventScroll: true });
      }
      previousArchive.current = archive;
      opener.current = null;
      origin.current = null;
    } else {
      back.current?.focus({ preventScroll: true });
    }
  }, [mode, browsing, archive]);

  useEffect(() => {
    if (mode !== "cart") return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLSelectElement))
        close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [mode, close]);

  return (
    <main ref={root} className={styles.gallery} aria-label="MARS poster wall">
      <div className={styles.workspace} inert={!browsing}>
        <WallMenu
          active={browsing}
          archive={archive}
          count={isHydrated ? itemCount : 0}
          onSwitch={switchView}
          onCart={showCart}
          onReset={() => setResetKey((k) => k + 1)}
        />
        <div className={styles.canvas}>
          {showWall && (
            <WallSurface
              posters={posters}
              active={mode === "wall"}
              onOpen={open}
              resetKey={resetKey}
            />
          )}
          {!archive && !posters.length && (
            <div className={styles.message}>
              No posters have been added yet.
            </div>
          )}
          {showArchive && (
            <WallArchive
              posters={posters}
              active={archive}
              onExplore={switchView}
              onOpen={open}
            />
          )}
        </div>
      </div>
      {!browsing && (
        <div className={styles.header}>
          <button ref={back} className={styles.back} onClick={close}>
            <ChevronLeft size={19} />
            {editId ? "Cart" : archive ? "Archive" : "Wall"}
          </button>
          {mode === "cart" && <h1 className={styles.cartTitle}>Your cart</h1>}
          {poster && (
            <span className={styles.position}>
              {index + 1} / {sequence.length}
            </span>
          )}
          {mode !== "cart" && !editId && (
            <button ref={bag} className={styles.bag} onClick={showCart}>
              <ShoppingBag size={18} /> Cart <b>{isHydrated ? itemCount : 0}</b>
            </button>
          )}
        </div>
      )}
      {poster && (
        <PosterViewer
          key={poster.id}
          poster={editId && editPoster?.id === poster.id ? editPoster : poster}
          variantId={Number(query.get("variant"))}
          editId={editId}
          onSelect={(id) => {
            window.history.replaceState(
              editId
                ? { fromCart: editId }
                : { fromWall: !!window.history.state?.fromWall },
              "",
              posterPath(poster, archive, id),
            );
          }}
          onClose={close}
          canBrowse={sequence.length > 1 && !editId}
          onBrowse={(step) => {
            const next =
              sequence[(index + step + sequence.length) % sequence.length];
            window.history.replaceState(
              { fromWall: !!window.history.state?.fromWall },
              "",
              posterPath(next, archive),
            );
          }}
          onAdded={(img) => {
            if (bag.current) fly(position(img), bag.current, true);
          }}
        />
      )}
      {mode === "cart" && (
        <WallCart
          archive={archive}
          posters={posters}
          onEdit={edit}
          onClose={close}
        />
      )}
    </main>
  );
}
