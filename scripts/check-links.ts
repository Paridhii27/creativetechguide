/**
 * Visit every approved public entry's link and archive the ones that are gone (see lib/dead-links.ts).
 *   npm run check-links               dry run: list dead and unsure links, write nothing
 *   npm run check-links -- --apply    archive the dead ones and set last_verified_at on the working ones
 * Nothing is deleted: an archived entry can be approved again. At most one request a second per site.
 */
import { config } from "dotenv";
import { Resolver } from "node:dns/promises";
import { linkState, type LinkResult } from "../lib/dead-links";
import { createAdminClient } from "../lib/supabase/admin";

config({ path: ".env.local", quiet: true });

const AGENT = "Mozilla/5.0 (compatible; FieldGuideLinkCheck/1.0)";
const SITES_AT_ONCE = 12;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = { id: string; type: string; title: string; url: string; updated_at: string };

// This machine's DNS can fail for a domain that exists, so a "no such host" is confirmed with public resolvers.
const publicDns = new Resolver();
publicDns.setServers(["1.1.1.1", "8.8.8.8"]);
const missingEverywhere = (host: string) =>
  publicDns.resolve4(host).then(
    () => false,
    (e: { code?: string }) => e.code === "ENOTFOUND",
  );

async function visit(url: string): Promise<LinkResult> {
  try {
    const res = await fetch(url, { headers: { "user-agent": AGENT, accept: "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    await res.body?.cancel();
    return { status: res.status, finalUrl: res.url };
  } catch (e) {
    const err = e as { name?: string; cause?: { code?: string } };
    const code = err.cause?.code ?? err.name ?? "failed";
    if (code === "ENOTFOUND" && !(await missingEverywhere(new URL(url).hostname))) return { error: "LOCAL_DNS" };
    return { error: code };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== "--apply");
  if (unknown.length) throw new Error(`unknown argument: ${unknown.join(" ")} (the only option is --apply)`);
  const apply = args.includes("--apply");
  const db = createAdminClient();

  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("entries").select("id, type, title, url, updated_at").eq("visibility", "public").eq("status", "approved").not("url", "is", null).order("id").range(from, from + 999);
    if (error) throw new Error(`list entries: ${error.message}`);
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  // Without this, a machine that is offline would see every domain as missing.
  if ("error" in (await visit("https://example.com"))) throw new Error("no network: nothing checked");

  const sites = new Map<string, Row[]>();
  for (const r of rows) {
    const host = URL.canParse(r.url) ? new URL(r.url).hostname : r.url;
    sites.set(host, [...(sites.get(host) ?? []), r]);
  }
  const queue = [...sites.values()];
  const found: { row: Row; state: "ok" | "dead" | "unsure"; why: string }[] = [];
  await Promise.all(
    Array.from({ length: SITES_AT_ONCE }, async () => {
      for (let site = queue.pop(); site; site = queue.pop()) {
        for (const row of site) {
          let r = await visit(row.url);
          // A link is only dead if it says so twice.
          if (linkState(row.url, r) !== "ok") {
            await sleep(3000);
            r = await visit(row.url);
          }
          found.push({ row, state: linkState(row.url, r), why: "error" in r ? r.error : String(r.status) });
          await sleep(1000);
        }
      }
    }),
  );

  const of = (state: string) => found.filter((f) => f.state === state).sort((a, b) => a.row.title.localeCompare(b.row.title));
  for (const state of ["unsure", "dead"] as const) for (const f of of(state)) console.log(`${state.padEnd(7)} ${f.why.padEnd(10)} ${f.row.type.padEnd(12)} ${f.row.title}  ${f.row.url}  ${f.row.id}`);

  if (apply) {
    for (const f of of("dead")) {
      const { error } = await db.from("entries").update({ status: "archived" }).eq("id", f.row.id).eq("updated_at", f.row.updated_at);
      if (error) throw new Error(`archive "${f.row.title}": ${error.message}`);
    }
    const ids = of("ok").map((f) => f.row.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await db.from("entries").update({ last_verified_at: new Date().toISOString() }).in("id", ids.slice(i, i + 200));
      if (error) throw new Error(`mark verified: ${error.message}`);
    }
  }
  console.log(`checked ${found.length}: ${of("ok").length} work, ${of("dead").length} dead, ${of("unsure").length} unsure.${apply ? " Dead ones archived." : " Nothing was written; add --apply to archive the dead ones."}`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
