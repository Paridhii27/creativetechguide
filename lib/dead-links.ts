/**
 * Whether a link is gone for good. Pure: scripts/check-links.ts does the fetching.
 * Only clear answers count as dead. Timeouts, certificate trouble, server errors and bot blocks are
 * "unsure": plenty of working sites do those to an automated visitor.
 */
export type LinkResult = { status: number; finalUrl: string } | { error: string };
export type LinkState = "ok" | "dead" | "unsure";

export function linkState(url: string, r: LinkResult): LinkState {
  if ("error" in r) return r.error === "ENOTFOUND" ? "dead" : "unsure";
  if (r.status === 404 || r.status === 410) return "dead";
  if (r.status >= 400) return "unsure";
  // Greenhouse sends a closed job posting to the company's job list with ?error=true.
  if (/greenhouse\.io/.test(url) && /[?&]error=true/.test(r.finalUrl)) return "dead";
  return "ok";
}
