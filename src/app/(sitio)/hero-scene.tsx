"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Hero visual: a forklift that brings a box to its place on the rack. The 2D
 * warehouse (`children`, drawn by the server so it is not part of this
 * script; ADR 0080) is painted with the page: it shows without JavaScript
 * and keeps the space, so nothing shifts. The 3D warehouse takes its place
 * as soon as it loads, in every browser with WebGL (WMS-102: also where
 * graphics acceleration is off, drawn light). Where there is no WebGL at
 * all, or three.js fails to load, the 2D scene plays the same delivery with
 * CSS (`data-delivery`). Decorative, hidden from screen readers.
 */
export function HeroScene({ children }: { children: React.ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"loading" | "3d" | "2d">("loading");

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    let idle = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const start = () => {
      if (cancelled) return;
      import("./warehouse-3d")
        .then(({ mountWarehouse }) => {
          if (cancelled || !stage.current) return;
          cleanup = mountWarehouse(stage.current, {
            onReady: () => setMode("3d"),
          });
        })
        .catch(() => {
          // No WebGL, or the script did not arrive: the 2D scene moves.
          if (!cancelled) setMode("2d");
        });
    };

    // After the first paint, without waiting for the rest of the page.
    if (typeof window.requestIdleCallback === "function") {
      idle = window.requestIdleCallback(start, { timeout: 600 });
    } else {
      timer = setTimeout(start, 200);
    }

    return () => {
      cancelled = true;
      if (idle) window.cancelIdleCallback(idle);
      clearTimeout(timer);
      cleanup?.();
    };
  }, []);

  return (
    <div aria-hidden="true" className="relative aspect-[5/4] w-full">
      <div
        className="absolute inset-0 grid place-items-center transition-opacity duration-700 data-[mode=3d]:opacity-0 motion-reduce:transition-none"
        data-mode={mode}
        data-delivery={mode === "2d" ? "on" : "off"}
      >
        {children}
      </div>
      <div
        ref={stage}
        className="absolute inset-0 opacity-0 transition-opacity duration-700 data-[mode=3d]:opacity-100 motion-reduce:transition-none"
        data-mode={mode}
      />
    </div>
  );
}
