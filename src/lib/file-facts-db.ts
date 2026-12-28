import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import type { DeclineCode } from "@/lib/file-facts";

/** The tables here are newer than the generated types, so they're read untyped. */
export const factsDb = () => getSupabase() as unknown as SupabaseClient | null;

/** The database hasn't had the file facts SQL yet: the function or table isn't there. */
export const notThere = (e: { code?: string } | null | undefined) =>
  !!e && ["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "");

/** Reason and stage in one step. "" when saved, else what went wrong. */
export async function declineFile(id: string, code: DeclineCode, note: string): Promise<string> {
  const db = factsDb();
  if (!db) return "Sign in again.";
  const { error } = await db.rpc("decline_file", {
    _application_id: id,
    _code: code,
    _note: note || null,
  });
  if (!error) return "";
  return error.code === "42501" ? "That file isn't one you can change." : error.message;
}
