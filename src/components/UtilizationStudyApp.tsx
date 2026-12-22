"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Activity,
  Check,
  Clock,
  Download,
  History,
  ListChecks,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  ReasonCategory,
  StopEvent,
  StopReason,
  Study,
} from "@/types/study";
import {
  CATEGORY_LABELS,
  DEFAULT_REASONS,
  REASON_COLORS,
  computeStudyStats,
  formatClockTime,
  formatDateTime,
  formatDuration,
  formatShortDuration,
} from "@/lib/study-utils";
import { exportStudyToExcel } from "@/lib/excel-export";
import {
  deleteCloudStudy,
  fetchCloudReasons,
  fetchCloudStudies,
  getSupabaseClient,
  upsertCloudReasons,
  upsertCloudStudy,
} from "@/lib/supabase";
import {
  CloudSyncControl,
  type SyncState,
} from "@/components/CloudSyncControl";

const STORAGE_ACTIVE_KEY = "utiltrack_active_study_v1";
const STORAGE_HISTORY_KEY = "utiltrack_history_v1";
const STORAGE_REASONS_KEY = "utiltrack_reasons_v1";

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function UtilizationStudyApp() {
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(0);

  const [reasons, setReasons] = useState<StopReason[]>(DEFAULT_REASONS);
  const [activeStudy, setActiveStudy] = useState<Study | null>(null);
  const [history, setHistory] = useState<Study[]>([]);

  // Setup form state
  const [studyName, setStudyName] = useState("");
  const [studyArea, setStudyArea] = useState("");
  const [studyObserver, setStudyObserver] = useState("");

  // Custom reason form state
  const [newReasonLabel, setNewReasonLabel] = useState("");
  const [newReasonCategory, setNewReasonCategory] =
    useState<ReasonCategory>("unplanned");

  // Edit event dialog state
  const [editingEvent, setEditingEvent] = useState<StopEvent | null>(null);
  const [editReasonId, setEditReasonId] = useState<string>("");
  const [editNote, setEditNote] = useState<string>("");

  // End study confirmation dialog
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [pendingEventId, setPendingEventId] = useState<string | null>(null);
  const [pendingNote, setPendingNote] = useState("");

  // Cloud sync state
  const [user, setUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const historyRef = useRef<Study[]>(history);
  const activeStudyRef = useRef<Study | null>(activeStudy);
  const reasonsRef = useRef<StopReason[]>(reasons);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    activeStudyRef.current = activeStudy;
  }, [activeStudy]);

  useEffect(() => {
    reasonsRef.current = reasons;
  }, [reasons]);

  // Load persisted state from localStorage
  useEffect(() => {
    try {
      const savedReasons = localStorage.getItem(STORAGE_REASONS_KEY);
      if (savedReasons) {
        const parsed = JSON.parse(savedReasons) as StopReason[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setReasons(parsed);
        }
      }
      const savedActive = localStorage.getItem(STORAGE_ACTIVE_KEY);
      if (savedActive) {
        setActiveStudy(JSON.parse(savedActive) as Study);
      }
      const savedHistory = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory) as Study[];
        if (Array.isArray(parsed)) {
          setHistory(parsed);
        }
      }
    } catch {
      // Ignore corrupt localStorage entries
    } finally {
      setNow(Date.now());
      setHydrated(true);
    }
  }, []);

  // Persist changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (activeStudy) {
        localStorage.setItem(STORAGE_ACTIVE_KEY, JSON.stringify(activeStudy));
      } else {
        localStorage.removeItem(STORAGE_ACTIVE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [activeStudy, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore
    }
  }, [history, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_REASONS_KEY, JSON.stringify(reasons));
    } catch {
      // Ignore
    }
  }, [reasons, hydrated]);

  // Live 250ms clock tick while a study is running
  useEffect(() => {
    if (!activeStudy || activeStudy.status !== "running") return;
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 250);
    return () => clearInterval(interval);
  }, [activeStudy]);

  const performFullSync = useCallback(async (currentUser: User) => {
    setSyncState("syncing");
    setSyncError(null);
    try {
      const [cloudStudies, cloudReasons] = await Promise.all([
        fetchCloudStudies(currentUser.id),
        fetchCloudReasons(currentUser.id),
      ]);

      // Merge local history + activeStudy with cloudStudies
      const mergedMap = new Map<string, Study>();
      for (const s of cloudStudies) {
        mergedMap.set(s.id, s);
      }

      const localCandidates = [
        ...historyRef.current,
        ...(activeStudyRef.current ? [activeStudyRef.current] : []),
      ];

      const toUpload: Study[] = [];
      for (const local of localCandidates) {
        const remote = mergedMap.get(local.id);
        if (!remote) {
          mergedMap.set(local.id, local);
          toUpload.push(local);
        } else {
          const localWins =
            (local.status === "completed" && remote.status !== "completed") ||
            local.events.length > remote.events.length ||
            (local.endedAt ?? 0) > (remote.endedAt ?? 0);
          if (localWins) {
            mergedMap.set(local.id, local);
            toUpload.push(local);
          }
        }
      }

      await Promise.all(
        toUpload.map((s) => upsertCloudStudy(currentUser.id, s))
      );

      const mergedHistory = Array.from(mergedMap.values()).sort(
        (a, b) => b.startedAt - a.startedAt
      );
      setHistory(mergedHistory);

      if (cloudReasons && cloudReasons.length > 0) {
        setReasons(cloudReasons);
      } else if (reasonsRef.current.length > 0) {
        await upsertCloudReasons(currentUser.id, reasonsRef.current);
      }

      setSyncState("synced");
    } catch (err) {
      setSyncState("error");
      setSyncError(
        err instanceof Error ? err.message : "Failed to sync with cloud."
      );
    }
  }, []);

  // Subscribe to Supabase auth session
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    client.auth.getSession().then(({ data }) => {
      const sessionUser = data.session?.user ?? null;
      setUser(sessionUser);
      if (sessionUser) {
        void performFullSync(sessionUser);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user ?? null;
      setUser(sessionUser);
      if (sessionUser) {
        void performFullSync(sessionUser);
      } else {
        setSyncState("idle");
        setSyncError(null);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [performFullSync]);

  // Auto-sync active study changes to cloud (debounced)
  useEffect(() => {
    if (!hydrated || !user || !activeStudy) return;
    const timer = setTimeout(() => {
      setSyncState("syncing");
      upsertCloudStudy(user.id, activeStudy)
        .then(() => {
          setSyncState("synced");
          setSyncError(null);
        })
        .catch((err) => {
          setSyncState("error");
          setSyncError(
            err instanceof Error ? err.message : "Failed to sync study."
          );
        });
    }, 800);
    return () => clearTimeout(timer);
  }, [activeStudy, hydrated, user]);

  // Auto-sync custom reasons to cloud (debounced)
  useEffect(() => {
    if (!hydrated || !user || reasons.length === 0) return;
    const timer = setTimeout(() => {
      void upsertCloudReasons(user.id, reasons).catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [reasons, hydrated, user]);

  const stats = useMemo(() => {
    if (!activeStudy) return null;
    return computeStudyStats(activeStudy, now, reasons);
  }, [activeStudy, now, reasons]);

  const currentIntervalStart = useMemo(() => {
    if (!activeStudy) return 0;
    if (activeStudy.events.length === 0) return activeStudy.startedAt;
    return activeStudy.events[activeStudy.events.length - 1].endedAt;
  }, [activeStudy]);

  const currentIntervalMs = useMemo(() => {
    if (!activeStudy || activeStudy.status !== "running") return 0;
    return Math.max(0, now - currentIntervalStart);
  }, [activeStudy, now, currentIntervalStart]);

  const pendingEvent = useMemo(() => {
    if (!activeStudy) return null;
    if (pendingEventId) {
      const found = activeStudy.events.find((e) => e.id === pendingEventId);
      if (found) return found;
    }
    return (
      [...activeStudy.events]
        .reverse()
        .find((e) => e.reasonId === "unassigned") ?? null
    );
  }, [activeStudy, pendingEventId]);

  function handleStartStudy(e: React.FormEvent) {
    e.preventDefault();
    if (reasons.length === 0) return;
    const ts = Date.now();
    const trimmedName = studyName.trim() || "Utilization Study";
    const newStudy: Study = {
      id: createId(),
      name: trimmedName,
      area: studyArea.trim(),
      observer: studyObserver.trim(),
      startedAt: ts,
      endedAt: null,
      status: "running",
      events: [],
      activeStop: null,
    };
    setNow(ts);
    setPendingEventId(null);
    setPendingNote("");
    setActiveStudy(newStudy);
    setStudyName("");
    setStudyArea("");
    setStudyObserver("");
  }

  function handleTriggerStop() {
    if (!activeStudy || activeStudy.status !== "running") {
      return;
    }
    const ts = Date.now();
    const intervalStart =
      activeStudy.events.length > 0
        ? activeStudy.events[activeStudy.events.length - 1].endedAt
        : activeStudy.startedAt;

    const newEvent: StopEvent = {
      id: createId(),
      sequence: activeStudy.events.length + 1,
      reasonId: "unassigned",
      reasonLabel: "Unassigned",
      category: "other",
      startedAt: intervalStart,
      endedAt: ts,
      durationMs: Math.max(0, ts - intervalStart),
    };

    setNow(ts);
    setPendingEventId(newEvent.id);
    setPendingNote("");
    setActiveStudy({
      ...activeStudy,
      events: [...activeStudy.events, newEvent],
      activeStop: null,
    });
  }

  function handleAssignPendingReason(reasonId: string) {
    if (!activeStudy || !pendingEvent) return;
    const reason = reasons.find((r) => r.id === reasonId) ?? {
      id: reasonId,
      label: "Other",
      category: "other" as ReasonCategory,
      color: "#71717a",
    };

    const updatedEvents = activeStudy.events.map((evt) =>
      evt.id === pendingEvent.id
        ? {
            ...evt,
            reasonId: reason.id,
            reasonLabel: reason.label,
            category: reason.category,
            note: pendingNote.trim() || evt.note,
          }
        : evt
    );

    const nextUnassigned = [...updatedEvents]
      .reverse()
      .find((e) => e.reasonId === "unassigned");

    setPendingEventId(nextUnassigned?.id ?? null);
    setPendingNote("");
    setActiveStudy({
      ...activeStudy,
      events: updatedEvents,
      activeStop: null,
    });
  }

  function handleEndStudy() {
    if (!activeStudy) return;
    const ts = Date.now();
    const completed: Study = {
      ...activeStudy,
      endedAt: ts,
      status: "completed",
      activeStop: null,
    };

    setNow(ts);
    setPendingEventId(null);
    setPendingNote("");
    setActiveStudy(completed);
    setHistory((prev) => [completed, ...prev.filter((s) => s.id !== completed.id)]);
    setConfirmEndOpen(false);
  }

  function handleOpenEditEvent(evt: StopEvent) {
    setEditingEvent(evt);
    setEditReasonId(evt.reasonId);
    setEditNote(evt.note ?? "");
  }

  function handleSaveEditEvent() {
    if (!activeStudy || !editingEvent) return;
    const reason = reasons.find((r) => r.id === editReasonId);
    const updatedEvents = activeStudy.events.map((evt) => {
      if (evt.id !== editingEvent.id) return evt;
      return {
        ...evt,
        reasonId: reason ? reason.id : evt.reasonId,
        reasonLabel: reason ? reason.label : evt.reasonLabel,
        category: reason ? reason.category : evt.category,
        note: editNote.trim() || undefined,
      };
    });
    const updatedStudy: Study = { ...activeStudy, events: updatedEvents };
    setActiveStudy(updatedStudy);
    if (updatedStudy.status === "completed") {
      setHistory((prev) =>
        prev.map((s) => (s.id === updatedStudy.id ? updatedStudy : s))
      );
    }
    setEditingEvent(null);
  }

  function handleDeleteEvent(eventId: string) {
    if (!activeStudy) return;
    const filtered = activeStudy.events
      .filter((e) => e.id !== eventId)
      .map((e, idx) => ({ ...e, sequence: idx + 1 }));
    const updatedStudy: Study = { ...activeStudy, events: filtered };
    setActiveStudy(updatedStudy);
    if (updatedStudy.status === "completed") {
      setHistory((prev) =>
        prev.map((s) => (s.id === updatedStudy.id ? updatedStudy : s))
      );
    }
  }

  function addReasonFromInput() {
    const label = newReasonLabel.trim();
    if (!label) return;
    const color = REASON_COLORS[reasons.length % REASON_COLORS.length];
    const newReason: StopReason = {
      id: `custom-${createId().slice(0, 8)}`,
      label,
      category: newReasonCategory,
      color,
    };
    setReasons((prev) => [...prev, newReason]);
    setNewReasonLabel("");
  }

  function handleAddReason(e: React.FormEvent) {
    e.preventDefault();
    addReasonFromInput();
  }

  function handleDeleteReason(id: string) {
    setReasons((prev) => prev.filter((r) => r.id !== id));
  }

  function handleClearReasons() {
    setReasons([]);
  }

  function handleResetReasons() {
    setReasons(DEFAULT_REASONS);
  }

  function handleDeleteHistoryStudy(id: string) {
    setHistory((prev) => prev.filter((s) => s.id !== id));
    if (activeStudy?.id === id) {
      setActiveStudy(null);
    }
    if (user) {
      void deleteCloudStudy(user.id, id).catch(() => {});
    }
  }

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-sm text-muted-foreground">Loading UtilTrack...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-none tracking-tight">
                UtilTrack
              </h1>
              <p className="text-[11px] text-muted-foreground">
                Utilization Study
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <CloudSyncControl
              user={user}
              syncState={syncState}
              syncError={syncError}
              onSyncNow={() => {
                if (user) void performFullSync(user);
              }}
            />
            {activeStudy && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => exportStudyToExcel(activeStudy, reasons)}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export Excel</span>
                <span className="sm:hidden">Excel</span>
              </Button>
            )}
            {activeStudy && activeStudy.status === "completed" && (
              <Button
                size="sm"
                onClick={() => setActiveStudy(null)}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                New Study
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 pb-12">
        {!activeStudy ? (
          /* SETUP & HISTORY VIEW */
          <div className="mx-auto max-w-lg space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">Start a Utilization Study</CardTitle>
                <CardDescription>
                  Tap once to record each stop time, pick a reason, and export a
                  full Excel summary at the end.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleStartStudy} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="study-name">Study Name</Label>
                    <Input
                      id="study-name"
                      placeholder="e.g., Line 3 Packaging — Shift A"
                      value={studyName}
                      onChange={(e) => setStudyName(e.target.value)}
                      className="h-11"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="study-area">Area / Equipment</Label>
                      <Input
                        id="study-area"
                        placeholder="e.g., Cell 2 / Press 4"
                        value={studyArea}
                        onChange={(e) => setStudyArea(e.target.value)}
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="study-observer">Observer</Label>
                      <Input
                        id="study-observer"
                        placeholder="Your name (optional)"
                        value={studyObserver}
                        onChange={(e) => setStudyObserver(e.target.value)}
                        className="h-11"
                      />
                    </div>
                  </div>
                  <Separator className="my-2" />

                  {/* Pre-study Reasons / Values Setup */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <Label className="text-sm font-semibold">
                          Stop Reasons / Values ({reasons.length})
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Add, remove, or customize the reasons you will select
                          during the study.
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {reasons.length > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleClearReasons}
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                          >
                            Clear all
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleResetReasons}
                          className="h-8 px-2 text-xs gap-1"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Defaults
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        placeholder="Add reason or task (e.g., Tool Change)"
                        value={newReasonLabel}
                        onChange={(e) => setNewReasonLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addReasonFromInput();
                          }
                        }}
                        className="h-10 flex-1"
                      />
                      <Select
                        value={newReasonCategory}
                        onValueChange={(val) =>
                          setNewReasonCategory(val as ReasonCategory)
                        }
                      >
                        <SelectTrigger className="h-10 sm:w-44">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="working">Working Codes</SelectItem>
                          <SelectItem value="idle">Idle Codes</SelectItem>
                          <SelectItem value="unplanned">
                            Unplanned Downtime
                          </SelectItem>
                          <SelectItem value="planned">
                            Planned Downtime
                          </SelectItem>
                          <SelectItem value="delay">Wait / Delay</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={addReasonFromInput}
                        disabled={!newReasonLabel.trim()}
                        className="h-10 gap-1.5"
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </Button>
                    </div>

                    {reasons.length === 0 ? (
                      <div className="rounded-lg border border-dashed py-4 text-center text-xs text-muted-foreground">
                        Add at least one reason above (or tap{" "}
                        <span className="font-medium text-foreground">
                          Defaults
                        </span>
                        ) to start your study.
                      </div>
                    ) : (
                      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {reasons.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: r.color }}
                              />
                              <span className="truncate text-sm font-medium">
                                {r.label}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[10px] font-normal"
                              >
                                {CATEGORY_LABELS[r.category]}
                              </Badge>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteReason(r.id)}
                              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                              title={`Remove ${r.label}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    disabled={reasons.length === 0}
                    className="h-12 w-full text-base font-semibold gap-2"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Study
                  </Button>
                </form>
              </CardContent>
            </Card>

            {history.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                    <History className="h-4 w-4" />
                    Past Studies ({history.length})
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {history.map((item) => {
                    const itemStats = computeStudyStats(
                      item,
                      item.endedAt ?? Date.now(),
                      reasons
                    );
                    return (
                      <Card key={item.id} className="shadow-xs">
                        <CardContent className="flex items-center justify-between gap-3 p-4">
                          <button
                            type="button"
                            onClick={() => setActiveStudy(item)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate font-medium">
                              {item.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              <span>{formatDateTime(item.startedAt)}</span>
                              <span>·</span>
                              <span>
                                {itemStats.utilizationPct.toFixed(1)}% util
                              </span>
                              <span>·</span>
                              <span>{itemStats.stopCount} stops</span>
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => exportStudyToExcel(item, reasons)}
                              title="Export to Excel"
                            >
                              <Download className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteHistoryStudy(item.id)}
                              title="Delete study"
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ACTIVE OR COMPLETED STUDY VIEW */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* LEFT / PRIMARY COLUMN: TIMER & STOP TRIGGER */}
            <div className="space-y-4 lg:col-span-5">
              <Card
                className={
                  pendingEvent
                    ? "border-amber-500/60 shadow-sm ring-1 ring-amber-500/20"
                    : "shadow-sm"
                }
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {activeStudy.name}
                      </CardTitle>
                      {(activeStudy.area || activeStudy.observer) && (
                        <CardDescription className="truncate text-xs">
                          {[activeStudy.area, activeStudy.observer]
                            .filter(Boolean)
                            .join(" · ")}
                        </CardDescription>
                      )}
                    </div>
                    {activeStudy.status === "completed" ? (
                      <Badge variant="secondary">Completed</Badge>
                    ) : (
                      <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                        RUNNING
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Live Total Clock + KPI strip */}
                  <div className="rounded-xl bg-muted/60 p-4 text-center">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Total Study Time
                    </div>
                    <div className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums">
                      {formatDuration(stats?.totalStudyMs ?? 0)}
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-center">
                      <div>
                        <div className="text-[11px] text-muted-foreground">
                          Current Cycle
                        </div>
                        <div className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatShortDuration(currentIntervalMs)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">
                          Recorded
                        </div>
                        <div className="font-mono text-sm font-semibold">
                          {formatShortDuration(stats?.totalStopMs ?? 0)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-muted-foreground">
                          Stops
                        </div>
                        <div className="font-mono text-sm font-semibold">
                          {stats?.stopCount ?? 0}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Primary Action Area — Continuous Mode */}
                  {activeStudy.status === "running" && (
                    <div className="space-y-3">
                      <Button
                        type="button"
                        onClick={handleTriggerStop}
                        className="h-24 w-full rounded-2xl bg-rose-600 text-xl font-bold text-white shadow-md transition-transform active:scale-[0.98] hover:bg-rose-700"
                      >
                        <PauseCircle className="mr-2.5 h-7 w-7" />
                        TRIGGER STOP
                      </Button>

                      {/* Inline Reason Picker for the just-recorded stop */}
                      {pendingEvent && (
                        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-800/60 dark:bg-amber-950/30">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                                Select reason for Stop #{pendingEvent.sequence}
                              </div>
                              <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                                {formatClockTime(pendingEvent.startedAt)} →{" "}
                                {formatClockTime(pendingEvent.endedAt)} (
                                {formatShortDuration(pendingEvent.durationMs)})
                              </div>
                            </div>
                            <Badge variant="outline" className="text-[10px]">
                              Next cycle running
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {reasons.map((reason) => (
                              <button
                                key={reason.id}
                                type="button"
                                onClick={() =>
                                  handleAssignPendingReason(reason.id)
                                }
                                className="flex min-h-[48px] items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left text-sm font-medium transition-all active:scale-[0.98] hover:bg-muted/60"
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: reason.color }}
                                />
                                <span className="line-clamp-2 leading-tight">
                                  {reason.label}
                                </span>
                              </button>
                            ))}
                          </div>

                          <Input
                            placeholder="Optional note before tapping a reason..."
                            value={pendingNote}
                            onChange={(e) => setPendingNote(e.target.value)}
                            className="h-9 bg-background text-xs"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-muted-foreground">
                          Started {formatClockTime(activeStudy.startedAt)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmEndOpen(true)}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          <Square className="mr-1.5 h-3 w-3 fill-current" />
                          End Study
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Completed Study Actions */}
                  {activeStudy.status === "completed" && (
                    <div className="space-y-2.5">
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => exportStudyToExcel(activeStudy, reasons)}
                        className="h-12 w-full gap-2 text-base font-semibold"
                      >
                        <Download className="h-4 w-4" />
                        Export to Excel (.xlsx)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setActiveStudy(null)}
                        className="w-full"
                      >
                        Back to Studies
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* RIGHT / SECONDARY COLUMN: SUMMARY, LOG, REASONS */}
            <div className="lg:col-span-7">
              <Tabs defaultValue="summary" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="summary" className="gap-1.5">
                    <ListChecks className="h-3.5 w-3.5" />
                    Summary
                  </TabsTrigger>
                  <TabsTrigger value="log" className="gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Log ({activeStudy.events.length})
                  </TabsTrigger>
                  <TabsTrigger value="reasons" className="gap-1.5">
                    <Settings2 className="h-3.5 w-3.5" />
                    Reasons
                  </TabsTrigger>
                </TabsList>

                {/* SUMMARY TAB */}
                <TabsContent value="summary" className="mt-4 space-y-4">
                  <Card className="shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-base">
                            Task / Reason Summary
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Breakdown of recorded stops by reason
                          </CardDescription>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            exportStudyToExcel(activeStudy, reasons)
                          }
                          className="gap-1.5"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Export .xlsx
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Utilization visual bar */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Running: {(stats?.utilizationPct ?? 100).toFixed(1)}%
                          </span>
                          <span className="text-rose-600 dark:text-rose-400">
                            Stopped:{" "}
                            {(100 - (stats?.utilizationPct ?? 100)).toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex h-3 w-full overflow-hidden rounded-full bg-rose-500/80">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-300"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(0, stats?.utilizationPct ?? 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <Separator />

                      {stats && stats.reasonSummaries.length > 0 ? (
                        <div className="space-y-3">
                          {stats.reasonSummaries.map((row) => (
                            <div
                              key={row.reasonId}
                              className="rounded-xl border bg-background p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className="h-3 w-3 shrink-0 rounded-full"
                                    style={{ backgroundColor: row.color }}
                                  />
                                  <span className="truncate font-medium text-sm">
                                    {row.reasonLabel}
                                  </span>
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px] font-normal"
                                  >
                                    {row.count}{" "}
                                    {row.count === 1 ? "stop" : "stops"}
                                  </Badge>
                                </div>
                                <span className="font-mono text-sm font-semibold tabular-nums">
                                  {formatDuration(row.totalMs)}
                                </span>
                              </div>

                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, row.pctOfStopTime)}%`,
                                    backgroundColor: row.color,
                                  }}
                                />
                              </div>

                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                                <span>
                                  Avg: {formatShortDuration(row.avgMs)}
                                </span>
                                <span>
                                  {row.pctOfStopTime.toFixed(1)}% of stop time ·{" "}
                                  {row.pctOfStudyTime.toFixed(1)}% of study
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
                          No stops recorded yet. Tap{" "}
                          <span className="font-semibold text-foreground">
                            TRIGGER STOP
                          </span>{" "}
                          whenever a stop occurs.
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* STOP LOG TAB */}
                <TabsContent value="log" className="mt-4">
                  <Card className="shadow-xs">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">Stop Event Log</CardTitle>
                      <CardDescription className="text-xs">
                        Tap any entry to edit its reason or note
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {activeStudy.events.length === 0 ? (
                        <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
                          No completed stops logged yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {[...activeStudy.events].reverse().map((evt) => {
                            const color =
                              reasons.find((r) => r.id === evt.reasonId)
                                ?.color ?? "#71717a";
                            return (
                              <div
                                key={evt.id}
                                className="flex items-start justify-between gap-3 rounded-xl border bg-background p-3"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditEvent(evt)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs text-muted-foreground">
                                      #{evt.sequence}
                                    </span>
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: color }}
                                    />
                                    <span className="truncate text-sm font-medium">
                                      {evt.reasonLabel}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                    <span>
                                      {formatClockTime(evt.startedAt)} →{" "}
                                      {formatClockTime(evt.endedAt)}
                                    </span>
                                    <span>·</span>
                                    <span className="font-mono font-medium text-foreground">
                                      {formatShortDuration(evt.durationMs)}
                                    </span>
                                  </div>
                                  {evt.note && (
                                    <p className="mt-1 text-xs text-muted-foreground italic">
                                      “{evt.note}”
                                    </p>
                                  )}
                                </button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDeleteEvent(evt.id)}
                                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                                  title="Delete stop entry"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* REASONS MANAGEMENT TAB */}
                <TabsContent value="reasons" className="mt-4">
                  <Card className="shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-base">
                            Stop Reasons
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Customize the reasons shown when you trigger a stop
                          </CardDescription>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleResetReasons}
                          className="gap-1.5 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <form
                        onSubmit={handleAddReason}
                        className="flex flex-col gap-2 sm:flex-row"
                      >
                        <Input
                          placeholder="New reason (e.g., Tool Change)"
                          value={newReasonLabel}
                          onChange={(e) => setNewReasonLabel(e.target.value)}
                          className="h-10 flex-1"
                        />
                        <Select
                          value={newReasonCategory}
                          onValueChange={(val) =>
                            setNewReasonCategory(val as ReasonCategory)
                          }
                        >
                          <SelectTrigger className="h-10 sm:w-44">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="working">Working Codes</SelectItem>
                            <SelectItem value="idle">Idle Codes</SelectItem>
                            <SelectItem value="unplanned">
                              Unplanned Downtime
                            </SelectItem>
                            <SelectItem value="planned">
                              Planned Downtime
                            </SelectItem>
                            <SelectItem value="delay">Wait / Delay</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button type="submit" className="h-10 gap-1.5">
                          <Plus className="h-4 w-4" />
                          Add
                        </Button>
                      </form>

                      <div className="space-y-2">
                        {reasons.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="h-3 w-3 shrink-0 rounded-full"
                                style={{ backgroundColor: r.color }}
                              />
                              <span className="truncate text-sm font-medium">
                                {r.label}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[10px] font-normal"
                              >
                                {CATEGORY_LABELS[r.category]}
                              </Badge>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={reasons.length <= 1}
                              onClick={() => handleDeleteReason(r.id)}
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        )}
      </main>

      {/* Edit Event Dialog */}
      <Dialog
        open={Boolean(editingEvent)}
        onOpenChange={(open) => {
          if (!open) setEditingEvent(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Stop #{editingEvent?.sequence}</DialogTitle>
            <DialogDescription>
              Update the reason or note for this recorded stop.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Select
                value={editReasonId}
                onValueChange={(val) => {
                  if (val) setEditReasonId(val);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reasons.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-note">Note</Label>
              <Input
                id="edit-note"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="Optional note..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingEvent(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEditEvent}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* End Study Confirmation Dialog */}
      <Dialog open={confirmEndOpen} onOpenChange={setConfirmEndOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End Utilization Study?</DialogTitle>
            <DialogDescription>
              This will finalize the study timer and save it to your study
              history. You can export the Excel report right away or anytime
              later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmEndOpen(false)}>
              Keep Running
            </Button>
            <Button onClick={handleEndStudy}>End Study</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
