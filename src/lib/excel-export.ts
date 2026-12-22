import * as XLSX from "xlsx";
import type { StopReason, Study } from "@/types/study";
import {
  CATEGORY_LABELS,
  computeStudyStats,
  formatClockTime,
  formatDateTime,
  formatDuration,
} from "@/lib/study-utils";

function roundSeconds(ms: number): number {
  return Math.round((ms / 1000) * 10) / 10;
}

function roundPct(pct: number): number {
  return Math.round(pct * 10) / 10;
}

function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "utilization-study"
  );
}

export function exportStudyToExcel(study: Study, reasons: StopReason[]): void {
  const now = Date.now();
  const stats = computeStudyStats(study, now, reasons);

  const summaryRows: (string | number)[][] = [
    ["UTILIZATION STUDY REPORT"],
    [],
    ["Study Name", study.name],
    ["Area / Equipment", study.area || "—"],
    ["Observer", study.observer || "—"],
    ["Status", study.status === "completed" ? "Completed" : "In Progress"],
    ["Start Time", formatDateTime(study.startedAt)],
    [
      "End Time",
      study.endedAt ? formatDateTime(study.endedAt) : formatDateTime(now),
    ],
    [],
    ["OVERALL UTILIZATION"],
    ["Total Study Time", formatDuration(stats.totalStudyMs), roundSeconds(stats.totalStudyMs), "seconds"],
    ["Working (Productive) Time", formatDuration(stats.totalRunMs), roundSeconds(stats.totalRunMs), "seconds"],
    ["Non-Working / Idle Time", formatDuration(stats.totalStopMs), roundSeconds(stats.totalStopMs), "seconds"],
    ["Utilization %", `${roundPct(stats.utilizationPct)}%`],
    ["Total Recorded Stops", stats.stopCount],
    [],
    ["SUMMARY BY TASK / REASON"],
    [
      "Reason / Task",
      "Category",
      "Stop Count",
      "Total Duration (HH:MM:SS)",
      "Total Duration (sec)",
      "Avg Duration (sec)",
      "Min (sec)",
      "Max (sec)",
      "% of Stop Time",
      "% of Study Time",
    ],
  ];

  for (const row of stats.reasonSummaries) {
    summaryRows.push([
      row.reasonLabel,
      CATEGORY_LABELS[row.category],
      row.count,
      formatDuration(row.totalMs),
      roundSeconds(row.totalMs),
      roundSeconds(row.avgMs),
      roundSeconds(row.minMs),
      roundSeconds(row.maxMs),
      `${roundPct(row.pctOfStopTime)}%`,
      `${roundPct(row.pctOfStudyTime)}%`,
    ]);
  }

  const completedStopMs = study.events.reduce((s, e) => s + e.durationMs, 0);
  const avgAllMs =
    study.events.length > 0 ? completedStopMs / study.events.length : 0;

  summaryRows.push([
    "TOTAL",
    "",
    stats.stopCount,
    formatDuration(completedStopMs),
    roundSeconds(completedStopMs),
    roundSeconds(avgAllMs),
    "",
    "",
    stats.stopCount > 0 ? "100%" : "0%",
    `${roundPct(
      stats.totalStudyMs > 0 ? (completedStopMs / stats.totalStudyMs) * 100 : 0
    )}%`,
  ]);

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet["!cols"] = [
    { wch: 26 },
    { wch: 22 },
    { wch: 12 },
    { wch: 24 },
    { wch: 20 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
  ];

  const logRows: (string | number)[][] = [
    [
      "Item #",
      "Reason / Task",
      "Category",
      "Stop Time",
      "Resume Time",
      "Duration (HH:MM:SS)",
      "Duration (sec)",
      "Notes",
    ],
  ];

  for (const evt of study.events) {
    logRows.push([
      evt.sequence,
      evt.reasonLabel,
      CATEGORY_LABELS[evt.category],
      formatClockTime(evt.startedAt),
      formatClockTime(evt.endedAt),
      formatDuration(evt.durationMs),
      roundSeconds(evt.durationMs),
      evt.note ?? "",
    ]);
  }

  const logSheet = XLSX.utils.aoa_to_sheet(logRows);
  logSheet["!cols"] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 16 },
    { wch: 36 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");
  XLSX.utils.book_append_sheet(workbook, logSheet, "Stop Log");

  const datePart = new Date(study.startedAt).toISOString().slice(0, 10);
  const filename = `${sanitizeFilename(study.name)}-${datePart}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
