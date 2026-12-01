import { existsSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { VIEW_MODE_SCRIPT, VIEW_MODES } from "@/lib/theme";

/** Runs the <head> script against a stand-in page. */
function run(saved: string | null, storageBlocked = false) {
  type Link = { id?: string; href?: string; getAttribute: () => string | undefined; remove: () => void };
  const head: Link[] = [];
  const dataset: Record<string, string> = {};
  let changed = () => {};
  runInNewContext(VIEW_MODE_SCRIPT, {
    document: {
      documentElement: { dataset },
      head: { appendChild: (l: Link) => head.push(l) },
      getElementById: (id: string) => head.find((l) => l.id === id),
      createElement: () => {
        const l: Link = { getAttribute: () => l.href, remove: () => void head.splice(head.indexOf(l), 1) };
        return l;
      },
    },
    localStorage: { getItem: () => { if (storageBlocked) throw new Error("blocked"); return saved; } },
    matchMedia: () => ({ matches: false }),
    MutationObserver: class { constructor(f: () => void) { changed = f; } observe() {} },
  });
  return { dataset, icons: () => head.map((l) => l.href), choose: (m: string) => { dataset.theme = m; changed(); } };
}

describe("view mode script", () => {
  it("shows the saved mode's tab icon and swaps it when the mode changes, keeping one link", () => {
    const page = run("night");
    expect(page.icons()).toEqual(["/icons/night.svg"]);
    page.choose("blueprint");
    expect(page.icons()).toEqual(["/icons/blueprint.svg"]);
  });
  it("still follows later changes when storage is blocked", () => {
    const page = run(null, true);
    expect(page.icons()).toEqual([]);
    page.choose("paper");
    expect(page.icons()).toEqual(["/icons/paper.svg"]);
  });
  it("has an icon file for every mode", () => {
    for (const m of VIEW_MODES) expect(existsSync(`public/icons/${m}.svg`)).toBe(true);
  });
});
