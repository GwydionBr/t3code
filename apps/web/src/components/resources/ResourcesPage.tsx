import { useAtomValue } from "@effect/atom-react";
import {
  type HostPressureLevel,
  resolveEnvironmentMachineKind,
  worstHostPressureLevel,
} from "@t3tools/contracts";
import { T, part, plural, useGT } from "gt-react";
import { type ReactNode, useState } from "react";

import { useLiveHostLoad } from "../../hooks/useLiveHostLoad";
import { formatBytes } from "../../lib/formatBytes";
import { type HostLoadTone, hostLoad } from "../../lib/hostLoad";
import { cn } from "../../lib/utils";
import { type EnvironmentPresentation, useEnvironments } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { connectionPhaseDotClassName } from "../ConnectionStatusDot";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { ScrollArea } from "../ui/scroll-area";
import { Skeleton } from "../ui/skeleton";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { ResourceSparkline } from "./ResourceSparkline";
import {
  appendResourceHistory,
  mergeResourceHistory,
  RESOURCE_HISTORY_WINDOW_MS,
  type ResourceHistoryPoint,
} from "./resourceHistory";

const toneText = (tone: HostLoadTone) =>
  tone === "error" ? "text-error" : tone === "warning" ? "text-warning" : "text-foreground/60";

const toneFill = (tone: HostLoadTone) =>
  tone === "error" ? "bg-error" : tone === "warning" ? "bg-warning" : "bg-foreground/60";

function StatusBadge({ level }: { readonly level: HostPressureLevel }) {
  const gt = useGT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          level === "severe" ? "bg-error" : level === "elevated" ? "bg-warning" : "bg-success",
        )}
      />
      {level === "severe"
        ? gt({ context: "machine resource status" })`Overloaded`
        : level === "elevated"
          ? gt({ context: "machine resource status" })`Slowing down`
          : gt({ context: "machine resource status" })`Running smoothly`}
    </span>
  );
}

function Metric({
  label,
  value,
  detail,
  children,
}: {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className="text-2xl leading-7 font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">{detail}</span>
      </span>
      <div className="mt-auto pt-2">{children}</div>
    </div>
  );
}

function MachineCard({ environment }: { readonly environment: EnvironmentPresentation }) {
  const gt = useGT();
  const load = useLiveHostLoad(environment.environmentId);
  // The server's recent samples, read again on reconnect; older servers keep none.
  const kept = useAtomValue(
    serverEnvironment.hostResourceHistory({
      environmentId: environment.environmentId,
      input: { windowMs: RESOURCE_HISTORY_WINDOW_MS },
    }),
  );
  const keptPoints = kept._tag === "Success" ? kept.value.points : null;
  const [history, setHistory] = useState<{
    readonly kept: unknown;
    readonly last: unknown;
    readonly points: ReadonlyArray<ResourceHistoryPoint>;
  }>({ kept: null, last: null, points: [] });
  let nextHistory = history;
  if (keptPoints !== null && keptPoints !== nextHistory.kept) {
    nextHistory = {
      ...nextHistory,
      kept: keptPoints,
      points: mergeResourceHistory(nextHistory.points, keptPoints),
    };
  }
  if (load !== null && load.snapshot !== nextHistory.last) {
    nextHistory = {
      ...nextHistory,
      last: load.snapshot,
      points: appendResourceHistory(nextHistory.points, load.snapshot),
    };
  }
  if (nextHistory !== history) setHistory(nextHistory);
  const kind = resolveEnvironmentMachineKind(environment.serverConfig);
  const header = (detail: ReactNode, badge: ReactNode) => (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/80">
        <EnvironmentMachineIcon kind={kind} className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-medium text-foreground">{environment.label}</h2>
        <p className="truncate text-xs text-muted-foreground">{detail}</p>
      </div>
      {badge}
    </div>
  );

  if (load === null) {
    return (
      <section className="rounded-xl border bg-card p-4 sm:p-5">
        {header(gt`Waiting for the first sample…`, null)}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      </section>
    );
  }

  const { snapshot, pressure } = load;
  const { cpu, memory, disk, usedMemoryBytes } = hostLoad(snapshot, pressure);
  const diskFree = snapshot.diskFreeBytes ?? 0;
  const diskTotal = snapshot.diskTotalBytes ?? 0;
  const level = pressure === undefined ? "none" : worstHostPressureLevel(pressure);
  const notes = [
    cpu.tone === null ? null : gt`Work waits for a free CPU or for the disk, so agents run slowly.`,
    memory.tone === null ? null : gt`Agents keep waiting while the system frees up memory.`,
    disk === null || disk.tone === null ? null : gt`Disk space is running low.`,
  ].filter((note) => note !== null);
  const cpus = gt`${plural(
    { count: snapshot.cpuCount },
    {
      one: part`${{ count: snapshot.cpuCount }} CPU`,
      other: part`${{ count: snapshot.cpuCount }} CPUs`,
    },
  )}`;

  return (
    <section
      aria-label={environment.label}
      className="rounded-xl border bg-card p-4 shadow-xs/5 sm:p-5"
    >
      {header(
        gt`${{ cpus }} · ${{ memory: formatBytes(snapshot.totalMemoryBytes) }} memory`,
        <StatusBadge level={level} />,
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Metric
          label={gt({ context: "machine resource" })`CPU`}
          value={cpu.fill === null ? "–" : `${cpu.fill}%`}
          detail={gt`of ${{ cpus }}`}
        >
          <ResourceSparkline
            label={gt`CPU over the last 5 minutes`}
            className={toneText(cpu.tone)}
            points={nextHistory.points.map((point) => ({ at: point.sampledAt, value: point.cpu }))}
          />
        </Metric>
        <Metric
          label={gt({ context: "machine resource" })`Memory`}
          value={formatBytes(usedMemoryBytes)}
          detail={gt`of ${{ total: formatBytes(snapshot.totalMemoryBytes) }}`}
        >
          <ResourceSparkline
            label={gt`Memory over the last 5 minutes`}
            className={toneText(memory.tone)}
            points={nextHistory.points.map((point) => ({
              at: point.sampledAt,
              value: point.memory,
            }))}
          />
        </Metric>
        <Metric
          label={gt({ context: "machine resource" })`Disk`}
          value={disk === null ? "–" : formatBytes(diskFree)}
          detail={
            disk === null ? gt`Unavailable` : gt`free of ${{ total: formatBytes(diskTotal) }}`
          }
        >
          <div className="flex h-10 flex-col justify-end gap-1.5">
            <span className="relative h-1.5 overflow-hidden rounded-full bg-muted-foreground/15">
              {disk?.fill ? (
                <span
                  className={cn("absolute inset-y-0 left-0 rounded-full", toneFill(disk.tone))}
                  style={{ width: `max(${disk.fill}%, 4px)` }}
                />
              ) : null}
            </span>
            <span className="truncate text-2xs text-muted-foreground">
              {gt`Where T3 Code keeps its data and worktrees`}
            </span>
          </div>
        </Metric>
      </div>
      {notes.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function OfflineMachines({
  environments,
}: {
  readonly environments: ReadonlyArray<EnvironmentPresentation>;
}) {
  if (environments.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-medium text-muted-foreground">
        <T>Not connected</T>
      </h2>
      <ul className="flex flex-wrap gap-2">
        {environments.map((environment) => (
          <li
            key={environment.environmentId}
            className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs text-muted-foreground"
          >
            <EnvironmentMachineIcon
              kind={resolveEnvironmentMachineKind(environment.serverConfig)}
              className="size-3.5"
            />
            {environment.label}
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                environment.entry.enabled
                  ? connectionPhaseDotClassName(environment.connection.phase)
                  : "bg-muted-foreground/40",
              )}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

const isLive = (environment: EnvironmentPresentation) =>
  environment.entry.enabled && environment.connection.phase === "connected";

/** CPU, memory and disk on every connected machine, with the last minutes as a live trend. */
export function ResourcesPage() {
  const gt = useGT();
  const { environments } = useEnvironments();
  const live = environments.filter(isLive);
  const offline = environments.filter((environment) => !isLive(environment));
  return (
    <AppRouteModal label={gt`Resources`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-3 border-b ps-5 pe-2">
          <h1 className="text-sm font-medium text-foreground">
            <T>Resources</T>
          </h1>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {gt`Live, last 5 minutes`}
          </span>
          <AppRouteModalClose />
        </header>
        <ScrollArea className="min-h-0 flex-1" observeContent>
          <WorkspacePageContainer width="wide" className="gap-4">
            {live.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                {gt`Connect an environment to see its resources.`}
              </p>
            ) : (
              live.map((environment) => (
                <MachineCard key={environment.environmentId} environment={environment} />
              ))
            )}
            <OfflineMachines environments={offline} />
          </WorkspacePageContainer>
        </ScrollArea>
      </div>
    </AppRouteModal>
  );
}
