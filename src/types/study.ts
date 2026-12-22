export type ReasonCategory =
  | "working"
  | "idle"
  | "unplanned"
  | "planned"
  | "delay"
  | "other";

export interface StopReason {
  id: string;
  label: string;
  category: ReasonCategory;
  color: string;
}

export interface StopEvent {
  id: string;
  sequence: number;
  reasonId: string;
  reasonLabel: string;
  category: ReasonCategory;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  note?: string;
}

export interface ActiveStop {
  startedAt: number;
  reasonId: string | null;
  note: string;
}

export interface Study {
  id: string;
  name: string;
  area: string;
  observer: string;
  startedAt: number;
  endedAt: number | null;
  status: "running" | "completed";
  events: StopEvent[];
  activeStop: ActiveStop | null;
}

export interface ReasonSummaryRow {
  reasonId: string;
  reasonLabel: string;
  category: ReasonCategory;
  color: string;
  count: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  pctOfStopTime: number;
  pctOfStudyTime: number;
}

export interface StudyStats {
  totalStudyMs: number;
  totalStopMs: number;
  totalRunMs: number;
  utilizationPct: number;
  stopCount: number;
  reasonSummaries: ReasonSummaryRow[];
}
