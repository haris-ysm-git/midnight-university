"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type PointerEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { Icon } from "@/components/icons";
import { POOL_SHARDS, type PoolArticle, type RandomTag } from "@/lib/random-types";
import { layoutFor, packMosaic, type DitherImage, type Tile } from "./pack-mosaic";
import { RandomMasthead } from "./random-masthead";
import { SnippetText } from "./snippet-text";
import { SoapBubble, type SoapBubbleHandle } from "./soap-bubble";
import { ditherEmoji } from "./dither-emoji";

const countLabel = (n: number) => `${n.toLocaleString("en-US")} บทความ`;

/* ── Seeds ──────────────────────────────────────────────────────────────────
   The seed is in the URL (?s=…), so Back and shared links rebuild the same
   mosaic. Each seed belongs to one shard; a new seed avoids shards seen lately,
   so shuffles do not repeat an article until the whole archive has had a turn. */
const RECENT_KEY = "midnight_random_recent";

function newSeed(): number {
  let recent: number[] = [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    if (Array.isArray(stored)) recent = stored.filter((n) => Number.isInteger(n) && n >= 0 && n < POOL_SHARDS);
  } catch {
    // Storage is optional.
  }
  recent = recent.slice(-(POOL_SHARDS - 1));
  const free = Array.from({ length: POOL_SHARDS }, (_, i) => i).filter((i) => !recent.includes(i));
  const shard = free[Math.floor(Math.random() * free.length)];
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([...recent, shard]));
  } catch {
    // Storage is optional.
  }
  return Math.floor(Math.random() * 40000) * POOL_SHARDS + shard;
}

const seedUrl = (seed: number) => `/random?s=${seed}`;

const shardCache = new Map<number, Promise<PoolArticle[]>>();
function loadShard(shard: number): Promise<PoolArticle[]> {
  let p = shardCache.get(shard);
  if (!p) {
    p = fetch(`/random-pool/${shard}`).then((r) => {
      if (!r.ok) throw new Error(`random-pool/${shard}: ${r.status}`);
      return r.json() as Promise<PoolArticle[]>;
    });
    p.catch(() => shardCache.delete(shard));
    shardCache.set(shard, p);
  }
  return p;
}

const noSubscribe = () => () => {};

interface RandomMosaicProps {
  total: number;
  ditherImages: DitherImage[];
  tags: RandomTag[];
}

export function RandomMosaic({ total, ditherImages, tags }: RandomMosaicProps) {
  const raw = useSearchParams().get("s");
  const seed = raw && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
  const shard = seed === null ? null : seed % POOL_SHARDS;

  const [pool, setPool] = useState<{ shard: number; articles: PoolArticle[] } | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const bubble = useRef<SoapBubbleHandle>(null);
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);

  useEffect(() => {
    if (seed === null) window.history.replaceState(null, "", seedUrl(newSeed()));
  }, [seed]);

  useEffect(() => {
    if (shard === null) return;
    let stale = false;
    loadShard(shard).then(
      (articles) => {
        if (stale) return;
        setPool({ shard, articles });
        setFailed(null);
      },
      () => !stale && setFailed(shard)
    );
    return () => {
      stale = true;
    };
  }, [shard, attempt]);

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const measured = width > 0;
  const { cols, rows, rowHeight } = layoutFor(width);
  const tagBySlug = useMemo(() => new Map(tags.map((t) => [t.slug, t])), [tags]);

  const tiles = useMemo(
    () =>
      seed === null || !measured || pool?.shard !== shard
        ? []
        : packMosaic(seed, pool.articles, tags, ditherImages, { cols, rows, rowHeight }),
    [seed, shard, pool, measured, cols, rows, rowHeight, tags, ditherImages]
  );

  const reshuffle = () => {
    bubble.current?.hide(true);
    window.history.pushState(null, "", seedUrl(newSeed()));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* One listener for the whole grid. An inline keyword shows its own details. */
  const point = useCallback(
    (target: EventTarget, pointer?: { x: number; y: number }) => {
      const el = target instanceof Element ? target : null;
      const tile = el?.closest<HTMLElement>("[data-tile]");
      if (!tile || tile.dataset.tile === "decor") return bubble.current?.hide();
      const tag = tagBySlug.get(el?.closest<HTMLElement>("[data-keyword]")?.dataset.keyword ?? "");
      bubble.current?.show(
        tile,
        tag
          ? { kicker: countLabel(tag.count), title: tag.title }
          : { kicker: tile.dataset.kicker ?? "", title: tile.dataset.title ?? "" },
        pointer
      );
    },
    [tagBySlug]
  );
  const onPointerOver = (e: PointerEvent) => {
    if (e.pointerType === "mouse") point(e.target, { x: e.clientX, y: e.clientY });
  };
  const onFocus = (e: FocusEvent) => {
    if (e.target.matches(":focus-visible")) point(e.target);
  };
  const leave = () => bubble.current?.hide();

  return (
    <>
      <RandomMasthead
        total={total}
        action={
          <button type="button" onClick={reshuffle} className="random-shuffle">
            <Icon name="shuffle" size={14} />
            <span>Reshuffle</span>
          </button>
        }
      />

      <div
        ref={grid}
        className="random-grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridAutoRows: rowHeight,
          minHeight: rows * rowHeight,
        }}
        onPointerOver={onPointerOver}
        onPointerLeave={leave}
        onFocus={onFocus}
        onBlur={leave}
      >
        {failed !== null && failed === shard && tiles.length === 0 ? (
          <p className="col-span-full self-center text-center text-[15px] text-[var(--secondary)]" role="alert">
            โหลดบทความไม่สำเร็จ{" "}
            <button type="button" className="text-[var(--gold)] underline" onClick={() => setAttempt((n) => n + 1)}>
              ลองอีกครั้ง
            </button>
          </p>
        ) : (
          tiles.map((tile, i) => <MosaicTile key={tile.key} tile={tile} index={i} tagBySlug={tagBySlug} />)
        )}
      </div>

      <div className="mt-10 flex justify-center">
        <button type="button" onClick={reshuffle} className="random-shuffle">
          <Icon name="shuffle" size={14} />
          <span>Reshuffle</span>
        </button>
      </div>

      <button type="button" onClick={reshuffle} className="random-shuffle-float" aria-label="Reshuffle">
        <Icon name="shuffle" size={20} />
      </button>

      {inBrowser && <SoapBubble ref={bubble} />}
    </>
  );
}

function MosaicTile({ tile, index, tagBySlug }: { tile: Tile; index: number; tagBySlug: Map<string, RandomTag> }) {
  const live =
    tile.type === "text"
      ? { "data-tile": "live", "data-kicker": `No. ${tile.article.id}`, "data-title": tile.article.title }
      : tile.type === "keyword"
        ? { "data-tile": "live", "data-kicker": countLabel(tile.tag.count), "data-title": tile.tag.title }
        : { "data-tile": "decor", "aria-hidden": true };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35, delay: Math.min(0.6, index * 0.015), ease: "easeOut" }}
      className="random-tile"
      style={{
        gridColumn: `${tile.col} / span ${tile.w}`,
        gridRow: `${tile.row} / span ${tile.h}`,
      }}
      {...live}
    >
      {/* Dimming goes on this inner layer: motion owns the outer opacity. */}
      <div className={`random-tile-inner ${tile.type === "image" ? "random-picture" : ""}`}>
        {tile.type === "text" && <TextTile tile={tile} tagBySlug={tagBySlug} />}
        {tile.type === "keyword" && <KeywordTile tag={tile.tag} small={tile.w === 1} />}
        {tile.type === "image" && (
          <div
            data-size={tile.w > 1 ? "large" : "small"}
            style={{ backgroundImage: `url("${tile.w > 1 ? tile.image.large : tile.image.small}")` }}
          />
        )}
        {tile.type === "emoji" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ditherEmoji(tile.emoji)} alt="" className="m-auto w-[70%] h-[70%] object-contain" style={{ imageRendering: "pixelated" }} />
        )}
        {tile.type === "ruled" && (
          <div className="w-full h-full flex flex-col justify-evenly opacity-40">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="h-px bg-[var(--line-strong)]" />
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

function textStyle(area: number): string {
  if (area >= 8) return "font-serif text-[20px] md:text-[21px] leading-[1.8]";
  if (area >= 6) return "font-serif text-[17px] leading-[1.8]";
  if (area >= 4) return "text-[15px] leading-[1.75]";
  return "text-[14px] leading-[1.7]";
}

function TextTile({ tile, tagBySlug }: { tile: Extract<Tile, { type: "text" }>; tagBySlug: Map<string, RandomTag> }) {
  const { article, snippet, w, h } = tile;
  return (
    <>
      <div className={`flex-1 min-h-0 flex flex-col text-[var(--text)] ${textStyle(w * h)}`}>
        <SnippetText snippet={snippet} keywordTitle={snippet.keyword && tagBySlug.get(snippet.keyword.slug)?.title} />
      </div>
      <div className={`flex items-baseline gap-3 text-[11px] leading-[1.6] text-[var(--muted)] ${h > 1 ? "mt-2 pt-1.5 border-t border-[var(--line)]" : "mt-1"}`}>
        <span className="font-mono whitespace-nowrap">No. {article.id}</span>
        <span className="truncate ml-auto" lang="th">{article.title}</span>
      </div>
      <Link
        href={`/article/${encodeURIComponent(article.id)}`}
        prefetch={false}
        className="absolute inset-0 z-10"
        aria-label={`${article.id} ${article.title}`}
      />
    </>
  );
}

function KeywordTile({ tag, small }: { tag: RandomTag; small: boolean }) {
  const box = useRef<HTMLSpanElement>(null);

  /* Shrink until the widest word fits, so no word is broken in two. */
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (size > 11 && el.scrollWidth > el.clientWidth) el.style.fontSize = `${(size -= 0.5)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [tag.title]);

  return (
    <div className="m-auto w-full text-center">
      <span
        ref={box}
        className={`block w-full leading-tight [overflow-wrap:normal] [word-break:normal] ${
          small
            ? "font-mono uppercase font-semibold text-[13px] text-[var(--gold)]"
            : "font-serif italic text-[20px] text-[var(--text)]"
        }`}
      >
        {tag.title}
      </span>
      <span className="block mt-1 text-[11px] text-[var(--muted)]" lang="th">{countLabel(tag.count)}</span>
      <Link
        href={`/keyword/${encodeURIComponent(tag.slug)}`}
        prefetch={false}
        className="absolute inset-0 z-10"
        aria-label={`${tag.title}, ${countLabel(tag.count)}`}
      />
    </div>
  );
}
