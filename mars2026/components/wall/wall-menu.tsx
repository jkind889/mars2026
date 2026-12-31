"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { useRouter } from "next/navigation";
import type { WallPanel } from "@/lib/wall-route";
import { WallMenuPanel } from "./wall-menu-panel";
import { WallSidebarFish } from "./wall-sidebar-fish";
import styles from "./wall-menu.module.css";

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
  const router = useRouter();
  const [folded, setFolded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const previous = useRef<WallPanel | null>(panel);
  const closingViaNav = useRef(false);
  const prefetchedAccount = useRef(false);

  function warmAccount() {
    if (prefetchedAccount.current) return;
    prefetchedAccount.current = true;
    router.prefetch("/account/orders");
  }

  function dismiss(clearPanel = false) {
    if (!clearPanel) closingViaNav.current = true;
    dialog.current?.close();
    setDrawerOpen(false);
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
      setDrawerOpen(false);
      return;
    }
    if (mobile && panel && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      setDrawerOpen(true);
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

  const showFish = !mobile || drawerOpen;
  const sidebar = (
    <aside
      className={styles.rail}
      ref={rail}
      data-expanded={!!panel}
      aria-label="Sidebar"
    >
      {showFish && <WallSidebarFish active={active && !folded} />}
      <div className={styles.brand}>
        <button
          aria-label="marscorp, recenter wall"
          onClick={() => {
            dismiss();
            if (archive) onSwitch();
            else if (panel) onPanel(null);
            onReset();
          }}
        >
          marscorp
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
          <button onClick={switchView}>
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
          <button data-panel="about" onClick={() => onPanel("about")}>
            <UserRound />
            About Me
          </button>
          <button
            data-panel="commissions"
            onClick={() => onPanel("commissions")}
          >
            <PenTool />
            Commissions
          </button>
        </nav>
      ) : (
        <WallMenuPanel value={panel} onValueChange={onPanel} />
      )}
      <nav className={styles.links} aria-label="Store">
        {!panel && (
          <button data-panel="contact" onClick={() => onPanel("contact")}>
            <Mail />
            Contact
          </button>
        )}
        <button
          onClick={() => {
            dismiss();
            onCart();
          }}
        >
          <ShoppingBag />
          Cart <span className={styles.end}>{count}</span>
        </button>
        <Link
          href="/account/orders"
          prefetch={false}
          onPointerEnter={warmAccount}
          onFocus={warmAccount}
          onNavigate={() => dismiss()}
        >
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
          if (mobile) {
            dialog.current?.showModal();
            setDrawerOpen(true);
          } else {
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
            setDrawerOpen(false);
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
