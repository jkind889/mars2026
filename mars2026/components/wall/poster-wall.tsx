"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, Menu, ShoppingBag, X } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import type { WallPoster } from "@/lib/wall";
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

function posterPath(poster: WallPoster, variantId?: number) {
  const path = "/posters/" + encodeURIComponent(poster.slug);
  return variantId ? path + "?variant=" + variantId : path;
}

function WallMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className={styles.menuButton}
        aria-label="Open menu"
        onClick={() => dialog.current?.showModal()}
      >
        <Menu size={23} />
      </button>
      <dialog
        ref={dialog}
        className={styles.menu}
        aria-label="Main menu"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <nav>
          <button
            aria-label="Close menu"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          <Link href="/archive">Archive</Link>
          <Link href="/commissions">Commissions</Link>
          <Link href="/about">About</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/account/orders" prefetch={false}>
            Account &amp; orders
          </Link>
        </nav>
      </dialog>
    </>
  );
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
  const index = posters.findIndex((p) => posterPath(p) === path);
  const poster = posters[index];
  const mode = poster ? "detail" : path === "/cart" ? "cart" : "wall";
  const editId = mode === "detail" ? editing : null;

  const capture = useCallback(() => {
    if (!root.current) return;
    sources.current.clear();
    for (const [id, img] of visibleImages(root.current, mode)) {
      sources.current.set(id, position(img));
    }
  }, [mode]);

  // Use the browser history API so navigating the gallery never remounts the
  // surface. All three URLs also work when followed directly or reloaded.
  const open = useCallback((p: WallPoster, source: HTMLImageElement) => {
    sources.current.set(p.id, position(source));
    origin.current = source;
    window.history.pushState({ fromWall: true }, "", posterPath(p));
  }, []);

  const close = useCallback(() => {
    capture();
    if (window.history.state?.fromWall || window.history.state?.fromCart) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", editId ? "/cart" : "/");
    }
  }, [capture, editId]);

  function showCart() {
    capture();
    if (mode === "wall")
      window.history.pushState({ fromWall: true }, "", "/cart");
    else
      window.history.replaceState(
        { fromWall: !!window.history.state?.fromWall },
        "",
        "/cart",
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
      posterPath(p, variantId),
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
    const targets = visibleImages(gallery, mode);
    const original = origin.current;
    if (mode === "wall" && original?.isConnected) {
      targets.set(Number(original.dataset.wallPoster), original);
    }
    for (const [id, from] of sources.current) {
      const to = targets.get(id);
      if (to) fly(from, to);
    }
    sources.current.clear();
    if (mode === "wall") {
      original?.closest("button")?.focus({ preventScroll: true });
    } else {
      back.current?.focus({ preventScroll: true });
    }
  }, [mode]);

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
      <WallSurface
        posters={posters}
        active={mode === "wall"}
        onOpen={open}
        resetKey={resetKey}
      />
      {mode === "wall" && !posters.length && (
        <div className={styles.message}>No posters have been added yet.</div>
      )}
      <header className={styles.header}>
        {mode === "wall" ? (
          <div className={styles.identity}>
            <WallMenu />
            <button
              className={styles.brand}
              aria-label="mars, recenter wall"
              onClick={() => setResetKey((k) => k + 1)}
            >
              mars
              <svg
                viewBox="0 0 20 20"
                width="19"
                height="19"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M10 0Q11 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0"
                />
              </svg>
            </button>
          </div>
        ) : (
          <button ref={back} className={styles.back} onClick={close}>
            <ChevronLeft size={19} />
            {editId ? "Cart" : "Wall"}
          </button>
        )}
        {mode === "cart" && <h1 className={styles.cartTitle}>Your cart</h1>}
        {poster && (
          <span className={styles.position}>
            {index + 1} / {posters.length}
          </span>
        )}
        {mode !== "cart" && !editId && (
          <button ref={bag} className={styles.bag} onClick={showCart}>
            <ShoppingBag size={18} /> Cart <b>{isHydrated ? itemCount : 0}</b>
          </button>
        )}
      </header>
      {poster && (
        <PosterViewer
          key={poster.id}
          poster={editId && editPoster?.id === poster.id ? editPoster : poster}
          variantId={Number(query.get("variant"))}
          editId={editId}
          onClose={close}
          canBrowse={posters.length > 1 && !editId}
          onBrowse={(step) => {
            const next =
              posters[(index + step + posters.length) % posters.length];
            window.history.replaceState(
              { fromWall: !!window.history.state?.fromWall },
              "",
              posterPath(next),
            );
          }}
          onAdded={(img) => {
            if (bag.current) fly(position(img), bag.current, true);
          }}
        />
      )}
      {mode === "cart" && (
        <WallCart posters={posters} onEdit={edit} onClose={close} />
      )}
    </main>
  );
}
