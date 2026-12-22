"use client";

import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSupabaseClient, isSyncConfigured } from "@/lib/supabase";

export type SyncState = "idle" | "syncing" | "synced" | "error";

interface CloudSyncControlProps {
  user: User | null;
  syncState: SyncState;
  syncError: string | null;
  onSyncNow: () => void;
}

export function CloudSyncControl({
  user,
  syncState,
  syncError,
  onSyncNow,
}: CloudSyncControlProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;

    setAuthLoading(true);
    setAuthError(null);
    setAuthMessage(null);

    try {
      if (mode === "signin") {
        const { error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setOpen(false);
        setPassword("");
      } else {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.session) {
          setOpen(false);
          setPassword("");
        } else {
          setAuthMessage(
            "Check your email to confirm your account, then sign in."
          );
        }
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setOpen(false);
  }

  const label = !isSyncConfigured
    ? "Local"
    : !user
      ? "Sync"
      : syncState === "syncing"
        ? "Syncing"
        : syncState === "error"
          ? "Sync Error"
          : "Synced";

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={user ? "secondary" : "outline"}
        onClick={() => {
          setAuthError(null);
          setAuthMessage(null);
          setOpen(true);
        }}
        className="gap-1.5"
        title={
          user
            ? `Signed in as ${user.email}`
            : isSyncConfigured
              ? "Sign in to sync studies between phone and computer"
              : "Cloud sync not configured yet"
        }
      >
        {!isSyncConfigured ? (
          <CloudOff className="h-3.5 w-3.5 text-muted-foreground" />
        ) : syncState === "syncing" ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Cloud
            className={`h-3.5 w-3.5 ${
              user ? "text-emerald-600 dark:text-emerald-400" : ""
            }`}
          />
        )}
        <span className="hidden sm:inline">{label}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {!isSyncConfigured ? (
            <>
              <DialogHeader>
                <DialogTitle>Cloud Sync Not Configured</DialogTitle>
                <DialogDescription>
                  Studies are currently saved on this device only. To sync
                  automatically between your phone and computer, add your
                  Supabase project URL and anon key to GitHub Actions secrets (
                  <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) and run{" "}
                  <code>supabase/schema.sql</code> in Supabase.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button onClick={() => setOpen(false)}>Close</Button>
              </DialogFooter>
            </>
          ) : user ? (
            <>
              <DialogHeader>
                <DialogTitle>Cloud Sync Active</DialogTitle>
                <DialogDescription>
                  Signed in as <strong>{user.email}</strong>. Studies recorded
                  on your phone sync automatically to your computer when online.
                </DialogDescription>
              </DialogHeader>
              {syncError && (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {syncError}
                </p>
              )}
              <DialogFooter className="flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onSyncNow}
                  disabled={syncState === "syncing"}
                  className="gap-1.5"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${
                      syncState === "syncing" ? "animate-spin" : ""
                    }`}
                  />
                  Sync Now
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleSignOut}
                  className="gap-1.5"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>
                  {mode === "signin"
                    ? "Sign In to Sync Studies"
                    : "Create Sync Account"}
                </DialogTitle>
                <DialogDescription>
                  Sign in with the same account on your phone and computer to
                  sync all studies and export Excel reports from your computer.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleAuthSubmit} className="space-y-4 py-1">
                <div className="space-y-1.5">
                  <Label htmlFor="sync-email">Email</Label>
                  <Input
                    id="sync-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sync-password">Password</Label>
                  <Input
                    id="sync-password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                {authError && (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {authError}
                  </p>
                )}
                {authMessage && (
                  <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                    {authMessage}
                  </p>
                )}
                <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMode(mode === "signin" ? "signup" : "signin");
                      setAuthError(null);
                      setAuthMessage(null);
                    }}
                  >
                    {mode === "signin"
                      ? "Need an account? Sign up"
                      : "Already have an account? Sign in"}
                  </Button>
                  <Button type="submit" disabled={authLoading}>
                    {authLoading
                      ? "Please wait..."
                      : mode === "signin"
                        ? "Sign In"
                        : "Create Account"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
