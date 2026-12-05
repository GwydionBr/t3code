import {
  type HostPressure,
  type HostPressureLevel,
  type HostResourcesSnapshot,
  worstHostPressureLevel,
} from "@t3tools/contracts";

export type HostLoadTone = "error" | "warning" | null;

export interface HostLoadGauge {
  /** Used share from 0 to 100; null when the machine cannot tell. */
  readonly fill: number | null;
  readonly tone: HostLoadTone;
}

export interface HostLoad {
  readonly cpu: HostLoadGauge;
  readonly memory: HostLoadGauge;
  /** Null for servers too old to report disk space, or when it is unreadable. */
  readonly disk: HostLoadGauge | null;
  readonly usedMemoryBytes: number;
}

const toneOf = (level: HostPressureLevel | undefined): HostLoadTone =>
  level === "severe" ? "error" : level === "elevated" ? "warning" : null;

export const hostLoadPercent = (fraction: number) =>
  Math.round(Math.max(0, Math.min(1, fraction)) * 100);

/** CPU, memory and disk as used shares, colored by whether work on the machine stalls. */
export function hostLoad(
  snapshot: HostResourcesSnapshot,
  pressure: HostPressure | undefined,
): HostLoad {
  const usedMemoryBytes = Math.max(0, snapshot.totalMemoryBytes - snapshot.availableMemoryBytes);
  const diskFree = snapshot.diskFreeBytes ?? null;
  const diskTotal = snapshot.diskTotalBytes ?? null;
  return {
    cpu: {
      fill: snapshot.cpuUtilization === null ? null : hostLoadPercent(snapshot.cpuUtilization),
      // CPU and storage stalls both slow work down, so CPU carries the worse of the two.
      tone:
        pressure === undefined
          ? null
          : toneOf(worstHostPressureLevel({ ...pressure, memory: "none", disk: "none" })),
    },
    memory: {
      fill:
        snapshot.totalMemoryBytes > 0
          ? hostLoadPercent(usedMemoryBytes / snapshot.totalMemoryBytes)
          : null,
      tone: toneOf(pressure?.memory),
    },
    disk:
      diskFree !== null && diskTotal !== null && diskTotal > 0
        ? {
            fill: hostLoadPercent((diskTotal - diskFree) / diskTotal),
            tone: toneOf(pressure?.disk),
          }
        : null,
    usedMemoryBytes,
  };
}
