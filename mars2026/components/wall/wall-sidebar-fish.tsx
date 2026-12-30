"use client";

import { useEffect, useRef, useState } from "react";
import type { OceanEngine } from "@/lib/vendor/ascii-sharks/engine";
import styles from "./wall-menu.module.css";

const SIDEBAR_FISH = [
  { kind: "classic" as const, size: 0.82 },
  { kind: "classic" as const, size: 0.6 },
];

function isOceanPaused() {
  try {
    return sessionStorage.getItem("mars-ocean-paused") === "true";
  } catch {
    return false;
  }
}

/** Ambient ASCII goldfish swimming inside the poster-wall sidebar rail. */
export function WallSidebarFish({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<OceanEngine | null>(null);
  const activeRef = useRef(active);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    activeRef.current = active;
    if (engineRef.current) {
      engineRef.current.setPaused(!active || isOceanPaused());
    }
  }, [active]);

  useEffect(() => {
    let disposed = false;

    void import("@/lib/vendor/ascii-sharks/engine")
      .then(({ OceanEngine }) => {
        if (disposed || !canvasRef.current) return;
        const engine = new OceanEngine(canvasRef.current, SIDEBAR_FISH, 48);
        engine.setPaused(!activeRef.current || isOceanPaused());
        engineRef.current = engine;
        setReady(true);
      })
      .catch(() => {
        // Leave the sidebar clean if canvas is unavailable.
      });

    return () => {
      disposed = true;
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className={styles.fishLayer} aria-hidden="true">
      <canvas
        ref={canvasRef}
        className={styles.fish}
        data-ready={ready}
      />
    </div>
  );
}
