"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as Tabs from "@radix-ui/react-tabs";
import {
  ArrowLeft,
  ArrowUpRight,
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
import {
  AboutPortrait,
  bio,
  FaqList,
  SocialLinks,
} from "@/components/about-content";
import {
  CommissionHeader,
  DeliveryMethod,
  paymentTerms,
  TermList,
  usageTerms,
} from "@/components/commission-terms";
import { WallStar } from "./wall-star";
import styles from "./wall-menu.module.css";

function About() {
  return (
    <>
      <div className={styles.intro}>
        <h2>{bio.headline}</h2>
        <div className={styles.portrait}>
          <AboutPortrait compact />
        </div>
      </div>
      <p>{bio.description}</p>
      <SocialLinks />
      <h3 className={styles.faqTitle}>FAQ</h3>
      <FaqList />
    </>
  );
}

function Commissions({ onNavigate }: { onNavigate: () => void }) {
  return (
    <>
      <CommissionHeader onNavigate={onNavigate} />
      <div className={styles.terms}>
        <details open>
          <summary>Method of Delivery</summary>
          <DeliveryMethod />
        </details>
        <details>
          <summary>Files and usage</summary>
          <TermList terms={usageTerms} />
        </details>
        <details>
          <summary>Payment and rights</summary>
          <TermList terms={paymentTerms} />
        </details>
      </div>
    </>
  );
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
  count: number;
  onSwitch: () => void;
  onReset: () => void;
  onCart: () => void;
};

export function WallMenu({
  active,
  archive,
  count,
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
  const [panel, setPanel] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const previous = useRef<string | null>(null);

  function dismiss() {
    dialog.current?.close();
  }
  function switchView() {
    dismiss();
    onSwitch();
  }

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

  useLayoutEffect(() => {
    if (!active) dialog.current?.close();
  }, [active]);

  useEffect(() => {
    if (!active || mobile || folded || !panel) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !(event.target instanceof HTMLInputElement))
        setPanel(null);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, mobile, folded, panel]);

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
            onReset();
          }}
        >
          mars
          <WallStar />
        </button>
        {panel && (
          <button aria-label="Back to menu" onClick={() => setPanel(null)}>
            {mobile ? <ArrowLeft /> : <X />}
          </button>
        )}
        {mobile && (
          <button aria-label="Close menu" onClick={dismiss}>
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
          <button data-panel="about" onClick={() => setPanel("about")}>
            <UserRound />
            About Me
          </button>
          <button
            data-panel="commissions"
            onClick={() => setPanel("commissions")}
          >
            <PenTool />
            Commissions
          </button>
        </nav>
      ) : (
        <Tabs.Root
          value={panel}
          onValueChange={setPanel}
          className={styles.info}
        >
          <Tabs.List aria-label="Artist information" className={styles.tabs}>
            <Tabs.Trigger value="about">About Me</Tabs.Trigger>
            <Tabs.Trigger value="commissions">Commissions</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content forceMount value="about" className={styles.panel}>
            <About />
            <Link
              className={styles.fullPage}
              href="/about"
              onNavigate={dismiss}
            >
              Open About page <ArrowUpRight />
            </Link>
          </Tabs.Content>
          <Tabs.Content forceMount value="commissions" className={styles.panel}>
            <Commissions onNavigate={dismiss} />
            <Link
              className={styles.fullPage}
              href="/commissions"
              onNavigate={dismiss}
            >
              Open Commissions page <ArrowUpRight />
            </Link>
          </Tabs.Content>
        </Tabs.Root>
      )}
      <nav className={styles.links} aria-label="Store">
        <Link href="/contact" onNavigate={dismiss}>
          <Mail />
          Contact
          <ArrowUpRight className={styles.end} />
        </Link>
        <button
          onClick={() => {
            dismiss();
            onCart();
          }}
        >
          <ShoppingBag />
          Cart <span className={styles.end}>{count}</span>
        </button>
        <Link href="/account/orders" prefetch={false} onNavigate={dismiss}>
          <CircleUserRound />
          Account &amp; orders
        </Link>
        {!mobile && (
          <button
            ref={fold}
            onClick={() => {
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
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss();
          }}
        >
          {sidebar}
        </dialog>
      )}
    </>
  );
}
