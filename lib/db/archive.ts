/**
 * Database side of scripts/archive-expired.ts. Takes the client as an argument (the script passes the
 * service-role one), so unlike the rest of lib/db it can run outside Next.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { EXPIRING_TYPES, type ExpiryCandidate, type ExpiryChange } from "../archive-expired";

const PAGE = 1000;

/** Every approved public open call, job, event and programme. Private entries are their owner's business. */
export async function listExpiryCandidates(db: SupabaseClient): Promise<ExpiryCandidate[]> {
  const all: ExpiryCandidate[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("entries")
      .select("id, type, title, url, status, needs_next_cycle, data, updated_at")
      .eq("visibility", "public")
      .eq("status", "approved")
      .in("type", [...EXPIRING_TYPES])
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`list entries: ${error.message}`);
    all.push(...(data as ExpiryCandidate[]));
    if (data.length < PAGE) return all;
  }
}

/** False when the entry changed since it was read, so nothing was written; the next run looks again. */
export async function applyExpiryChange(db: SupabaseClient, change: ExpiryChange): Promise<boolean> {
  const values = change.kind === "archive" ? { status: "archived" } : { data: change.data, needs_next_cycle: change.needsNextCycle };
  const { data, error } = await db.from("entries").update(values).eq("id", change.entry.id).eq("updated_at", change.entry.updated_at).select("id");
  if (error) throw new Error(`update "${change.entry.title}": ${error.message}`);
  return data.length > 0;
}
