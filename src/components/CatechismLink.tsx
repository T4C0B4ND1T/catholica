"use client";

import { useEffect, useState } from "react";
import type { CatechismParagraph } from "@/lib/sources/catechism";

/**
 * A Catechism paragraph shown in full: its verbatim text, quoted, with the paragraph number. The text comes saved with
 * the connection; for older connections saved without it, it loads from the Catechism source on first show.
 */
export function CatechismLink({ paragraph, text }: { paragraph: number; text?: string }) {
  const [loaded, setLoaded] = useState<{ text?: string; error?: boolean }>({});
  const shown = text ?? loaded.text;

  useEffect(() => {
    if (text) return;
    let live = true;
    fetch(`/api/catechism/${paragraph}`)
      .then((res) => (res.ok ? (res.json() as Promise<CatechismParagraph>) : Promise.reject(new Error())))
      .then((p) => live && setLoaded({ text: p.text }))
      .catch(() => live && setLoaded({ error: true }));
    return () => {
      live = false;
    };
  }, [paragraph, text]);

  return (
    <blockquote
      className="mt-2 border-l-2 border-accent pl-3 text-[length:calc(16px*var(--text-scale,1))] leading-[1.65]"
      data-testid="ccc-text"
    >
      {shown ? (
        <p>{shown}</p>
      ) : loaded.error ? (
        <p className="text-muted-foreground">Could not load the paragraph. Check your connection and try again.</p>
      ) : (
        <p className="text-muted-foreground">Loading…</p>
      )}
      <p className="mt-1 text-[0.875em] text-muted-foreground">
        <cite className="not-italic">Catechism of the Catholic Church, {paragraph}</cite>
      </p>
    </blockquote>
  );
}
