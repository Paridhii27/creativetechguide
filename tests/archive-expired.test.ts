import { describe, expect, it } from "vitest";
import { planExpiry, reseedStatus, today, type ExpiryCandidate } from "@/lib/archive-expired";

const ON = "2026-12-02";
const entry = (over: Partial<ExpiryCandidate>): ExpiryCandidate => ({
  id: "1",
  type: "opportunity",
  title: "Call",
  url: "https://example.org/call",
  status: "approved",
  needs_next_cycle: false,
  data: {},
  updated_at: "2026-11-01T00:00:00Z",
  ...over,
});
const programme = (dates: (string | null)[], over: Partial<ExpiryCandidate> = {}) =>
  entry({ type: "program", data: { degree_name: "MA", application_deadlines: dates.map((date, i) => ({ round: `Round ${i + 1}`, date, source_text: "x" })) }, ...over });
const plan = (e: ExpiryCandidate) => planExpiry([e], ON).changes;

describe("today", () => {
  it("waits until a date is over in every time zone", () => {
    expect(today(new Date("2026-12-02T11:59:00Z"))).toBe("2026-12-01");
    expect(today(new Date("2026-12-02T12:00:00Z"))).toBe("2026-12-02");
  });
});

describe("open calls and jobs", () => {
  it("archives a call whose deadline has passed", () => {
    expect(plan(entry({ data: { deadline: "2026-11-30" } }))).toMatchObject([{ kind: "archive", date: "2026-11-30" }]);
  });
  it("archives a job past closes_at", () => {
    expect(plan(entry({ type: "job", data: { closes_at: "2026-12-01" } }))).toMatchObject([{ kind: "archive" }]);
  });
  it.each([
    ["on the deadline day", { deadline: ON }],
    ["before it", { deadline: "2027-01-15" }],
    ["with no deadline", {}],
    ["with an empty deadline", { deadline: "" }],
  ])("keeps a call %s", (_, data) => {
    expect(plan(entry({ data }))).toEqual([]);
  });
  it("reads each type's own date field only", () => {
    expect(plan(entry({ type: "job", data: { deadline: "2026-01-01" } }))).toEqual([]);
    expect(plan(entry({ data: { closes_at: "2026-01-01" } }))).toEqual([]);
  });
  it("leaves other types and unapproved entries alone", () => {
    expect(plan(entry({ type: "resource", data: { deadline: "2026-01-01" } }))).toEqual([]);
    for (const status of ["draft", "pending_review", "rejected", "archived"] as const) expect(plan(entry({ status, data: { deadline: "2026-01-01" } }))).toEqual([]);
  });
  it.each(["30 November 2026", "2026-11", "2026-02-30", "2026-13-01"])("reports %s instead of guessing", (deadline) => {
    const p = planExpiry([entry({ data: { deadline } })], ON);
    expect(p.changes).toEqual([]);
    expect(p.unreadable).toMatchObject([{ value: deadline }]);
  });
});

describe("events", () => {
  const event = (data: Record<string, unknown>) => plan(entry({ type: "event", data }));
  it("archives an event once its end date has passed", () => {
    expect(event({ start_date: "2026-11-01", end_date: "2026-12-01" })).toMatchObject([{ kind: "archive", date: "2026-12-01" }]);
  });
  it("archives a one-off with only a start date once that day has passed", () => {
    expect(event({ event_kind: "meetup", start_date: "2026-11-01" })).toMatchObject([{ kind: "archive" }]);
  });
  it.each([
    ["still running", { start_date: "2026-11-01", end_date: ON }],
    ["not started", { start_date: "2027-01-01" }],
    ["an exhibition with no end date", { event_kind: "exhibition", start_date: "2024-02-09" }],
    ["undated", { event_kind: "festival" }],
  ])("keeps an event that is %s", (_, data) => {
    expect(event(data)).toEqual([]);
  });
});

describe("programmes", () => {
  it("marks a passed round and does not flag while another is ahead", () => {
    const [c] = plan(programme(["2026-11-01", "2027-02-01"]));
    expect(c).toMatchObject({ kind: "programme", needsNextCycle: false, newlyPassed: ["Round 1 2026-11-01"] });
    expect(c.kind === "programme" && c.data).toEqual({
      degree_name: "MA",
      application_deadlines: [
        { round: "Round 1", date: "2026-11-01", source_text: "x", passed: true },
        { round: "Round 2", date: "2027-02-01", source_text: "x" },
      ],
    });
  });
  it("flags for the next cycle once every dated round has passed, never archives", () => {
    expect(plan(programme(["2026-10-01", "2026-11-01"]))).toMatchObject([{ kind: "programme", needsNextCycle: true }]);
  });
  it("changes nothing on a second run", () => {
    const [c] = plan(programme(["2026-11-01"]));
    if (c.kind !== "programme") throw new Error("expected a programme change");
    expect(plan({ ...c.entry, data: c.data, needs_next_cycle: c.needsNextCycle })).toEqual([]);
  });
  it("clears the flag and the mark when new dates arrive", () => {
    expect(plan(programme(["2027-03-01"], { needs_next_cycle: true }))).toMatchObject([{ needsNextCycle: false }]);
    const moved = entry({ type: "program", needs_next_cycle: true, data: { application_deadlines: [{ date: "2027-03-01", passed: true }] } });
    expect(plan(moved)).toMatchObject([{ needsNextCycle: false, data: { application_deadlines: [{ date: "2027-03-01" }] } }]);
  });
  it("leaves programmes without dates alone", () => {
    expect(plan(programme([]))).toEqual([]);
    expect(plan(programme([null], { needs_next_cycle: true }))).toEqual([]);
    expect(plan(entry({ type: "program" }))).toEqual([]);
  });
});

describe("re-seeding", () => {
  const archived = { type: "opportunity" as const, status: "archived" as const, data: { deadline: "2026-11-30" } };
  it("does not revive an expired entry", () => {
    expect(reseedStatus(archived, { deadline: "2026-11-30" }, ON)).toBeNull();
    expect(reseedStatus(archived, { deadline: null }, ON)).toBeNull();
  });
  it("revives it when the CSV has a date that is still ahead", () => {
    expect(reseedStatus(archived, { deadline: "2027-11-30" }, ON)).toBe("approved");
    expect(reseedStatus({ type: "job", status: "archived", data: { closes_at: "2026-11-01" } }, { closes_at: ON }, ON)).toBe("approved");
  });
  it("leaves entries archived by hand or rejected as they are", () => {
    expect(reseedStatus({ ...archived, data: {} }, { deadline: "2027-11-30" }, ON)).toBeNull();
    expect(reseedStatus({ ...archived, data: { deadline: "2027-01-01" } }, { deadline: "2027-11-30" }, ON)).toBeNull();
    expect(reseedStatus({ ...archived, status: "rejected" }, { deadline: "2027-11-30" }, ON)).toBeNull();
  });
});
