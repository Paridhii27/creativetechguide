"use client";
import { useEffect, useState } from "react";

type Tone = { dark: boolean; light: boolean };
const PLAIN: Tone = { dark: false, light: false };

/** One question per picture, shared by every place it appears. */
const answers = new Map<string, Promise<Tone>>();
function ask(src: string): Promise<Tone> {
  let answer = answers.get(src);
  if (!answer) {
    // `v` changes when the answers do, so answers cached by the browser aren't reused.
    answer = fetch(`/api/logo-tone?v=3&url=${encodeURIComponent(src)}`)
      .then(async (res) => {
        if (!res.ok) return PLAIN;
        const body = await res.json();
        return { dark: body.dark === true, light: body.light === true };
      })
      .catch(() => {
        answers.delete(src);
        return PLAIN;
      });
    answers.set(src, answer);
  }
  return answer;
}

/** Whether a see-through picture is too `dark` to read on black, or too `light` to read on white. */
export function useLogoTone(src: string | null): Tone {
  const [tones, setTones] = useState<Record<string, Tone>>({});
  // Only web addresses: pictures served by this site (relative paths) are our own and left as they are.
  const remote = src && /^https?:\/\//i.test(src) ? src : null;
  useEffect(() => {
    if (!remote) return;
    let current = true;
    ask(remote).then((tone) => current && setTones((t) => ({ ...t, [remote]: tone })));
    return () => {
      current = false;
    };
  }, [remote]);
  return (src && tones[src]) || PLAIN;
}
