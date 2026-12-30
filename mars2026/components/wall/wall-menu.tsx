"use client";

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  CircleUserRound,
  Compass,
  Images,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import type { WallPanel } from "@/lib/wall-route";
import { WallStar } from "./wall-star";
import styles from "./wall-menu.module.css";

const WallMenuPanel = dynamic(() =>
  import("./wall-menu-panel").then((m) => m.WallMenuPanel),
);

function warmMenuPanel() {
  void import("./wall-menu-panel");
}

function warmArchive() {
  void import("./wall-archive");
}

function warmCart() {
  void import("./wall-cart");
}

const mobileQuery = "(max-width: 760px)";
function subscribe(resize: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", resize);
  return () => media.removeEventListener("change", resize);
}

type Props = {
  active: boolean;
  archive: boolean;
  panel: WallPanel | null;
  count: number;
  onPanel: (next: WallPanel | null) => void;
  onSwitch: () => void;
  onReset: () => void;
  onCart: () => void;
};

export function WallMenu({
  active,
  archive,
  panel,
  count,
  onPanel,
  onSwitch,
  onReset,
  onCart,
}: Props) {
  const mobile = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(mobileQuery).matches,
    () => false,
  );
  const [folded, setFolded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const previous = useRef<WallPanel | null>(panel);
  const closingViaNav = useRef(false);

  function dismiss(clearPanel = false) {
    if (!clearPanel) closingViaNav.current = true;
    dialog.current?.close();
    if (clearPanel && panel) onPanel(null);
  }
  function switchView() {
    dismiss();
    onSwitch();
  }

  useLayoutEffect(() => {
    if (panel && folded && !mobile) setFolded(false);
  }, [panel, folded, mobile]);

  useLayoutEffect(() => {
    if (!active) {
      closingViaNav.current = true;
      dialog.current?.close();
      return;
    }
    if (mobile && panel && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, [active, mobile, panel]);

  useLayoutEffect(() => {
    if (previous.current === panel) return;
    const target = panel
      ? '[aria-selected="true"]'
      : '[data-panel="' + previous.current + '"]';
    rail.current
      ?.querySelector<HTMLElement>(target)
      ?.focus({ preventScroll: true });
    previous.current = panel;
  }, [panel]);

  useEffect(() => {
    if (!active || mobile || folded || !panel) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        onPanel(null);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, mobile, folded, panel, onPanel]);

  const sidebar = (
    <aside
      className={styles.rail}
      ref={rail}
      data-expanded={!!panel}
      aria-label="Sidebar"
    >
      <div className={styles.brand}>
        <button
          aria-label="mars, recenter wall"
          onClick={() => {
            dismiss();
            if (archive) onSwitch();
            else if (panel) onPanel(null);
            onReset();
          }}
        >
          mars
          <WallStar />
        </button>
        {panel && (
          <button aria-label="Back to menu" onClick={() => onPanel(null)}>
            {mobile ? <ArrowLeft /> : <X />}
          </button>
        )}
        {mobile && (
          <button aria-label="Close menu" onClick={() => dismiss(true)}>
            <X />
          </button>
        )}
      </div>
      {!panel ? (
        <nav className={styles.nav} aria-label="Main navigation">
          <button
            onPointerEnter={!archive ? warmArchive : undefined}
            onFocus={!archive ? warmArchive : undefined}
            onClick={switchView}
          >
            {archive ? (
              <>
                <Compass />
                Poster wall
              </>
            ) : (
              <>
                <ArrowLeft />
                Archive
              </>
            )}
          </button>
          <button
            aria-current="page"
            onClick={() => {
              dismiss();
              if (!archive) onReset();
              else document.getElementById("archive-search")?.focus();
            }}
          >
            {archive ? (
              <>
                <Images />
                Archive
              </>
            ) : (
              <>
                <Compass />
                Poster wall
              </>
            )}
          </button>
          <button
            data-panel="about"
            onPointerEnter={warmMenuPanel}
            onFocus={warmMenuPanel}
            onClick={() => onPanel("about")}
          >
            <UserRound />
            About Me
          </button>
          <button
            data-panel="commissions"
            onPointerEnter={warmMenuPanel}
            onFocus={warmMenuPanel}
            onClick={() => onPanel("commissions")}
          >
            <PenTool />
            Commissions
          </button>
        </nav>
      ) : (
        <Suspense fallback={null}>
          <WallMenuPanel value={panel} onValueChange={onPanel} />
        </Suspense>
      )}
      <nav className={styles.links} aria-label="Store">
        {!panel && (
          <button
            data-panel="contact"
            onPointerEnter={warmMenuPanel}
            onFocus={warmMenuPanel}
            onClick={() => onPanel("contact")}
          >
            <Mail />
            Contact
          </button>
        )}
        <button
          onPointerEnter={warmCart}
          onFocus={warmCart}
          onClick={() => {
            dismiss();
            onCart();
          }}
        >
          <ShoppingBag />
          Cart <span className={styles.end}>{count}</span>
        </button>
        <Link href="/account/orders" prefetch={false} onNavigate={() => dismiss()}>
          <CircleUserRound />
          Account &amp; orders
        </Link>
        {!mobile && (
          <button
            ref={fold}
            onClick={() => {
              if (panel) onPanel(null);
              setFolded(true);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          >
            <PanelLeftClose />
            Fold sidebar
          </button>
        )}
      </nav>
    </aside>
  );

  if (!mobile && !folded) return sidebar;
  return (
    <>
      <button
        ref={trigger}
        className={styles.trigger}
        aria-label={mobile ? "Open menu" : "Open sidebar"}
        aria-haspopup={mobile ? "dialog" : undefined}
        onClick={() => {
          if (mobile) dialog.current?.showModal();
          else {
            setFolded(false);
            requestAnimationFrame(() => fold.current?.focus());
          }
        }}
      >
        {mobile ? <Menu size={18} /> : <PanelLeftOpen size={17} />}
      </button>
      {mobile && (
        <dialog
          ref={dialog}
          className={styles.drawer}
          aria-label="Main menu"
          onClose={() => {
            if (closingViaNav.current) {
              closingViaNav.current = false;
              return;
            }
            if (active && panel) onPanel(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss(true);
          }}
        >
          {sidebar}
        </dialog>
      )}
    </>
  );
}
