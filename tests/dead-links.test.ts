import { describe, expect, it } from "vitest";
import { linkState } from "@/lib/dead-links";

const at = (status: number, finalUrl = "https://example.org/x") => ({ status, finalUrl });

describe("linkState", () => {
  it("counts missing pages and domains as dead", () => {
    expect(linkState("https://example.org/x", at(404))).toBe("dead");
    expect(linkState("https://example.org/x", at(410))).toBe("dead");
    expect(linkState("https://gone.example/x", { error: "ENOTFOUND" })).toBe("dead");
  });
  it("is unsure about blocks, server errors and timeouts", () => {
    for (const s of [401, 403, 429, 500, 503]) expect(linkState("https://example.org/x", at(s))).toBe("unsure");
    for (const error of ["TimeoutError", "EAI_AGAIN", "CERT_HAS_EXPIRED"]) expect(linkState("https://example.org/x", { error })).toBe("unsure");
  });
  it("spots a closed Greenhouse posting", () => {
    expect(linkState("https://job-boards.greenhouse.io/co/jobs/1", at(200, "https://job-boards.greenhouse.io/co?error=true"))).toBe("dead");
    expect(linkState("https://job-boards.greenhouse.io/co/jobs/1", at(200, "https://job-boards.greenhouse.io/co/jobs/1"))).toBe("ok");
  });
});
