import type { HostResourceHistoryPoint, HostResourcesSnapshot } from "@t3tools/contracts";

import { hostLoadPercent } from "../../lib/hostLoad";

/** Five minutes at the live query's five-second refresh. */
export const RESOURCE_HISTORY_POINTS = 60;
export const RESOURCE_HISTORY_WINDOW_MS = RESOURCE_HISTORY_POINTS * 5_000;

export interface ResourceHistoryPoint {
  readonly sampledAt: number;
  /** Used shares from 0 to 100; null when the machine could not tell. */
  readonly cpu: number | null;
  readonly memory: number | null;
}

function resourceHistoryPoint(snapshot: HostResourceHistoryPoint): ResourceHistoryPoint {
  return {
    sampledAt: snapshot.sampledAt,
    cpu: snapshot.cpuUtilization === null ? null : hostLoadPercent(snapshot.cpuUtilization),
    memory:
      snapshot.totalMemoryBytes > 0
        ? hostLoadPercent(
            (snapshot.totalMemoryBytes - snapshot.availableMemoryBytes) / snapshot.totalMemoryBytes,
          )
        : null,
  };
}

/**
 * Adds a sample to the end, newest last. A repeat of the last sample (a cached answer) is
 * ignored, and one from before it means the machine's clock moved back, so history restarts.
 */
export function appendResourceHistory(
  history: ReadonlyArray<ResourceHistoryPoint>,
  snapshot: HostResourcesSnapshot,
  limit = RESOURCE_HISTORY_POINTS,
): ReadonlyArray<ResourceHistoryPoint> {
  const last = history.at(-1);
  if (last !== undefined && snapshot.sampledAt === last.sampledAt) return history;
  const point = resourceHistoryPoint(snapshot);
  if (last !== undefined && snapshot.sampledAt < last.sampledAt) return [point];
  return [...history.slice(Math.max(0, history.length + 1 - limit)), point];
}

/** Samples the server kept, merged with those collected live: by time, each once, newest last. */
export function mergeResourceHistory(
  history: ReadonlyArray<ResourceHistoryPoint>,
  kept: ReadonlyArray<HostResourceHistoryPoint>,
  limit = RESOURCE_HISTORY_POINTS,
): ReadonlyArray<ResourceHistoryPoint> {
  const byTime = new Map(kept.map((point) => [point.sampledAt, resourceHistoryPoint(point)]));
  for (const point of history) byTime.set(point.sampledAt, point);
  return [...byTime.values()].toSorted((a, b) => a.sampledAt - b.sampledAt).slice(-limit);
}
