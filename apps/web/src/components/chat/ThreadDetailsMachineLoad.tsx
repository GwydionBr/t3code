import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, plural, part } from "gt-react";

import { useLiveHostLoad, type LiveHostLoad } from "../../hooks/useLiveHostLoad";
import { formatBytes } from "../../lib/formatBytes";
import { hostLoad } from "../../lib/hostLoad";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { UsageRow } from "./ThreadDetailsUsage";

/** CPU, memory and disk rows for one machine, colored by whether work there stalls. */
function MachineLoadRows({ load: { snapshot, pressure } }: { readonly load: LiveHostLoad }) {
  const gt = useGT();
  const { cpu, memory, disk, usedMemoryBytes } = hostLoad(snapshot, pressure);
  const diskFree = snapshot.diskFreeBytes ?? 0;
  return (
    <div className="grid grid-cols-[auto_minmax(3rem,1fr)_auto] gap-x-3 text-xs">
      <UsageRow
        label={gt({ context: "machine load row label" })`CPU`}
        fill={cpu.fill}
        tone={cpu.tone}
        muted
        value={cpu.fill === null ? gt`Unavailable` : `${cpu.fill}%`}
        tooltip={
          <span className="text-foreground">
            {cpu.tone === null
              ? gt`${plural(
                  { count: snapshot.cpuCount },
                  {
                    one: part`${{ count: snapshot.cpuCount }} CPU`,
                    other: part`${{ count: snapshot.cpuCount }} CPUs`,
                  },
                )}`
              : gt`Work waits for a free CPU or for the disk, so agents run slowly.`}
          </span>
        }
      />
      <UsageRow
        label={gt({ context: "machine load row label" })`Memory`}
        fill={memory.fill}
        tone={memory.tone}
        muted
        value={`${formatBytes(usedMemoryBytes)} / ${formatBytes(snapshot.totalMemoryBytes)}`}
        tooltip={
          <span className="text-foreground">
            {pressure?.memory === undefined || pressure.memory === "none"
              ? gt`${{ available: formatBytes(snapshot.availableMemoryBytes) }} available`
              : gt`Agents keep waiting while the system frees up memory.`}
          </span>
        }
      />
      {disk ? (
        <UsageRow
          label={gt({ context: "machine load row label" })`Disk`}
          fill={disk.fill}
          tone={disk.tone}
          muted
          value={gt`${{ free: formatBytes(diskFree) }} free`}
          tooltip={
            <span className="text-foreground">
              {gt`Where T3 Code keeps its data and worktrees`}
            </span>
          }
        />
      ) : null}
    </div>
  );
}

/** CPU, memory and disk on the machine the thread runs on. */
export function ThreadDetailsMachineLoad({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const load = useLiveHostLoad(environmentId);
  if (load === null) return null;
  return (
    <ThreadDetailsSection
      headingId="thread-details-machine-load-heading"
      title={gt`Machine load`}
      showHeading={false}
    >
      <MachineLoadRows load={load} />
    </ThreadDetailsSection>
  );
}
