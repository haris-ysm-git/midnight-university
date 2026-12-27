"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Addresses to try in turn. The old server sometimes drops a request, so the
 * first one is tried twice; some files outlived their `_borders` folder in the
 * `images` folder beside it.
 */
function addresses(src: string): string[] {
  const list = [src, src];
  if (src.includes("/_borders/")) list.push(src.replace("/_borders/", "/images/"));
  return list;
}

type Status = "loading" | "ready" | "missing";

/**
 * A picture from the original site, dithered by the browser while it is drawn.
 *
 * The old site sends no CORS headers, so a canvas may not read its pixels. The
 * look is made with CSS layers instead (see `.pic-dither` in globals.css): nothing
 * is downloaded, converted or stored on our side.
 */
export function DitherImage({ src, alt = "" }: { src?: string; alt?: string }) {
  const img = useRef<HTMLImageElement>(null);
  const [status, setStatus] = useState<Status>(src ? "loading" : "missing");
  const [attempt, setAttempt] = useState(0);
  const tries = src ? addresses(src) : [];
  const [width, setWidth] = useState<number>();
  const [original, setOriginal] = useState(false);

  const ready = (el: HTMLImageElement) => {
    setWidth(el.naturalWidth);
    setStatus("ready");
  };

  const retry = useRef<number | undefined>(undefined);
  const last = tries.length - 1;
  const fail = () => {
    if (attempt >= last) return setStatus("missing");
    window.clearTimeout(retry.current);
    retry.current = window.setTimeout(() => setAttempt(attempt + 1), 800);
  };
  useEffect(() => () => window.clearTimeout(retry.current), []);

  useEffect(() => {
    // The picture may have loaded or failed before React attached its handlers.
    const el = img.current;
    if (!el?.complete || !el.getAttribute("src")) return;
    if (el.naturalWidth > 0) ready(el);
    else retry.current = window.setTimeout(() => (last > 0 ? setAttempt((n) => Math.max(n, 1)) : setStatus("missing")), 800);
  }, [last]);

  useEffect(() => {
    // Whole device pixels per dot, or the pattern turns uneven on scaled screens.
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      document.documentElement.style.setProperty("--dither-dot", `${Math.max(1, Math.round(dpr)) / dpr}px`);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  if (status === "missing") {
    return (
      <span className="pic-dither-missing" role="img" aria-label={alt || "ภาพประกอบต้นฉบับสูญหาย"}>
        <span className="pic-dither-missing-art" aria-hidden="true" />
        <span className="pic-dither-missing-text">
          <span>ภาพประกอบต้นฉบับสูญหาย</span>
          <span lang="en">Picture no longer on the original site</span>
        </span>
      </span>
    );
  }

  return (
    <button
      type="button"
      className="pic-dither"
      style={{ width }}
      data-status={status}
      data-original={original || undefined}
      aria-pressed={original}
      aria-label={`${alt || "ภาพประกอบ"} — ${original ? "แสดงแบบจุด" : "ดูภาพต้นฉบับ"}`}
      onClick={() => setOriginal((v) => !v)}
    >
      <span className="pic-dither-dots">
        {/* A plain img: next/image would fetch and cache a copy on our server. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={attempt}
          ref={img}
          src={tries[attempt]}
          alt=""
          loading={attempt ? "eager" : "lazy"}
          decoding="async"
          onLoad={(e) => ready(e.currentTarget)}
          onError={fail}
        />
      </span>
      <span className="pic-dither-hint" aria-hidden="true">{original ? "Dither" : "Original"}</span>
    </button>
  );
}
