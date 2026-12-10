/**
 * Archive open calls and jobs past their deadline and events that are over; mark passed programme rounds (see lib/archive-expired.ts).
 *   npm run archive-expired               dry run: list what would change, write nothing
 *   npm run archive-expired -- --apply    make the changes
 * Run daily by .github/workflows/archive-expired.yml.
 */
import { config } from "dotenv";
import { planExpiry, today, type ExpiryChange } from "../lib/archive-expired";
import { applyExpiryChange, listExpiryCandidates } from "../lib/db/archive";
import { createAdminClient } from "../lib/supabase/admin";

config({ path: ".env.local", quiet: true });

function describe(c: ExpiryChange): string {
  const where = c.entry.url ? `  ${c.entry.url}` : "";
  if (c.kind === "archive") return `archive    ${c.date}  ${(c.entry.type === "opportunity" ? "open call" : c.entry.type).padEnd(9)}  ${c.entry.title}${where}`;
  const what = [
    c.newlyPassed.length ? `mark passed: ${c.newlyPassed.join(", ")}` : null,
    c.needsNextCycle !== c.entry.needs_next_cycle ? (c.needsNextCycle ? "flag for next cycle's dates" : "clear next-cycle flag") : null,
  ].filter(Boolean);
  return `programme  ${c.entry.title}: ${what.join("; ") || "remove outdated passed mark"}${where}`;
}

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== "--apply");
  if (unknown.length) throw new Error(`unknown argument: ${unknown.join(" ")} (the only option is --apply)`);
  const apply = args.includes("--apply");

  const db = createAdminClient();
  const on = today();
  const entries = await listExpiryCandidates(db);
  const { changes, unreadable } = planExpiry(entries, on);
  changes.sort((a, b) => describe(a).localeCompare(describe(b)));

  console.log(`${apply ? "Applying" : "Dry run"}: dates before ${on} have passed. Checked ${entries.length} approved public entries.`);
  for (const u of unreadable) console.warn(`unreadable date "${u.value}" on ${u.entry.title} (${u.entry.id}); left alone`);

  let skipped = 0;
  for (const c of changes) {
    if (apply && !(await applyExpiryChange(db, c))) {
      skipped++;
      console.log(`skipped (changed while running)  ${c.entry.title}`);
    } else console.log(describe(c));
  }

  const archived = changes.filter((c) => c.kind === "archive").length;
  const summary = `${archived} to archive, ${changes.length - archived} programmes to update`;
  console.log(apply ? `done: ${summary}${skipped ? `, ${skipped} of them skipped` : ""}` : `${summary}. Nothing was written; add --apply to make these changes.`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
