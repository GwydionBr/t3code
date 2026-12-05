import { useLocale } from "gt-react";
import { type PointerEvent, useState } from "react";

import { cn } from "../../lib/utils";
import { RESOURCE_HISTORY_POINTS } from "./resourceHistory";

export interface SparklinePoint {
  readonly at: number;
  /** 0 to 100; null leaves a gap. */
  readonly value: number | null;
}

const WIDTH = 100;
const HEIGHT = 40;
// Keeps a 2px line at 100% inside the box.
const TOP = 2;

const xOf = (slot: number) => (slot / (RESOURCE_HISTORY_POINTS - 1)) * WIDTH;
const yOf = (value: number) => TOP + (1 - value / 100) * (HEIGHT - TOP);

/** Runs of known values, so a gap in the samples is a gap in the line. */
function runs(points: ReadonlyArray<SparklinePoint>, offset: number) {
  const result: Array<Array<{ x: number; y: number }>> = [];
  let current: Array<{ x: number; y: number }> = [];
  points.forEach((point, index) => {
    if (point.value === null) {
      if (current.length > 0) result.push(current);
      current = [];
      return;
    }
    current.push({ x: xOf(offset + index), y: yOf(point.value) });
  });
  if (current.length > 0) result.push(current);
  return result;
}

/**
 * The last five minutes of one share, newest at the right edge. The y axis is fixed at 0 to
 * 100%, so two machines' lines compare at a glance. Hovering reads out a sample.
 */
export function ResourceSparkline({
  points,
  label,
  className,
}: {
  readonly points: ReadonlyArray<SparklinePoint>;
  /** Names the chart for screen readers; the value above it is the readout. */
  readonly label: string;
  readonly className?: string;
}) {
  const locale = useLocale();
  const [hovered, setHovered] = useState<number | null>(null);
  const offset = RESOURCE_HISTORY_POINTS - points.length;
  const lines = runs(points, offset);
  const hoveredPoint = hovered === null ? undefined : points[hovered];
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || points.length === 0) return;
    const slot = Math.round(
      ((event.clientX - box.left) / box.width) * (RESOURCE_HISTORY_POINTS - 1),
    );
    setHovered(Math.min(points.length - 1, Math.max(0, slot - offset)));
  };
  return (
    <div
      className={cn("relative h-10 w-full touch-none", className)}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setHovered(null)}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="size-full overflow-visible"
      >
        <line
          x1={0}
          x2={WIDTH}
          y1={HEIGHT}
          y2={HEIGHT}
          className="stroke-border"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {lines.map((run) => {
          const first = run[0]!;
          const last = run.at(-1)!;
          const line = run.map((point) => `${point.x},${point.y}`).join(" ");
          return (
            <g key={first.x}>
              <polygon
                points={`${first.x},${HEIGHT} ${line} ${last.x},${HEIGHT}`}
                className="fill-current opacity-10"
              />
              <polyline
                points={run.length === 1 ? `${first.x - 0.6},${first.y} ${line}` : line}
                fill="none"
                className="stroke-current"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
      </svg>
      {hoveredPoint !== undefined && hovered !== null ? (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px bg-foreground/40"
            style={{ left: `${xOf(offset + hovered)}%` }}
          />
          {hoveredPoint.value !== null ? (
            <span
              aria-hidden
              className="pointer-events-none absolute size-2 -translate-1/2 rounded-full border-2 border-background bg-current"
              style={{
                left: `${xOf(offset + hovered)}%`,
                top: `${(yOf(hoveredPoint.value) / HEIGHT) * 100}%`,
              }}
            />
          ) : null}
          <span
            className="pointer-events-none absolute -top-7 z-10 -translate-x-1/2 rounded-md border bg-popover px-1.5 py-0.5 text-2xs whitespace-nowrap text-popover-foreground tabular-nums shadow-sm"
            style={{ left: `clamp(2.5rem, ${xOf(offset + hovered)}%, calc(100% - 2.5rem))` }}
          >
            {hoveredPoint.value === null ? "–" : `${hoveredPoint.value}%`}
            <span className="text-muted-foreground">
              {" · "}
              {new Date(hoveredPoint.at).toLocaleTimeString(locale, {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </span>
          </span>
        </>
      ) : null}
    </div>
  );
}
