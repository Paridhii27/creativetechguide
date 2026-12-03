"use client";
import { useState, useTransition } from "react";
import { reviewAction } from "@/app/actions/entries";
import UnreviewedLink from "./UnreviewedLink";
import { addressChecks } from "@/lib/link-checks";

interface Props {
  entryId: string;
  title: string;
  /** The entry's updated_at as shown in the queue: approval only goes through if it hasn't changed since. */
  updatedAt: string;
  links: { url: string; label: string }[];
}

/** Review queue row: where the entry points, and one button to approve and publish it without opening it. */
export default function QuickApprove({ entryId, title, updatedAt, links }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const approve = () => {
    // Skipping the entry page skips its link checks, so an address that looks wrong is asked about first.
    const doubts = links.flatMap(({ url, label }) => addressChecks(url).map((w) => `${label}: ${w.label} (${url})`));
    if (doubts.length && !confirm(`This entry's links have warning signs:\n\n${doubts.join("\n")}\n\nPublish it anyway?`)) return;
    start(async () => {
      setError(null);
      try {
        const err = await reviewAction(entryId, "approved", updatedAt);
        if (err) setError(err);
      } catch {
        setError("Couldn’t publish this. Check your connection and try again.");
      }
    });
  };

  return (
    <div className="mt-1 space-y-3">
      {links.map((l) => (
        <UnreviewedLink key={l.url} url={l.url} label={l.label} />
      ))}
      <button
        type="button"
        disabled={pending}
        aria-label={`Approve and publish ${title}`}
        // The next row moves up under the pointer once this one is published, so the second click of a double-click is ignored.
        onClick={(e) => e.detail <= 1 && approve()}
        className="text-label inline-flex items-center rounded-full border border-ink bg-ink px-3.5 py-1.5 text-bg transition-colors hover:bg-transparent hover:text-ink disabled:opacity-50 max-sm:min-h-10"
      >
        {pending ? "Publishing…" : <>Approve &amp; publish</>}
      </button>
      {error && <p role="alert" className="text-body-s text-accent-text">{error}</p>}
    </div>
  );
}
