import type {
  ReasonCategory,
  ReasonSummaryRow,
  StopReason,
  Study,
  StudyStats,
} from "@/types/study";

export const CATEGORY_LABELS: Record<ReasonCategory, string> = {
  working: "Working Codes",
  idle: "Idle Codes",
  unplanned: "Unplanned Downtime",
  planned: "Planned Downtime",
  delay: "Wait / Delay",
  other: "Other",
};

export const DEFAULT_REASONS: StopReason[] = [
  {
    id: "working-productive",
    label: "Working / Productive",
    category: "working",
    color: "#16a34a",
  },
  {
    id: "mechanical-jam",
    label: "Mechanical / Jam",
    category: "unplanned",
    color: "#e11d48",
  },
  {
    id: "material-wait",
    label: "Material Wait",
    category: "delay",
    color: "#d97706",
  },
  {
    id: "changeover",
    label: "Changeover / Setup",
    category: "planned",
    color: "#2563eb",
  },
  {
    id: "quality-check",
    label: "Quality / Rework",
    category: "delay",
    color: "#7c3aed",
  },
  {
    id: "operator-break",
    label: "Operator Break",
    category: "planned",
    color: "#059669",
  },
  {
    id: "maintenance",
    label: "Maintenance",
    category: "unplanned",
    color: "#ea580c",
  },
  {
    id: "no-demand",
    label: "No Demand / Idle",
    category: "delay",
    color: "#475569",
  },
  {
    id: "other",
    label: "Other",
    category: "other",
    color: "#71717a",
  },
];

export const REASON_COLORS = [
  "#e11d48",
  "#d97706",
  "#2563eb",
  "#7c3aed",
  "#059669",
  "#ea580c",
  "#0891b2",
  "#475569",
];

export function formatDuration(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return `${hh}:${mm}:${ss}`;
}

export function formatShortDuration(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function computeStudyStats(
  study: Study,
  now: number,
  reasons: StopReason[]
): StudyStats {
  const endRef = study.endedAt ?? now;
  const totalStudyMs = Math.max(0, endRef - study.startedAt);

  const totalRecordedMs = study.events.reduce(
    (sum, evt) => sum + evt.durationMs,
    0
  );
  const workingMs = study.events
    .filter((evt) => evt.category === "working")
    .reduce((sum, evt) => sum + evt.durationMs, 0);
  const nonWorkingMs = Math.max(0, totalRecordedMs - workingMs);

  const totalRunMs = workingMs;
  const totalStopMs = nonWorkingMs;
  const utilizationPct =
    totalRecordedMs > 0 ? (workingMs / totalRecordedMs) * 100 : 0;

  const reasonColorMap = new Map(reasons.map((r) => [r.id, r.color]));
  const grouped = new Map<
    string,
    {
      reasonId: string;
      reasonLabel: string;
      category: ReasonCategory;
      color: string;
      durations: number[];
    }
  >();

  for (const evt of study.events) {
    const existing = grouped.get(evt.reasonId);
    if (existing) {
      existing.durations.push(evt.durationMs);
    } else {
      grouped.set(evt.reasonId, {
        reasonId: evt.reasonId,
        reasonLabel: evt.reasonLabel,
        category: evt.category,
        color: reasonColorMap.get(evt.reasonId) ?? "#71717a",
        durations: [evt.durationMs],
      });
    }
  }

  const reasonSummaries: ReasonSummaryRow[] = Array.from(grouped.values())
    .map((group) => {
      const totalMs = group.durations.reduce((a, b) => a + b, 0);
      const count = group.durations.length;
      const avgMs = count > 0 ? totalMs / count : 0;
      const minMs = count > 0 ? Math.min(...group.durations) : 0;
      const maxMs = count > 0 ? Math.max(...group.durations) : 0;
      const pctOfStopTime =
        totalRecordedMs > 0 ? (totalMs / totalRecordedMs) * 100 : 0;
      const pctOfStudyTime =
        totalStudyMs > 0 ? (totalMs / totalStudyMs) * 100 : 0;

      return {
        reasonId: group.reasonId,
        reasonLabel: group.reasonLabel,
        category: group.category,
        color: group.color,
        count,
        totalMs,
        avgMs,
        minMs,
        maxMs,
        pctOfStopTime,
        pctOfStudyTime,
      };
    })
    .sort((a, b) => b.totalMs - a.totalMs);

  return {
    totalStudyMs,
    totalStopMs,
    totalRunMs,
    utilizationPct,
    stopCount: study.events.length,
    reasonSummaries,
  };
}
