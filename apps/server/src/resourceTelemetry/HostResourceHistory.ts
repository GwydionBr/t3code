import type {
  HostResourceHistory as HostResourceHistoryResult,
  HostResourceHistoryInput,
  HostResourceHistoryPoint,
  HostResourcesSnapshot,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import { forkParked } from "../serverActivation.ts";
import * as HostResources from "./HostResources.ts";

/** The machine's recent CPU and memory, kept so a trend shows its past as soon as it opens. */
export class HostResourceHistory extends Context.Service<
  HostResourceHistory,
  {
    readonly read: (input: HostResourceHistoryInput) => Effect.Effect<HostResourceHistoryResult>;
  }
>()("t3/resourceTelemetry/HostResourceHistory") {}

// Reads spaced as far apart as the snapshot cache lives each take a fresh sample, and a client
// polling in between reuses one instead of sampling again.
const SAMPLE_INTERVAL_MS = HostResources.SNAPSHOT_TTL_MS;
/** An hour of samples. */
const CAPACITY = 720;

/** Newest last. A repeat of the last sample is dropped; an earlier one means the clock moved back. */
export function appendSample(
  points: ReadonlyArray<HostResourceHistoryPoint>,
  snapshot: HostResourcesSnapshot,
  capacity = CAPACITY,
): ReadonlyArray<HostResourceHistoryPoint> {
  const last = points.at(-1);
  if (last !== undefined && snapshot.sampledAt === last.sampledAt) return points;
  const point = {
    sampledAt: snapshot.sampledAt,
    cpuUtilization: snapshot.cpuUtilization,
    availableMemoryBytes: snapshot.availableMemoryBytes,
    totalMemoryBytes: snapshot.totalMemoryBytes,
  };
  if (last !== undefined && snapshot.sampledAt < last.sampledAt) return [point];
  return [...points.slice(Math.max(0, points.length + 1 - capacity)), point];
}

const make = Effect.fn("makeHostResourceHistory")(function* () {
  const hostResources = yield* HostResources.HostResources;
  const backgroundPolicy = yield* BackgroundPolicy.BackgroundPolicy;
  const points = yield* Ref.make<ReadonlyArray<HostResourceHistoryPoint>>([]);

  // Not only while a client watches, so a first look already has the minutes before it.
  // A paused host (asleep, locked, on battery as configured) leaves a gap instead.
  const sampleOnce = Effect.gen(function* () {
    if (!(yield* backgroundPolicy.shouldRunHostWork)) return;
    const snapshot = yield* hostResources.read;
    yield* Ref.update(points, (history) => appendSample(history, snapshot));
  });
  yield* sampleOnce.pipe(Effect.repeat(Schedule.spaced(SAMPLE_INTERVAL_MS)), forkParked);

  const read = Effect.fn("HostResourceHistory.read")(function* (input: HostResourceHistoryInput) {
    const since = (yield* Clock.currentTimeMillis) - input.windowMs;
    return {
      sampleIntervalMs: SAMPLE_INTERVAL_MS,
      points: (yield* Ref.get(points)).filter((point) => point.sampledAt >= since),
    } satisfies HostResourceHistoryResult;
  });

  return HostResourceHistory.of({ read });
});

export const layer = Layer.effect(HostResourceHistory, make());
