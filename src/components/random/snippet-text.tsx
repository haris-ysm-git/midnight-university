"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { phraseBreaks, type PoolSnippet } from "@/lib/random-types";

function wordEnds(text: string): number[] {
  if (typeof Intl === "undefined" || !("Segmenter" in Intl)) return [...text].map((_, i) => i + 1);
  const seg = new Intl.Segmenter("th", { granularity: "word" });
  return Array.from(seg.segment(text), (s) => s.index + s.segment.length);
}

/** Between two Thai words, never before a vowel, tone mark, ๆ or ฯ. */
const joinsThai = (text: string, at: number) =>
  /[\u0e00-\u0e7f]/.test(text[at - 1] ?? "") && /[\u0e01-\u0e2e\u0e40-\u0e44]/.test(text[at] ?? "");

/**
 * Shows as much of a passage as really fits, measured in the browser with the
 * real fonts, and stops at a phrase break when one is close enough.
 */
export function SnippetText({ snippet, keywordTitle }: { snippet: PoolSnippet; keywordTitle?: string }) {
  const { text, lead, keyword } = snippet;
  const box = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLParagraphElement>(null);
  const [end, setEnd] = useState(0);
  // Browsers can misread Thai around a name ("ขอ|งมาร์กซ์"), so the edges of the
  // keyword are marked as word breaks, in the ruler and in the shown text alike.
  const edges = useMemo(
    () => (keyword ? [keyword.start, keyword.end].filter((at) => joinsThai(text, at)) : []),
    [text, keyword],
  );
  // Short names stay on one line; long ones may still wrap in a narrow tile.
  const whole = keyword && keyword.end - keyword.start <= 12 ? "whitespace-nowrap" : "";
  const ends = useMemo(() => {
    const cuts = [0, ...edges, text.length];
    return cuts.slice(1).flatMap((to, i) => wordEnds(text.slice(cuts[i], to)).map((n) => n + cuts[i]));
  }, [text, edges]);
  const breaks = useMemo(() => phraseBreaks(text), [text]);
  const open = lead ? "…" : "";

  const fitRef = useRef(() => {});
  useLayoutEffect(() => {
    fitRef.current = () => {
      const el = ruler.current;
      const host = box.current;
      if (!el || !host || host.clientHeight === 0) return;
      const fits = (n: number) => {
        const shown = text.slice(0, n).trimEnd();
        const tail = n < text.length ? "…" : "";
        if (keyword && keyword.end <= shown.length) {
          // Same structure as the visible paragraph below, so lines break alike.
          const link = document.createElement("span");
          link.className = whole;
          link.textContent = shown.slice(keyword.start, keyword.end);
          const wbr = (at: number) =>
            edges.includes(at) && at < shown.length ? [document.createElement("wbr")] : [];
          el.replaceChildren(
            open + shown.slice(0, keyword.start), ...wbr(keyword.start),
            link, ...wbr(keyword.end), shown.slice(keyword.end) + tail,
          );
        } else {
          el.textContent = open + shown + tail;
        }
        return el.offsetHeight <= host.clientHeight;
      };
      let best = 0;
      if (fits(text.length)) {
        best = text.length;
      } else {
        let lo = 0;
        let hi = ends.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (fits(ends[mid])) {
            best = ends[mid];
            lo = mid + 1;
          } else hi = mid - 1;
        }
        const floor = Math.max(best * 0.65, keyword && keyword.end <= best ? keyword.end : 0);
        const phrase = breaks.filter((b) => b <= best && b >= floor).at(-1);
        if (phrase) best = phrase;
        else if (keyword && best > keyword.start && best < keyword.end) best = keyword.start;
      }
      el.textContent = "";
      setEnd(best);
    };
    fitRef.current();
  }, [text, open, ends, edges, whole, breaks, keyword]);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    const ro = new ResizeObserver(() => fitRef.current());
    ro.observe(host);
    // Thai web fonts often arrive after first paint and change every line.
    const refit = () => fitRef.current();
    document.fonts?.ready.then(refit);
    document.fonts?.addEventListener("loadingdone", refit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", refit);
    };
  }, []);

  const shown = text.slice(0, end).trimEnd();
  const linked = keyword && keyword.end <= shown.length ? keyword : null;

  return (
    <div ref={box} className="relative flex-1 min-h-0 overflow-hidden" lang="th">
      <p ref={ruler} aria-hidden="true" className="absolute inset-x-0 top-0 invisible" />
      <p>
        {open}
        {linked ? (
          <>
            {shown.slice(0, linked.start)}
            {edges.includes(linked.start) && <wbr />}
            <Link
              href={`/keyword/${encodeURIComponent(linked.slug)}`}
              data-keyword={linked.slug}
              aria-label={keywordTitle ? `${shown.slice(linked.start, linked.end)} (${keywordTitle})` : undefined}
              className={`keyword-link relative z-20 ${whole}`}
            >
              {shown.slice(linked.start, linked.end)}
            </Link>
            {edges.includes(linked.end) && linked.end < shown.length && <wbr />}
            {shown.slice(linked.end)}
          </>
        ) : (
          shown
        )}
        {end < text.length && "…"}
      </p>
    </div>
  );
}
