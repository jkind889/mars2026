"use client";

import { useState, type FormEvent } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight } from "lucide-react";
import { AboutPortrait, bio } from "@/components/about-content";
import {
  DeliveryMethod,
  paymentTerms,
  usageTerms,
} from "@/components/commission-terms";
import type { WallPanel } from "@/lib/wall-route";
import styles from "./wall-menu.module.css";

const contactEmail = "marscorp@yuriful.net";

const faqs = [
  {
    question: "What is mars?",
    answer:
      "I like to create things a lot so I think this will be the place to showcase and sell some of those things",
  },
  {
    question: "Where are the posters printed?",
    answer:
      "Every product page includes the current size, paper, and fulfillment details before you place an order.",
  },
  {
    question: "Do you ship internationally?",
    answer:
      "The shop currently ships within the United States. More destinations may be added as the shop grows.",
  },
  {
    question: "Can I ask about a custom piece?",
    answer:
      "Yes. Send a DM on Instagram or email me with the idea, reference, or project you have in mind and I will get back to you.",
  },
];

const socials = [
  { label: "Instagram", href: "https://www.instagram.com/goneoffmars/" },
  { label: "X / Twitter", href: "https://x.com" },
  { label: "TikTok", href: "https://www.tiktok.com/@goneoffmars" },
];

function AboutPanel({ onContact }: { onContact: () => void }) {
  return (
    <>
      <div className={styles.intro}>
        <h2>{bio.headline}</h2>
        <div className={styles.portrait}>
          <AboutPortrait compact />
        </div>
      </div>
      <p className={styles.lead}>{bio.description}</p>
      <div className={styles.socials}>
        {socials.map((social) => (
          <a
            key={social.label}
            href={social.href}
            target="_blank"
            rel="noreferrer"
          >
            {social.label}
            <ArrowUpRight aria-hidden="true" />
          </a>
        ))}
        <button type="button" onClick={onContact}>
          Email
        </button>
      </div>
      <h3 className={styles.sectionTitle}>FAQ</h3>
      <div className={styles.accordion}>
        {faqs.map((faq) => (
          <details key={faq.question}>
            <summary>{faq.question}</summary>
            <p>{faq.answer}</p>
          </details>
        ))}
      </div>
    </>
  );
}

function CommissionsPanel({ onStart }: { onStart: () => void }) {
  return (
    <>
      <header className={styles.panelHeader}>
        <h2 id="commission-title">Terms of Service</h2>
        <p>
          As the client you&apos;re responsible for reading and adhering to the
          terms listed here.
        </p>
        <button type="button" className={styles.cta} onClick={onStart}>
          Start a commission
        </button>
      </header>
      <div className={styles.accordion}>
        <details open>
          <summary>Method of Delivery</summary>
          <DeliveryMethod />
        </details>
        <details>
          <summary>Files and usage</summary>
          <ul className={styles.termList}>
            {usageTerms.map((term) => (
              <li key={term}>{term}</li>
            ))}
          </ul>
        </details>
        <details>
          <summary>Payment and rights</summary>
          <ul className={styles.termList}>
            {paymentTerms.map((term) => (
              <li key={term}>{term}</li>
            ))}
          </ul>
        </details>
      </div>
    </>
  );
}

function ContactPanel() {
  const [isSent, setIsSent] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const email = String(values.get("email") ?? "").trim();
    const message = String(values.get("message") ?? "").trim();
    const subject = `Commission inquiry from ${name}`;
    const body = `Name: ${name}\nEmail: ${email}\n\n${message}`;

    setIsSent(true);
    window.location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(body)}`;
  }

  return (
    <>
      <header className={styles.panelHeader}>
        <h2>Let&apos;s create something</h2>
        <p>
          Have a project, collaboration, or idea in mind? Send over some details
          and I&apos;ll be in touch.
        </p>
      </header>
      <form className={styles.contactForm} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="commission-name">Name</label>
          <input
            id="commission-name"
            name="name"
            type="text"
            autoComplete="name"
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="commission-email">Email</label>
          <input
            id="commission-email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="commission-message">Message</label>
          <textarea
            id="commission-message"
            name="message"
            rows={5}
            placeholder="Idea, size, references, or timeline…"
            required
          />
        </div>
        <button type="submit" className={styles.cta}>
          Open email draft
        </button>
        <p className={styles.formNote} aria-live="polite">
          {isSent ? (
            "Your email draft should be open in your mail app."
          ) : (
            <>
              Opens a draft addressed to{" "}
              <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
            </>
          )}
        </p>
      </form>
    </>
  );
}

type Props = {
  value: WallPanel;
  onValueChange: (value: WallPanel) => void;
};

export function WallMenuPanel({ value, onValueChange }: Props) {
  return (
    <Tabs.Root
      value={value}
      onValueChange={(next) => onValueChange(next as WallPanel)}
      className={styles.info}
    >
      <Tabs.List aria-label="Artist information" className={styles.tabs}>
        <Tabs.Trigger value="about">About Me</Tabs.Trigger>
        <Tabs.Trigger value="commissions">Commissions</Tabs.Trigger>
        <Tabs.Trigger value="contact">Contact</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content forceMount value="about" className={styles.panel}>
        <AboutPanel onContact={() => onValueChange("contact")} />
      </Tabs.Content>
      <Tabs.Content forceMount value="commissions" className={styles.panel}>
        <CommissionsPanel onStart={() => onValueChange("contact")} />
      </Tabs.Content>
      <Tabs.Content forceMount value="contact" className={styles.panel}>
        <ContactPanel />
      </Tabs.Content>
    </Tabs.Root>
  );
}
