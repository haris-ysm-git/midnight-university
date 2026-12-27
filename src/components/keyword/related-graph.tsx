"use client";

import { useState } from "react";
import Link from "next/link";

export interface RelatedTopic {
  name: string;
  slug: string;
  /** The articles both topics share. */
  articleIds: string[];
}

const ROW = 40;
const LINES_W = 64;
const ARTICLES_SHOWN = 6;

/** This page's topic on the left, fanning out to the topics it shares most articles with. */
export function RelatedGraph({ topics, titleOf }: { topics: RelatedTopic[]; titleOf: Map<string, string> }) {
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (topics.length === 0) {
    return (
      <div className="border border-[var(--line)] bg-[var(--sunken)] h-[120px] flex items-center justify-center font-mono text-[11px] text-[var(--muted)] uppercase tracking-wider">
        No connections yet
      </div>
    );
  }

  const height = topics.length * ROW;
  const max = topics[0].articleIds.length;
  const selected = topics.find((t) => t.slug === open);
  const listed = selected ? (showAll ? selected.articleIds : selected.articleIds.slice(0, ARTICLES_SHOWN)) : [];

  const toggle = (slug: string) => {
    setOpen(open === slug ? null : slug);
    setShowAll(false);
  };

  return (
    <div className="border border-[var(--line)] bg-[var(--sunken)] p-3">
      <p className="text-[12px] leading-snug text-[var(--muted)] mb-2">
        Thicker line = more shared articles. Tap a topic to see them.
      </p>
      <div className="relative" style={{ height }}>
        <svg width={LINES_W} height={height} aria-hidden="true" className="absolute left-0 top-0">
          {topics.map((t, i) => {
            const y = i * ROW + ROW / 2;
            const lit = t.slug === open;
            return (
              <g key={t.slug} style={{ stroke: "var(--gold)", fill: "var(--gold)" }}>
                <path
                  d={`M9 ${height / 2} C ${LINES_W * 0.6} ${height / 2}, ${LINES_W * 0.35} ${y}, ${LINES_W - 8} ${y}`}
                  fill="none"
                  strokeWidth={1 + 5 * (t.articleIds.length / max)}
                  opacity={lit ? 1 : open ? 0.18 : 0.4}
                />
                <circle cx={LINES_W - 8} cy={y} r={5} stroke="none" />
              </g>
            );
          })}
          <circle cx={9} cy={height / 2} r={9} style={{ fill: "var(--gold-bright)" }} />
        </svg>

        <ul className="absolute right-0 top-0" style={{ left: LINES_W }}>
          {topics.map((t) => (
            <li key={t.slug} className="flex items-stretch" style={{ height: ROW }}>
              <button
                type="button"
                aria-expanded={t.slug === open}
                aria-label={`${t.name}: ${t.articleIds.length} shared articles`}
                onClick={() => toggle(t.slug)}
                className={`flex-1 min-w-0 flex items-center gap-2 text-left text-[14px] cursor-pointer hover:text-[var(--gold-bright)] transition-colors ${
                  t.slug === open ? "text-[var(--gold-bright)]" : "text-[var(--text)]"
                }`}
              >
                <span className="truncate" title={t.name}>{t.name}</span>
                <span className="ml-auto font-mono text-[12px] text-[var(--muted)]">{t.articleIds.length}</span>
              </button>
              <Link
                href={`/keyword/${encodeURIComponent(t.slug)}`}
                prefetch={false}
                aria-label={`Open the ${t.name} page`}
                title={`Open the ${t.name} page`}
                className="w-10 shrink-0 flex items-center justify-center text-[var(--gold)] hover:text-[var(--gold-bright)]"
              >
                →
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {selected && (
        <div className="mt-3 pt-3 border-t border-[var(--line)]" aria-live="polite">
          <p className="text-[13px] text-[var(--secondary)] mb-2">
            {selected.articleIds.length} shared with {selected.name}
          </p>
          <ul>
            {listed.map((id) => (
              <li key={id}>
                <Link
                  href={`/article/${id}`}
                  prefetch={false}
                  lang="th"
                  className="flex gap-3 py-2 text-[14px] leading-relaxed text-[var(--text)] hover:text-[var(--gold-bright)]"
                >
                  <span className="shrink-0 font-mono text-[12px] leading-[1.9] text-[var(--gold)]">{id}</span>
                  <span className="min-w-0">{titleOf.get(id)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {listed.length < selected.articleIds.length && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="min-h-[40px] text-[13px] text-[var(--gold)] hover:underline cursor-pointer"
            >
              Show all {selected.articleIds.length}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
