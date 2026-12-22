import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { StopReason, Study } from "@/types/study";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSyncConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSyncConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return cachedClient;
}

export async function fetchCloudStudies(userId: string): Promise<Study[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from("studies")
    .select("data")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => row.data as Study);
}

export async function upsertCloudStudy(
  userId: string,
  study: Study
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from("studies").upsert(
    {
      id: study.id,
      user_id: userId,
      data: study,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw error;
}

export async function deleteCloudStudy(
  userId: string,
  studyId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from("studies")
    .delete()
    .eq("id", studyId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchCloudReasons(
  userId: string
): Promise<StopReason[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from("user_reasons")
    .select("reasons")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return data ? (data.reasons as StopReason[]) : null;
}

export async function upsertCloudReasons(
  userId: string,
  reasons: StopReason[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from("user_reasons").upsert(
    {
      user_id: userId,
      reasons,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) throw error;
}
