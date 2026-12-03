"use client";
import { Analytics } from "@vercel/analytics/next";
import { useEffect } from "react";

/** Vercel's own name for the opt-out flag. */
const OPT_OUT = "va-disable";

/**
 * Vercel Web Analytics, leaving out the admin's own visits. Signing in as admin marks this browser, and the mark
 * stays after signing out (until site data is cleared). Delete `va-disable` from localStorage to be counted again.
 */
export default function SiteAnalytics({ admin }: { admin: boolean }) {
  useEffect(() => {
    if (!admin) return;
    try {
      localStorage.setItem(OPT_OUT, "1");
    } catch {
      /* storage blocked: signed-in visits are still left out below */
    }
  }, [admin]);

  return (
    <Analytics
      beforeSend={(event) => {
        // `admin` is checked as well: the first page view can be sent before the mark is saved.
        if (admin) return null;
        try {
          return localStorage.getItem(OPT_OUT) ? null : event;
        } catch {
          return event;
        }
      }}
    />
  );
}
