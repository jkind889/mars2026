"use client";

import { useSelectedLayoutSegments } from "next/navigation";
import type { ReactNode } from "react";
import { SiteOcean } from "@/components/site-ocean";

type Props = { children: ReactNode; navigation: ReactNode; footer: ReactNode };

export function SiteFrame({ children, navigation, footer }: Props) {
  const [segment, child] = useSelectedLayoutSegments();
  if (
    !segment ||
    (segment === "archive" && !child) ||
    segment === "cart" ||
    segment === "posters"
  ) {
    return children;
  }

  return (
    <div className="site-layout">
      <a className="ocean-skip-link" href="#ocean-controls">
        Skip to animation controls
      </a>
      {navigation}
      {children}
      <SiteOcean />
      {footer}
    </div>
  );
}
