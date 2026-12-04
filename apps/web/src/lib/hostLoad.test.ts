import { CALM_HOST_PRESSURE, type HostResourcesSnapshot } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { hostLoad } from "./hostLoad";

const GiB = 1024 ** 3;
const snapshot: HostResourcesSnapshot = {
  sampledAt: 1,
  cpuUtilization: 0.42,
  cpuCount: 8,
  totalMemoryBytes: 16 * GiB,
  availableMemoryBytes: 4 * GiB,
  diskFreeBytes: 30 * GiB,
  diskTotalBytes: 40 * GiB,
};

describe("hostLoad", () => {
  it("reports used shares of CPU, memory and disk", () => {
    expect(hostLoad(snapshot, undefined)).toEqual({
      cpu: { fill: 42, tone: null },
      memory: { fill: 75, tone: null },
      disk: { fill: 25, tone: null },
      usedMemoryBytes: 12 * GiB,
    });
  });

  it("leaves out what an older or unreadable machine does not report", () => {
    const { diskFreeBytes: _free, diskTotalBytes: _total, ...older } = snapshot;
    const load = hostLoad({ ...older, cpuUtilization: null, totalMemoryBytes: 0 }, undefined);
    expect(load.cpu.fill).toBeNull();
    expect(load.memory.fill).toBeNull();
    expect(load.disk).toBeNull();
  });

  it("colors CPU by the worse of CPU and storage stalls", () => {
    const load = hostLoad(snapshot, {
      ...CALM_HOST_PRESSURE,
      cpu: "elevated",
      io: "severe",
      memory: "elevated",
      disk: "none",
    });
    expect(load.cpu.tone).toBe("error");
    expect(load.memory.tone).toBe("warning");
    expect(load.disk?.tone).toBeNull();
  });
});
