import type { HostResourcesSnapshot } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { appendResourceHistory, mergeResourceHistory } from "./resourceHistory";

const snapshot = (
  sampledAt: number,
  cpuUtilization: number | null = 0.5,
): HostResourcesSnapshot => ({
  sampledAt,
  cpuUtilization,
  cpuCount: 4,
  totalMemoryBytes: 1000,
  availableMemoryBytes: 250,
});

describe("appendResourceHistory", () => {
  it("adds used shares newest last", () => {
    const history = appendResourceHistory(appendResourceHistory([], snapshot(1, 0.1)), snapshot(2));
    expect(history).toEqual([
      { sampledAt: 1, cpu: 10, memory: 75 },
      { sampledAt: 2, cpu: 50, memory: 75 },
    ]);
  });

  it("ignores a repeated sample", () => {
    const history = appendResourceHistory([], snapshot(1));
    expect(appendResourceHistory(history, snapshot(1))).toBe(history);
  });

  it("keeps only the newest points", () => {
    let history = appendResourceHistory([], snapshot(1));
    for (let at = 2; at <= 5; at++) history = appendResourceHistory(history, snapshot(at), 3);
    expect(history.map((point) => point.sampledAt)).toEqual([3, 4, 5]);
  });

  it("starts over when the machine's clock moves back", () => {
    const history = appendResourceHistory(appendResourceHistory([], snapshot(5)), snapshot(6));
    expect(appendResourceHistory(history, snapshot(2)).map((point) => point.sampledAt)).toEqual([
      2,
    ]);
  });

  it("keeps an unknown CPU share as a gap", () => {
    expect(appendResourceHistory([], snapshot(1, null))[0]?.cpu).toBeNull();
  });
});

describe("mergeResourceHistory", () => {
  it("puts the samples the server kept before those collected live", () => {
    const live = appendResourceHistory(appendResourceHistory([], snapshot(3)), snapshot(4));
    const merged = mergeResourceHistory(live, [snapshot(1, 0.1), snapshot(2), snapshot(3)]);
    expect(merged).toEqual([
      { sampledAt: 1, cpu: 10, memory: 75 },
      { sampledAt: 2, cpu: 50, memory: 75 },
      { sampledAt: 3, cpu: 50, memory: 75 },
      { sampledAt: 4, cpu: 50, memory: 75 },
    ]);
  });

  it("keeps only the newest points", () => {
    const merged = mergeResourceHistory(
      appendResourceHistory([], snapshot(5)),
      [1, 2, 3, 4].map((at) => snapshot(at)),
      3,
    );
    expect(merged.map((point) => point.sampledAt)).toEqual([3, 4, 5]);
  });

  it("goes on appending live samples after the server's", () => {
    const merged = mergeResourceHistory([], [snapshot(1), snapshot(2)]);
    expect(appendResourceHistory(merged, snapshot(3)).map((point) => point.sampledAt)).toEqual([
      1, 2, 3,
    ]);
    expect(appendResourceHistory(merged, snapshot(2))).toBe(merged);
  });
});
