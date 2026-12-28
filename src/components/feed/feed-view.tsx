"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { feedYear, type FeedDetail, type FeedRow, type PackedFeedRow } from "@/lib/feed";
import { TOPIC_CATEGORIES } from "@/lib/topics";
import { Icon } from "@/components/icons";
import { Thai } from "@/components/thai";

interface FeedViewProps {
  rows: PackedFeedRow[];
}

/** Rows in the page as sent; the rest appear as soon as the page starts. */
const FIRST_ROWS = 60;
const ROW_HEIGHT = 73;

const never = () => () => {};

/** What an opened row shows, loaded a year at a time. */
function FeedDetails({ row }: { row: FeedRow }) {
  const [detail, setDetail] = useState<FeedDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let open = true;
    fetch(`/feed-detail/${feedYear(row.date)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((all: Record<string, FeedDetail>) => open && setDetail(all[row.id]))
      .catch(() => open && setFailed(true));
    return () => {
      open = false;
    };
  }, [row]);

  return (
    <div className="feed-detail">
      {detail?.titleEn && <em>{detail.titleEn}</em>}
      {detail?.text && (
        <p>
          <Thai>{detail.text}</Thai>
        </p>
      )}
      {detail && detail.tags.length > 0 && (
        <div className="tag-list">
          {detail.tags.map((tag) => (
            <Link key={tag.label} href={tag.href}>
              {tag.label}
            </Link>
          ))}
        </div>
      )}
      <div className="meta">{detail ? detail.info : failed ? "Summary could not be loaded" : "Loading…"}</div>
      <Link href={`/article/${row.id}`} className="text-link">
        Read <Icon name="arrow" />
      </Link>
    </div>
  );
}

export function FeedView({ rows }: FeedViewProps) {
  const articles = useMemo<FeedRow[]>(() => rows.map(([id, title, date, group]) => ({ id, title, date, group })), [rows]);
  // False only for the page as sent. Coming back from an article shows every row at once, so the place is kept.
  const showAll = useSyncExternalStore(never, () => true, () => false);
  const [mode, setMode] = useState<"list" | "calendar" | "timeline">("list");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [flashYear, setFlashYear] = useState<number | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Group articles by year
  const { yearGroups, years, monthDensity } = useMemo(() => {
    const groups = new Map<number, FeedRow[]>();
    const densityMap = new Map<string, number>();

    for (const a of articles) {
      const year = parseInt(a.date.substring(0, 4), 10) || 0; // 0 = undated, sorts last
      const month = parseInt(a.date.substring(5, 7), 10) - 1 || 0;

      if (!groups.has(year)) {
        groups.set(year, []);
      }
      groups.get(year)!.push(a);

      if (!year) continue;
      const key = `${year}-${month}`;
      densityMap.set(key, (densityMap.get(key) || 0) + 1);
    }

    // Sort years descending
    const sortedYears = Array.from(groups.keys()).sort((a, b) => b - a);

    // Sort articles within each year descending
    for (const y of sortedYears) {
      groups.get(y)!.sort((a, b) => (a.date < b.date ? 1 : -1));
    }

    return {
      yearGroups: groups,
      years: sortedYears,
      monthDensity: densityMap,
    };
  }, [articles]);

  const scrollToYear = useCallback((year: number, atOnce = false) => {
    const el = document.getElementById(`year-${year}`);
    if (!el) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: atOnce || prefersReducedMotion ? "instant" : "smooth", block: "start" });
    history.replaceState(null, "", `#year-${year}`);
    if (!prefersReducedMotion) {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      setFlashYear(year);
      flashTimerRef.current = setTimeout(() => setFlashYear(null), 1200);
    }
  }, []);

  // Switch to list view + scroll when clicking from calendar/heatmap
  const goToYear = useCallback((year: number) => {
    setMode("list");
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToYear(year)));
  }, [scrollToYear]);

  // On mount: handle hash in URL
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.startsWith("#year-")) {
      const year = parseInt(hash.replace("#year-", ""), 10);
      if (!isNaN(year)) {
        setMode("list");
        // At once: a smooth scroll can be dropped while the page is still filling in
        requestAnimationFrame(() => requestAnimationFrame(() => scrollToYear(year, true)));
      }
    }
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [scrollToYear]);

  // How many rows each year shows
  const shown = new Map<number, number>();
  let left = showAll ? Infinity : FIRST_ROWS;
  for (const year of years) {
    const n = Math.min(left, yearGroups.get(year)!.length);
    shown.set(year, n);
    left -= n;
  }

  return (
    <main className="standard-page">
      {/* ══ HEADER & VIEW TOGGLE ═══════════════════════════════════════════ */}
      <div className="title-row">
        <div className="page-title">
          <div className="meta">
            Chronological archive · {articles.length} entries
          </div>
          <h1>Feed</h1>
          <p>
            <Thai>ร่องรอยของบทความ เรียงตามเวลาที่ถูกบันทึก</Thai>
          </p>
        </div>

        {/* Segmented View Switcher */}
        <div className="segmented" aria-label="Feed view">
          {(["list", "calendar", "timeline"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={mode === item ? "active" : ""}
              onClick={() => setMode(item)}
            >
              <Icon
                name={
                  item === "list"
                    ? "list"
                    : item === "calendar"
                    ? "calendar"
                    : "feed"
                }
              />
              {item}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Year Scrub Strip */}
      <div className="mobile-year-scrub">
        {years.map((year) => (
          <button
            key={year}
            type="button"
            onClick={() => goToYear(year)}
          >
            {year || "Undated"}
          </button>
        ))}
      </div>

      {/* ══ DENSITY HEATMAP STRIP ═══════════════════════════════════════════ */}
      <div className="density">
        <div className="density-label">
          <div className="meta">Year → month publication density</div>
          <span>
            Fewer <i /><i /><i /><i /> More
          </span>
        </div>
        <div className="density-grid">
          {years.filter(Boolean).slice(0, 9).map((year, yi) => (
            <div key={year} className="density-year">
              <button
                type="button"
                onClick={() => goToYear(year)}
              >
                {year || "Undated"}
              </button>
              {Array.from({ length: 12 }, (_, m) => {
                const count = monthDensity.get(`${year}-${m}`) || 0;
                const heatLevel =
                  count === 0 ? "heat" : count === 1 ? "heat heat-1" : count <= 3 ? "heat heat-2" : "heat heat-4";
                return (
                  <button
                    key={m}
                    aria-label={`${year}, month ${m + 1}`}
                    title={`${year}-${String(m + 1).padStart(2, "0")}: ${count} articles`}
                    className={heatLevel}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* ══ MODE: LIST VIEW ═════════════════════════════════════════════════ */}
      {mode === "list" && (
        <div className="feed-list">
          {years.map((year) => {
            const list = yearGroups.get(year) || [];
            return (
              <section
                key={year}
                id={`year-${year}`}
                className="year-group"
                style={{ scrollMarginTop: "calc(84px + 16px)" }}
              >
                <div
                  className="year-heading"
                  style={
                    flashYear === year
                      ? { transition: "color 0.2s", color: "var(--gold)" }
                      : { transition: "color 0.6s" }
                  }
                >
                  <h2>{year || "Undated"}</h2>
                  <div className="meta">
                    {list.length} {list.length === 1 ? "entry" : "entries"}
                  </div>
                </div>

                {list.slice(0, shown.get(year)).map((a) => {
                  const isExpanded = expandedId === a.id;
                  const group = TOPIC_CATEGORIES[a.group];

                  return (
                    <article
                      key={a.id}
                      className={`feed-row ${isExpanded ? "expanded" : ""}`}
                    >
                      <button
                        type="button"
                        className="feed-summary"
                        onClick={() => setExpandedId(isExpanded ? null : a.id)}
                      >
                        <time>{a.date.substring(5) || "—"}</time>
                        <div className="meta">{a.id}</div>
                        <h3>
                          <Thai>{a.title}</Thai>
                        </h3>
                        <span
                          className="tag-dot"
                          style={{ backgroundColor: group?.color ?? "#9a958e" }}
                          title={group?.name ?? "Other"}
                        />
                        <Icon name="chevron" />
                      </button>

                      {isExpanded && <FeedDetails row={a} />}
                    </article>
                  );
                })}
                {list.length > shown.get(year)! && (
                  <div aria-hidden="true" style={{ height: (list.length - shown.get(year)!) * ROW_HEIGHT }} />
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* ══ MODE: CALENDAR VIEW ═════════════════════════════════════════════ */}
      {mode === "calendar" && (
        <div className="calendar-view">
          {years.filter(Boolean).map((year) => {
            const list = yearGroups.get(year) || [];
            return (
              <section key={year}>
                <h2>{year || "Undated"}</h2>
                <div>
                  {Array.from({ length: 12 }, (_, m) => {
                    const monthArticles = list.filter(
                      (a) => parseInt(a.date.substring(5, 7), 10) - 1 === m
                    );
                    const monthName = new Date(2000, m).toLocaleString("en", {
                      month: "short",
                    });
                    const count = monthArticles.length;

                    return (
                      <button
                        key={m}
                        className={count > 0 ? "has-entry" : ""}
                        onClick={() => {
                          if (count > 0) {
                            goToYear(year);
                          }
                        }}
                      >
                        <span>{monthName}</span>
                        <b>{count}</b>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ══ MODE: TIMELINE VIEW ═════════════════════════════════════════════ */}
      {mode === "timeline" && (
        <div className="timeline-view">
          {years.map((year) => {
            const list = yearGroups.get(year) || [];
            return (
              <section key={year}>
                <h2>{year || "Undated"}</h2>
                <div>
                  {list.map((a) => (
                    <Link
                      key={a.id}
                      href={`/article/${a.id}`}
                    >
                      <div className="meta">
                        {a.id} · {a.date || "undated"}
                      </div>
                      <strong>
                        <Thai>{a.title}</Thai>
                      </strong>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
