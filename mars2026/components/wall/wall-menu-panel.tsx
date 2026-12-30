"use client";

import { useLayoutEffect, useRef } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight } from "lucide-react";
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

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  onDismiss: () => void;
};

export function WallMenuPanel({ value, onValueChange, onDismiss }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    root.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.focus({ preventScroll: true });
  }, []);

  return (
    <Tabs.Root
      ref={root}
      value={value}
      onValueChange={onValueChange}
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
          onNavigate={onDismiss}
        >
          Open About page <ArrowUpRight />
        </Link>
      </Tabs.Content>
      <Tabs.Content forceMount value="commissions" className={styles.panel}>
        <Commissions onNavigate={onDismiss} />
        <Link
          className={styles.fullPage}
          href="/commissions"
          onNavigate={onDismiss}
        >
          Open Commissions page <ArrowUpRight />
        </Link>
      </Tabs.Content>
    </Tabs.Root>
  );
}
