/**
 * Which entries have expired, and what to change about them. Pure: reads and writes live in lib/db/archive.ts.
 *   open calls  archived once data.deadline has passed
 *   jobs        archived once data.closes_at has passed
 *   events      archived once data.end_date has passed (start_date for a one-off with no end date);
 *               an exhibition with no end date is still on, so it stays
 *   programmes  never archived: passed rounds get `passed: true`, and needs_next_cycle is set once no dated
 *               round is still ahead (and cleared again when new dates are added)
 */
import { isOpenEnded } from "./dates";
import type { EntryType, Status } from "./types";

export const EXPIRING_TYPES = ["opportunity", "job", "event", "program"] as const satisfies readonly EntryType[];

export interface ExpiryCandidate {
  id: string;
  type: EntryType;
  title: string;
  url: string | null;
  status: Status;
  needs_next_cycle: boolean;
  data: Record<string, unknown>;
  updated_at: string;
}

export type ExpiryChange =
  | { kind: "archive"; entry: ExpiryCandidate; date: string }
  | { kind: "programme"; entry: ExpiryCandidate; newlyPassed: string[]; needsNextCycle: boolean; data: Record<string, unknown> };

export interface ExpiryPlan {
  changes: ExpiryChange[];
  /** Dates that aren't real YYYY-MM-DD dates: left alone, for someone to fix. */
  unreadable: { entry: ExpiryCandidate; value: string }[];
}

/**
 * The latest calendar date that is over everywhere on Earth is the one before today at UTC−12. Deadlines are
 * stored without a time zone, so nothing is treated as passed while it could still be that day somewhere.
 */
export function today(now = new Date()): string {
  return new Date(now.getTime() - 12 * 3_600_000).toISOString().slice(0, 10);
}

function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The single date after which an open call, job or event is over; "" when it has none. */
function closingDate(type: EntryType, data: Record<string, unknown>): string {
  if (type === "opportunity") return text(data.deadline);
  if (type === "job") return text(data.closes_at);
  if (type === "event") return text(data.end_date) || (isOpenEnded(data) ? "" : text(data.start_date));
  return "";
}

type Round = Record<string, unknown>;
const rounds = (data: Record<string, unknown>): Round[] => (Array.isArray(data.application_deadlines) ? (data.application_deadlines as Round[]) : []);

/** The deadline day itself is not past. */
const isPast = (date: string, on: string) => isDate(date) && date < on;

export function planExpiry(entries: ExpiryCandidate[], on = today()): ExpiryPlan {
  const plan: ExpiryPlan = { changes: [], unreadable: [] };
  for (const entry of entries) {
    if (entry.status !== "approved") continue;
    if (entry.type === "opportunity" || entry.type === "job" || entry.type === "event") {
      const date = closingDate(entry.type, entry.data);
      if (date && !isDate(date)) plan.unreadable.push({ entry, value: date });
      else if (isPast(date, on)) plan.changes.push({ kind: "archive", entry, date });
    } else if (entry.type === "program") {
      const newlyPassed: string[] = [];
      let changed = false;
      let past = 0;
      let ahead = 0;
      const next = rounds(entry.data).map((r) => {
        const date = text(r?.date);
        if (date && !isDate(date)) plan.unreadable.push({ entry, value: date });
        if (!isDate(date)) return r;
        if (date < on) {
          past++;
          if (r.passed === true) return r;
          changed = true;
          newlyPassed.push(`${text(r.round) || "Round"} ${date}`);
          return { ...r, passed: true };
        }
        ahead++;
        if (!("passed" in r)) return r;
        // The date was moved forward after the round had been marked.
        changed = true;
        return Object.fromEntries(Object.entries(r).filter(([k]) => k !== "passed"));
      });
      // With no dated round at all there is nothing to judge, so the flag stays as it is.
      const needsNextCycle = ahead ? false : past ? true : entry.needs_next_cycle;
      if (changed || needsNextCycle !== entry.needs_next_cycle)
        plan.changes.push({ kind: "programme", entry, newlyPassed, needsNextCycle, data: changed ? { ...entry.data, application_deadlines: next } : entry.data });
    }
  }
  return plan;
}

/**
 * The status re-seeding should leave on an entry that already exists; null = don't touch it.
 * An entry that was archived or rejected stays that way, so `npm run seed` can't revive it. The one exception:
 * it had expired and the CSV now carries a date that is still ahead, i.e. a new cycle.
 */
export function reseedStatus(existing: { type: EntryType; status: Status; data: Record<string, unknown> }, incoming: Record<string, unknown>, on = today()): "approved" | null {
  if (existing.status !== "archived") return null;
  const before = closingDate(existing.type, existing.data);
  const after = closingDate(existing.type, incoming);
  return isPast(before, on) && isDate(after) && after >= on ? "approved" : null;
}
