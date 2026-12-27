"use client";

import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { flushSync } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { ACCENT, BG, EASE, MONO, SERIF } from "@/lib/design-tokens";
import { getLoadedHomeIndex, loadHomeIndex, type HomeArticle } from "@/lib/home-index";
import { getHomeSession, saveHomeSession, type HomeMode, type HomeSession } from "@/lib/home-session";
import { newSeed, seededShuffle } from "@/lib/shuffle";
import Link from "next/link";
import { useRouter } from "next/navigation";

const Label = ({ children }: { children: React.ReactNode }) => (
  <div style={{ fontSize: "9px", letterSpacing: "0.22em", color: "rgba(255,255,255,0.55)", marginBottom: "7px", fontFamily: MONO }}>
    {children}
  </div>
);

/** How many times the order is laid end to end; the view stays in the middle copy. */
const COPIES = 3;
/** Rows drawn either side of the centred one. */
const OVERSCAN = 8;

const rowHeightFor = (width: number) => (width < 768 ? 280 : 230);

const makeOrder = (articles: HomeArticle[], { mode, seed }: HomeSession) =>
  mode === "number" ? articles : seededShuffle(articles, seed);

const positionOf = (order: HomeArticle[], id: string | null) =>
  Math.max(0, order.findIndex((a) => a.id === id));

/** Loads the article list, then hands over to the scroller. */
export function EndlessScroll() {
  const [articles, setArticles] = useState(getLoadedHomeIndex);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    loadHomeIndex().then(setArticles, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (articles?.length) return <Scroller articles={articles} />;

  return (
    <div
      className="w-full h-[80vh] min-h-[600px] flex items-center justify-center border-b border-white/10 text-[15px] text-white/60"
      style={{ backgroundColor: BG }}
    >
      {failed ? (
        <p role="alert">
          โหลดบทความไม่สำเร็จ{" "}
          <button type="button" className="text-accent underline cursor-pointer" onClick={() => { setFailed(false); load(); }}>
            ลองอีกครั้ง
          </button>
        </p>
      ) : (
        <p role="status">กำลังโหลดบทความ…</p>
      )}
    </div>
  );
}

function OrderSwitch({ mode, onPick }: { mode: HomeMode; onPick: (mode: HomeMode) => void }) {
  const option = (value: HomeMode, label: string, hint: string) => (
    <button
      type="button"
      aria-pressed={mode === value}
      title={hint}
      onClick={() => onPick(value)}
      className="cursor-pointer py-2 -my-2 px-1"
      style={{ color: mode === value ? ACCENT : "rgba(255,255,255,0.5)" }}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Article order" className="flex items-center gap-1 text-[10px] tracking-[0.1em]">
      {option("shuffled", "SHUFFLED", "Shuffle again")}
      <span aria-hidden="true" className="text-white/25">/</span>
      {option("number", "BY NUMBER", "Order by article number")}
    </div>
  );
}

function Scroller({ articles }: { articles: HomeArticle[] }) {
  const router = useRouter();

  const TOTAL = articles.length;
  const N = TOTAL * COPIES;

  // Rendered only in the browser, after the list has loaded, so storage is safe to read here.
  const [session, setSession] = useState(getHomeSession);
  const order = useMemo(() => makeOrder(articles, session), [articles, session]);
  const [activeIndex, setActiveIndex] = useState(() => TOTAL + positionOf(order, session.id));
  const [hoveredRealIdx, setHoveredRealIdx] = useState<number | null>(null);
  const [rowHeight, setRowHeight] = useState(() => rowHeightFor(window.innerWidth));
  const [pad, setPad] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIdxRef = useRef(activeIndex);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const realIndex = activeIndex % TOTAL;
  const activeArticle = order[realIndex];
  const progress = (realIndex + 1) / TOTAL;

  const goTo = useCallback((i: number) => {
    activeIdxRef.current = i;
    setActiveIndex(i);
  }, []);

  // Row height is fixed, so row i is centred exactly when scrollTop === i * rowHeight.
  const scrollToIndex = useCallback((i: number, behavior: ScrollBehavior = "auto") => {
    scrollRef.current?.scrollTo({ top: i * rowHeight, behavior });
  }, [rowHeight]);

  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const measure = () => {
      const row = rowHeightFor(window.innerWidth);
      setRowHeight(row);
      setPad(Math.max(0, container.clientHeight / 2 - row / 2));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Put the current article back in the centre when the order or row height changes.
  useLayoutEffect(() => {
    scrollToIndex(activeIdxRef.current);
  }, [order, scrollToIndex]);

  useEffect(() => {
    saveHomeSession({ mode: session.mode, seed: session.seed, id: activeArticle.id });
  }, [session, activeArticle.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Once scrolling stops outside the middle copy, move by exactly one copy: the rows look identical there.
    const recentre = () => {
      const shift = Math.floor(activeIdxRef.current / TOTAL) - 1;
      if (shift === 0) return;
      const top = el.scrollTop - shift * TOTAL * rowHeight;
      flushSync(() => goTo(activeIdxRef.current - shift * TOTAL));
      el.scrollTop = top;
    };
    const onScroll = () => {
      goTo(Math.min(N - 1, Math.max(0, Math.round(el.scrollTop / rowHeight))));
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(recentre, 150);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(idleTimer.current);
      el.removeEventListener("scroll", onScroll);
    };
  }, [N, TOTAL, rowHeight, goTo]);

  const navigate = useCallback((delta: number) => {
    const targetIdx = activeIdxRef.current + delta;
    if (targetIdx < 0 || targetIdx >= N) return;
    scrollToIndex(targetIdx, "smooth");
  }, [N, scrollToIndex]);

  const scrollToReal = useCallback((realIdx: number) => {
    // Long jumps are instant: animating across hundreds of rows would draw them all.
    scrollToIndex(TOTAL + realIdx);
  }, [TOTAL, scrollToIndex]);

  /** "By number" stays on the current article; "Shuffled" always deals a new order. */
  const pickOrder = (mode: HomeMode) => {
    if (mode === "number" && session.mode === "number") return;
    const next: HomeSession =
      mode === "number" ? { ...session, mode, id: activeArticle.id } : { mode, seed: newSeed(), id: null };
    goTo(TOTAL + positionOf(makeOrder(articles, next), next.id));
    setSession(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      // Leave keys alone while the search box is open, or when typing or using a control.
      if (document.querySelector('[aria-modal="true"]')) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.isContentEditable || target?.closest("input, textarea, select")) return;

      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); navigate(1); }
      else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); navigate(-1); }
      else if (e.key === "Enter" && !target?.closest("a, button")) {
        e.preventDefault();
        router.push(`/article/${order[activeIdxRef.current % TOTAL].id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, TOTAL, order, router]);

  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of articles) for (const t of new Set(a.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts].slice(0, 10);
  }, [articles]);

  /** Jump to the next article with this tag in the current order. */
  const handleTagClick = (tag: string) => {
    for (let step = 1; step <= TOTAL; step++) {
      const i = (activeIdxRef.current + step) % TOTAL;
      if (order[i].tags.includes(tag)) return scrollToReal(i);
    }
  };

  return (
    <div className="w-full h-[80vh] min-h-[600px] flex flex-col overflow-hidden border-b border-white/10 relative" style={{ backgroundColor: BG, fontFamily: MONO, userSelect: "none" }}>
      
      {/* ══ MOBILE HEADER ═══════════════════════════════════════════════ */}
      <header className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/5 md:hidden relative z-20 bg-[#1A1A1A]">
        <div style={{ fontSize: "9px", letterSpacing: "0.22em", color: "rgba(255,255,255,0.5)" }}>CRITICAL&nbsp;FUTURES</div>
        <OrderSwitch mode={session.mode} onPick={pickOrder} />
        <AnimatePresence mode="wait">
          <motion.div
            key={activeArticle.id}
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
            transition={{ duration: 0.28, ease: EASE }}
            style={{ fontSize: "9px", letterSpacing: "0.2em", color: "rgba(255,255,255,0.3)" }}
          >
            {String(realIndex + 1).padStart(3, "0")}&nbsp;·&nbsp;{String(TOTAL).padStart(3, "0")}
          </motion.div>
        </AnimatePresence>
      </header>

      {/* ══ DESKTOP HEADER ═══════════════════════════════════════════════ */}
      <header className="shrink-0 items-center justify-between px-10 py-4 border-b border-white/5 hidden md:flex relative z-20 bg-[#1A1A1A]">
        <div style={{ fontSize: "9px", letterSpacing: "0.22em", color: "rgba(255,255,255,0.45)" }}>CRITICAL&nbsp;FUTURES</div>
        <div style={{ fontSize: "9px", letterSpacing: "0.18em", color: "rgba(255,255,255,0.5)" }}>ARTICLE&nbsp;ARCHIVE</div>
        <div className="flex items-center gap-6">
        <OrderSwitch mode={session.mode} onPick={pickOrder} />
        <motion.div
          key={activeArticle.id}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
          style={{ fontSize: "9px", letterSpacing: "0.22em", color: "rgba(255,255,255,0.45)" }}
        >
          {String(realIndex + 1).padStart(3, "0")}&nbsp;/&nbsp;{String(TOTAL).padStart(3, "0")}
        </motion.div>
        </div>
      </header>

      {/* ══ LAYOUT ═══════════════════════════════════ */}
      <div className="flex flex-1 overflow-hidden relative flex-col md:flex-row">
        
        {/* Crosshair at 50% (Desktop) */}
        <div className="absolute inset-x-0 pointer-events-none z-20 hidden md:block" style={{ top: "50%", borderTop: "1px solid rgba(255,255,255,0.04)" }} />
        
        {/* Crosshair at 50% (Mobile) */}
        <div className="absolute inset-x-0 pointer-events-none z-20 md:hidden" style={{ top: "50%", borderTop: "1px solid rgba(255,255,255,0.05)" }} />

        {/* Edge vignettes (Mobile) */}
        <div className="absolute top-0 left-0 right-0 h-20 bg-gradient-to-b from-[#1A1A1A] to-transparent z-10 pointer-events-none md:hidden" />
        <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-[#1A1A1A] to-transparent z-10 pointer-events-none md:hidden" />

        {/* ── COL 1 · TAGS 15% (Desktop Only) ──────────────────────────────── */}
        <div className="shrink-0 hidden md:flex flex-col justify-center border-r border-white/5" style={{ width: "15%", padding: "0 36px" }}>
          <Label>TOPICS</Label>
          <div className="topics-scroll" style={{ display: "flex", flexDirection: "column", gap: "16px", marginTop: "10px", maxHeight: "60vh", overflowY: "auto", msOverflowStyle: "none", scrollbarWidth: "none" } as React.CSSProperties}>
            {topics.map(([tag, count]) => {
              const isActive = activeArticle.tags.includes(tag);
              return (
                <motion.div
                  key={tag}
                  animate={{ opacity: isActive ? 1 : 0.2 }}
                  whileHover={{ opacity: isActive ? 1 : 0.55 }}
                  transition={{ duration: 0.45, ease: EASE }}
                  onClick={() => handleTagClick(tag)}
                  style={{ cursor: "pointer" }}
                >
                  <div style={{ fontSize: "11px", letterSpacing: "0.05em", color: isActive ? ACCENT : "#ffffff", marginBottom: "4px" }}>
                    {tag}
                  </div>
                  <div style={{ fontSize: "9px", letterSpacing: "0.14em", color: "rgba(255,255,255,0.55)" }}>
                    {count}&nbsp;{count === 1 ? "article" : "articles"}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* ── COL 2 · METADATA 15% (Desktop Only) ─────────────────────────────── */}
        <div className="shrink-0 hidden lg:flex flex-col justify-center border-r border-white/5" style={{ width: "15%", padding: "0 36px" }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeArticle.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -18 }}
              transition={{ duration: 0.42, ease: EASE }}
            >
              <div style={{ marginBottom: "36px" }}>
                <Label>ID</Label>
                <div style={{ fontFamily: SERIF, fontSize: "40px", color: "#ffffff", letterSpacing: "-0.03em", lineHeight: 1 }}>
                  {activeArticle.id}
                </div>
              </div>
              <div style={{ marginBottom: "22px" }}>
                <Label>DATE</Label>
                <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.65)", letterSpacing: "0.06em", lineHeight: 1.7 }}>
                  {activeArticle.date || "undated"}
                </div>
              </div>
              <div style={{ marginBottom: "22px" }}>
                <Label>READ TIME</Label>
                <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.65)", letterSpacing: "0.06em" }}>
                  {activeArticle.reading_time}
                </div>
              </div>
              <div style={{ marginBottom: "22px" }}>
                <Label>AUTHOR</Label>
                <div style={{ fontSize: "11px", color: ACCENT, letterSpacing: "0.06em" }}>
                  {activeArticle.author || "NA"}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── COL 3 · SCROLLABLE TITLES 50% ────────────────────── */}
        <div className="relative flex-1 min-h-0 w-full md:flex-none md:w-[70%] lg:w-[50%] flex flex-col">
          {/* Vertical progress bar (Desktop) */}
          <div className="hidden md:block absolute right-0 top-0 bottom-0 w-px bg-white/5 z-10">
            <motion.div animate={{ height: `${progress * 100}%` }} transition={{ duration: 0.55, ease: EASE }} style={{ width: "1px", backgroundColor: ACCENT }} />
          </div>

          <div 
            ref={scrollRef} 
            style={{ height: "100%", overflowY: "scroll", overflowAnchor: "none", scrollbarWidth: "none", msOverflowStyle: "none" }} 
            className="scrollbar-hide"
          >
            <div style={{ height: pad }} />

            <div style={{ position: "relative", height: N * rowHeight }}>
            {Array.from({ length: OVERSCAN * 2 + 1 }, (_, k) => activeIndex - OVERSCAN + k).filter((i) => i >= 0 && i < N).map((i) => {
              const article = order[i % TOTAL];
              const isActive = i === activeIndex;
              const realI = i % TOTAL;
              const isHovered = hoveredRealIdx === realI && !isActive;
              const author = article.author || "NA";

              return (
                <div
                  key={article.id}
                  style={{ position: "absolute", top: i * rowHeight, left: 0, right: 0, height: rowHeight, overflow: "hidden" }}
                  onClick={() => navigate(i - activeIdxRef.current)}
                  className="relative cursor-pointer md:px-12 md:py-8"
                  onMouseEnter={() => setHoveredRealIdx(realI)}
                  onMouseLeave={() => setHoveredRealIdx(null)}
                >
                  {/* --- MOBILE RENDER --- */}
                  <div className="md:hidden relative px-5 py-6">
                    <motion.div
                      animate={{ scaleY: isActive ? 1 : 0, opacity: isActive ? 1 : 0 }}
                      initial={false}
                      transition={{ duration: 0.42, ease: EASE }}
                      style={{ position: "absolute", left: 0, top: 24, bottom: 24, width: 2, backgroundColor: ACCENT, transformOrigin: "top", borderRadius: 1 }}
                    />
                    
                    <motion.div
                      animate={{ opacity: isActive ? 0.55 : 0.1 }}
                      transition={{ duration: 0.38, ease: EASE }}
                      className="flex justify-between items-center mb-3.5 font-mono text-[9px] tracking-widest text-white"
                    >
                      <span>{article.id}</span>
                      <span className="tracking-[0.14em]">{article.date || "undated"}</span>
                    </motion.div>

                    <motion.div
                      animate={{ opacity: isActive ? 1 : 0.07 }}
                      transition={{ duration: 0.4, ease: EASE }}
                      className="font-mono text-[11px] tracking-[0.1em] text-accent mb-2"
                    >
                      {author}
                    </motion.div>

                    <motion.div
                      animate={{ opacity: isActive ? 1 : 0.18 }}
                      transition={{ duration: 0.38, ease: EASE }}
                      className="font-thai text-4xl leading-none tracking-tight text-white line-clamp-2"
                    >
                      {article.title_th}
                    </motion.div>

                    <motion.div
                      animate={{ width: isActive ? 28 : 0, opacity: isActive ? 1 : 0 }}
                      transition={{ duration: 0.38, ease: EASE }}
                      className="h-px bg-accent mt-2.5"
                    />

                    <motion.div
                      animate={{ opacity: isActive ? 1 : 0.06 }}
                      transition={{ duration: 0.4, ease: EASE }}
                      className="mt-4"
                    >
                      <div className="flex justify-end flex-wrap gap-1.5">
                        {article.tags.slice(0, 3).map((tag, gi) => (
                          <motion.span
                            key={tag}
                            initial={false}
                            animate={{ opacity: isActive ? 1 : 0 }}
                            transition={{ delay: isActive ? gi * 0.07 : 0, duration: 0.3, ease: EASE }}
                            className="px-2.5 py-1 border border-accent/60 rounded-sm text-accent text-[8px] tracking-[0.18em] font-mono uppercase"
                          >
                            {tag}
                          </motion.span>
                        ))}
                      </div>

                      <div className="flex justify-between items-center mt-3.5">
                        <span className="font-mono text-[9px] tracking-[0.14em] text-white/40 uppercase">
                          {article.reading_time}
                        </span>
                        <Link href={`/article/${article.id}`} prefetch={false} className="font-mono text-[9px] tracking-[0.2em] text-white flex items-center gap-1.5">
                          READ <span className="text-accent text-xs">→</span>
                        </Link>
                      </div>
                    </motion.div>

                    <div className="absolute bottom-0 left-5 right-5 h-px bg-white/5" />
                  </div>

                  {/* --- DESKTOP RENDER --- */}
                  <motion.div
                    animate={{ opacity: isActive ? 1 : isHovered ? 0.5 : 0.17 }}
                    transition={{ duration: 0.38, ease: EASE }}
                    className="hidden md:block"
                  >
                    <div className="flex items-start gap-4">
                      <div className="text-[10px] tracking-widest text-white/35 pt-2 min-w-[28px] shrink-0">
                        {article.id}
                      </div>
                      <div>
                        <div className="font-thai font-medium text-4xl lg:text-5xl leading-[1.2] tracking-tight text-white mb-2 line-clamp-2">
                          {article.title_th}
                        </div>
                        <div className="font-serif text-lg text-white/60 italic">
                          {article.title_en}
                        </div>
                      </div>
                    </div>

                    {isActive && (
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: 36 }}
                        transition={{ duration: 0.38, ease: EASE }}
                        style={{ height: "1px", backgroundColor: ACCENT, marginTop: "16px", marginLeft: "44px" }}
                      />
                    )}
                  </motion.div>
                </div>
              );
            })}
            </div>

            <div style={{ height: pad }} />
          </div>
        </div>

        {/* ── COL 4 · ACTION 20% (Desktop Only) ───────────────────────────────── */}
        <div className="shrink-0 hidden lg:flex flex-col justify-center border-l border-white/5" style={{ width: "20%", padding: "0 40px" }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeArticle.id}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.42, ease: EASE }}
              style={{ display: "flex", flexDirection: "column" }}
            >
              <Label>TAGS</Label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "6px" }}>
                {activeArticle.tags.slice(0, 3).map((tag, gi) => (
                  <motion.div
                    key={tag}
                    initial={{ opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: gi * 0.08, duration: 0.35, ease: EASE }}
                    style={{ padding: "6px 10px", border: `1px solid ${ACCENT}55`, borderRadius: "2px", color: ACCENT, fontSize: "9px", letterSpacing: "0.16em" }}
                  >
                    {tag.toUpperCase()}
                  </motion.div>
                ))}
              </div>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.28, duration: 0.35 }}
                style={{ marginTop: "60px" }}
              >
                <Link href={`/article/${activeArticle.id}`} prefetch={false} onPointerEnter={() => router.prefetch(`/article/${activeArticle.id}`)} className="block">
                  <div style={{ fontSize: "10px", letterSpacing: "0.2em", color: "#ffffff", cursor: "pointer", display: "flex", alignItems: "center", gap: "10px" }}>
                    <span>READ ARTICLE</span>
                    <span style={{ color: ACCENT }}>→</span>
                  </div>
                  <motion.div
                    style={{ height: "1px", backgroundColor: "rgba(255,255,255,0.18)", marginTop: "8px" }}
                    initial={{ scaleX: 0, originX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ delay: 0.35, duration: 0.5, ease: EASE }}
                  />
                </Link>
              </motion.div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* ══ MOBILE FOOTER ═══════════════════════════════════════════════ */}
      <footer className="md:hidden shrink-0 border-t border-white/5 relative z-20 bg-[#1A1A1A]">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeArticle.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="px-5 pt-2.5 flex justify-between items-center"
          >
            <span className="text-[9px] tracking-[0.14em] text-accent font-mono uppercase">
              {activeArticle.author || "NA"}
            </span>
            <span className="text-[9px] tracking-[0.12em] text-white/30 font-mono uppercase">
              {activeArticle.tags[0]}&nbsp;·&nbsp;{activeArticle.reading_time}
            </span>
          </motion.div>
        </AnimatePresence>

        <div className="px-5 py-2.5 pb-3.5 flex items-center gap-2.5">
          <div className="flex-1 relative h-0.5 bg-white/10 rounded-sm">
            <motion.div
              animate={{ width: `${progress * 100}%` }}
              transition={{ duration: 0.45, ease: EASE }}
              className="absolute left-0 top-0 h-full bg-accent rounded-sm"
            />
          </div>
          <div className="flex gap-[3px]">
            {order.slice(0, 12).map((_, i) => ( // Show max 12 dots for space
              <motion.div
                key={i}
                animate={{ width: i === (realIndex % 12) ? 14 : 3, backgroundColor: i === (realIndex % 12) ? ACCENT : "rgba(255,255,255,0.2)" }}
                transition={{ duration: 0.35, ease: EASE }}
                className="h-[3px] rounded-sm cursor-pointer"
                onClick={() => scrollToReal(i)}
              />
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
