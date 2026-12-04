import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, HostPressure, HostResourcesSnapshot } from "@t3tools/contracts";
import { useState } from "react";

import { environmentHostPressureAtom, environmentPresentations } from "../state/presentation";
import { serverEnvironment } from "../state/server";

export interface LiveHostLoad {
  readonly snapshot: HostResourcesSnapshot;
  readonly pressure: HostPressure | undefined;
}

/** The machine's latest resource sample, polled while mounted; null until a live one arrives. */
export function useLiveHostLoad(environmentId: EnvironmentId): LiveHostLoad | null {
  const result = useAtomValue(serverEnvironment.liveHostResources({ environmentId, input: {} }));
  const pressure = useAtomValue(environmentHostPressureAtom, (pressures) =>
    pressures.get(environmentId),
  );
  const connected = useAtomValue(
    environmentPresentations.presentationsAtom,
    (presentations) => presentations.get(environmentId)?.connection.phase === "connected",
  );
  // A reconnecting query keeps its last sample, also briefly after it reconnects. Live gauges
  // stay hidden until a sample newer than the one held when the connection dropped arrives.
  const sample = result._tag === "Success" ? result.value : null;
  const [staleSample, setStaleSample] = useState<typeof sample>(null);
  if (!connected && sample !== null && sample !== staleSample) setStaleSample(sample);
  if (!connected || sample === null || sample === staleSample) return null;
  return { snapshot: sample, pressure };
}
