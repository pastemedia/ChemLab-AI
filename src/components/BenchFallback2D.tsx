import React, { useEffect, useRef } from "react";
import { fmt, sediment, tint, type Vessel } from "../chemistry.ts";

export function isFallback2DForced(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("fallback2d") === "1";
}

export function supportsWebGL2(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return true;
  }
  if (isFallback2DForced()) return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function BenchFallback2D({
  items,
  selectedId,
  labelsRef,
  onSelectVessel,
  onRetry3D,
  forced = false,
}: {
  items: Vessel[];
  selectedId: number;
  labelsRef: React.MutableRefObject<Record<number, HTMLButtonElement | null>>;
  onSelectVessel: (id: number) => void;
  onRetry3D?: () => void;
  forced?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const positionTags = () => {
      const rect = el.getBoundingClientRect();
      const count = Math.max(1, items.length);
      items.forEach((item, index) => {
        const tag = labelsRef.current[item.id];
        if (!tag) return;
        const xFrac = (index + 0.5) / count;
        tag.style.left = `${xFrac * rect.width}px`;
        tag.style.top = `${Math.min(rect.height - 96, rect.height * 0.69)}px`;
      });
    };
    positionTags();
    window.addEventListener("resize", positionTags);
    return () => window.removeEventListener("resize", positionTags);
  }, [items, labelsRef]);

  return (
    <div
      className="bench-2d"
      ref={containerRef}
      aria-label="2D chemistry bench"
    >
      <div className="bench-2d-banner" role="status">
        <span>2D compatibility mode (WebGL 2 unavailable)</span>
        {!forced && onRetry3D && (
          <button type="button" onClick={onRetry3D}>
            Retry 3D
          </button>
        )}
      </div>
      <div className="bench-2d-grid">
        {items.map((item) => {
          const fill = Math.max(
            0,
            Math.min(1, item.ml / Math.max(1, item.cap)),
          );
          const liquidH = fill * 108;
          const liquidColor = tint(item);
          const solidColor = sediment(item);
          const isSelected = item.id === selectedId;
          const isConical =
            item.type === "Flask" ||
            item.type === "Büchner flask" ||
            item.type === "Volumetric flask";
          const isNarrow =
            item.type === "Burette" ||
            item.type === "Test tube" ||
            item.type === "Sample vial" ||
            item.type === "Chromatography column";
          const shapePath = isConical
            ? "M44 18 L56 18 L56 54 L88 122 Q90 132 80 132 L20 132 Q10 132 12 122 L44 54 Z"
            : isNarrow
              ? "M38 14 L62 14 L62 126 Q62 134 50 134 Q38 134 38 126 Z"
              : "M22 22 L78 22 L78 124 Q78 132 70 132 L30 132 Q22 132 22 124 Z";
          const clipId = `vessel-clip-${item.id}`;

          return (
            <button
              key={item.id}
              type="button"
              className={"bench-2d-vessel " + (isSelected ? "selected" : "")}
              onClick={() => onSelectVessel(item.id)}
              aria-label={`Select ${item.label}`}
            >
              <svg viewBox="0 0 100 148" width="110" height="162" role="img">
                <defs>
                  <clipPath id={clipId}>
                    <path d={shapePath} />
                  </clipPath>
                </defs>
                <ellipse cx="50" cy="136" rx="34" ry="7" fill="#3b327522" />
                <g clipPath={`url(#${clipId})`}>
                  {item.ml > 0 && (
                    <rect
                      x="0"
                      y={132 - liquidH}
                      width="100"
                      height={liquidH + 4}
                      fill={liquidColor}
                      opacity="0.92"
                    />
                  )}
                  {solidColor && (
                    <rect
                      x="0"
                      y="122"
                      width="100"
                      height="14"
                      fill={solidColor}
                    />
                  )}
                </g>
                <path
                  d={shapePath}
                  fill="none"
                  stroke={isSelected ? "#7048ec" : "#7c8db5"}
                  strokeWidth={isSelected ? "3.2" : "2.2"}
                />
                <text
                  x="50"
                  y="146"
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="#454563"
                >
                  {fmt(item.ml)} mL · {item.temp.toFixed(0)}°C
                </text>
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
