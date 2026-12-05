import { assert, describe, it } from "@effect/vitest";
import type { HostResourcesSnapshot } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import * as HostResourceHistory from "./HostResourceHistory.ts";
import * as HostResources from "./HostResources.ts";

const snapshot = (sampledAt: number, cpuUtilization: number | null = 0.5) =>
  ({
    sampledAt,
    cpuUtilization,
    cpuCount: 4,
    availableMemoryBytes: 250,
    totalMemoryBytes: 1000,
    diskFreeBytes: 10,
    diskTotalBytes: 20,
  }) satisfies HostResourcesSnapshot;

const host = (options: { readonly paused: () => boolean }) => {
  const reads = { count: 0 };
  const layer = HostResourceHistory.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(HostResources.HostResources)({
          read: Effect.gen(function* () {
            reads.count++;
            return snapshot(yield* Clock.currentTimeMillis);
          }),
        }),
        Layer.mock(BackgroundPolicy.BackgroundPolicy)({
          shouldRunHostWork: Effect.sync(() => !options.paused()),
        }),
      ),
    ),
  );
  return { reads, layer };
};

describe("appendSample", () => {
  it("keeps CPU and memory newest last, without disk", () => {
    const points = HostResourceHistory.appendSample(
      HostResourceHistory.appendSample([], snapshot(1, null)),
      snapshot(2),
    );
    assert.deepStrictEqual(points, [
      { sampledAt: 1, cpuUtilization: null, availableMemoryBytes: 250, totalMemoryBytes: 1000 },
      { sampledAt: 2, cpuUtilization: 0.5, availableMemoryBytes: 250, totalMemoryBytes: 1000 },
    ]);
  });

  it("ignores a repeated sample", () => {
    const points = HostResourceHistory.appendSample([], snapshot(1));
    assert.strictEqual(HostResourceHistory.appendSample(points, snapshot(1)), points);
  });

  it("drops the oldest sample past its capacity", () => {
    let points = HostResourceHistory.appendSample([], snapshot(1));
    for (let at = 2; at <= 5; at++) {
      points = HostResourceHistory.appendSample(points, snapshot(at), 3);
    }
    assert.deepStrictEqual(
      points.map((point) => point.sampledAt),
      [3, 4, 5],
    );
  });

  it("starts over when the clock moves back", () => {
    const points = HostResourceHistory.appendSample(
      HostResourceHistory.appendSample([], snapshot(5)),
      snapshot(6),
    );
    assert.deepStrictEqual(
      HostResourceHistory.appendSample(points, snapshot(2)).map((point) => point.sampledAt),
      [2],
    );
  });
});

describe("HostResourceHistory.layer", () => {
  const background = host({ paused: () => false });
  it.effect("samples in the background and answers with the requested window", () =>
    Effect.gen(function* () {
      const history = yield* HostResourceHistory.HostResourceHistory;
      yield* TestClock.adjust("12 seconds");

      const all = yield* history.read({ windowMs: 60_000 });
      assert.strictEqual(all.sampleIntervalMs, 5_000);
      assert.deepStrictEqual(
        all.points.map((point) => point.sampledAt),
        [0, 5_000, 10_000],
      );
      const recent = yield* history.read({ windowMs: 6_000 });
      assert.deepStrictEqual(
        recent.points.map((point) => point.sampledAt),
        [10_000],
      );
      assert.strictEqual(background.reads.count, 3);
    }).pipe(Effect.provide(background.layer)),
  );

  const state = { paused: true };
  const paused = host({ paused: () => state.paused });
  it.effect("does not sample while the host pauses background work", () =>
    Effect.gen(function* () {
      const history = yield* HostResourceHistory.HostResourceHistory;
      yield* TestClock.adjust("12 seconds");
      assert.strictEqual(paused.reads.count, 0);

      state.paused = false;
      yield* TestClock.adjust("5 seconds");
      assert.deepStrictEqual(
        (yield* history.read({ windowMs: 60_000 })).points.map((point) => point.sampledAt),
        [15_000],
      );
    }).pipe(Effect.provide(paused.layer)),
  );
});
