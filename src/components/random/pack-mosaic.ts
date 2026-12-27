import type { PoolArticle, PoolSnippet, RandomTag } from "@/lib/random-types";

export type Tile = { key: string; col: number; row: number; w: number; h: number } & (
  | { type: "text"; article: PoolArticle; snippet: PoolSnippet }
  | { type: "keyword"; tag: RandomTag }
  | { type: "image"; image: DitherImage }
  | { type: "emoji"; emoji: string }
  | { type: "ruled" }
);

export interface DitherImage {
  large: string;
  small: string;
}

export interface Layout {
  cols: number;
  rows: number;
  rowHeight: number;
}

/** Chosen by grid width, not window width. */
export function layoutFor(width: number): Layout {
  if (width < 640) return { cols: 2, rows: 18, rowHeight: 100 };
  if (width < 900) return { cols: 6, rows: 12, rowHeight: 105 };
  return { cols: 10, rows: 9, rowHeight: 105 };
}

const EMOJIS = [
  "📚", "📜", "🔭", "⌛", "🌙", "🦉", "🗝️", "🧭", "✒️", "🖋️", "🌐", "⚖️", "🔨", "🏮", "🪜",
  "⚓", "🪶", "🗺️", "⏰", "📖", "🔍", "📐", "🎻", "🏛️", "🧱", "🏺", "🕰️", "🎒", "🗿", "🧩",
  "🛎️", "📦", "🗞️", "🗂️", "📻", "♟️", "🎙️", "💡",
];

/** Share of tiles that may be pictures rather than reading. */
const DECORATION = 0.28;
/** Of those, how many may take up a whole passage-sized tile. */
const BIG_IMAGES = 3;

function mulberry32(a: number) {
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

interface Shape {
  w: number;
  h: number;
  weight: number;
}

// Large tiles are favoured: they hold a readable passage.
const WIDE: Shape[] = [
  { w: 3, h: 3, weight: 1.6 },
  { w: 4, h: 2, weight: 1.2 },
  { w: 3, h: 2, weight: 4 },
  { w: 2, h: 3, weight: 2 },
  { w: 2, h: 2, weight: 5 },
  { w: 2, h: 1, weight: 3.2 },
  { w: 3, h: 1, weight: 0.3 },
  { w: 1, h: 1, weight: 4 }, // always placed as a side-by-side pair
];

const NARROW: Shape[] = [
  { w: 2, h: 2, weight: 5 },
  { w: 2, h: 3, weight: 2 },
  { w: 1, h: 2, weight: 2.5 },
  { w: 2, h: 1, weight: 0.8 },
  { w: 1, h: 1, weight: 1.5 },
];

const seriesOf = (title: string) =>
  title
    .replace(/\s*\((?:[0-9]+|[๑-๙]+)\)\s*$/, "")
    .replace(/\s*\(?(?:ตอนที่|ตอน)\s*(?:[0-9]+|[๑-๙]+)\)?\s*$/, "")
    .replace(/\s*[0-9]+$/, "")
    .trim();

const longestWord = (title: string) => Math.max(...title.split(/\s+/).map((w) => w.length));

/** Everything here derives from `seed`, so a mosaic can be shared by its URL. */
export function packMosaic(
  seed: number,
  articles: PoolArticle[],
  tags: RandomTag[],
  images: DitherImage[],
  { cols, rows }: Layout
): Tile[] {
  const rng = mulberry32(seed);
  const deck = shuffled(articles, rng);
  const tagDeck = shuffled(tags, rng);
  const imageDeck = shuffled(images, rng);
  const emojiDeck = shuffled(EMOJIS, rng);
  const narrow = cols <= 2;

  const taken = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
  const tiles: Tile[] = [];
  const usedSeries = new Set<string>();
  let decorations = 0;
  let bigImages = 0;

  const nextArticle = (): PoolArticle | undefined => {
    while (deck.length) {
      const a = deck.shift()!;
      const series = seriesOf(a.title);
      if (usedSeries.has(series)) continue;
      usedSeries.add(series);
      return a;
    }
  };

  const nextTag = (w: number): RandomTag | undefined => {
    const fits = (t: RandomTag) => w > 1 || (longestWord(t.title) <= 10 && t.title.length <= 20);
    const i = tagDeck.findIndex(fits);
    return i < 0 ? undefined : tagDeck.splice(i, 1)[0];
  };

  const place = (col: number, row: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) taken[r][c] = true;
    const base = { key: `${seed}-${row}-${col}`, col: col + 1, row: row + 1, w, h };
    const room = decorations < DECORATION * (tiles.length + 1);

    const decorate = () => {
      decorations++;
      const roll = rng();
      if (roll < 0.75 && imageDeck.length) tiles.push({ ...base, type: "image", image: imageDeck.shift()! });
      else if (roll < 0.95 && emojiDeck.length) tiles.push({ ...base, type: "emoji", emoji: emojiDeck.shift()! });
      else tiles.push({ ...base, type: "ruled" });
    };

    if (h === 2 && w >= 2 && w <= 3 && bigImages < BIG_IMAGES && tiles.length > 1 && room && imageDeck.length && rng() < 0.4) {
      bigImages++;
      decorations++;
      tiles.push({ ...base, type: "image", image: imageDeck.shift()! });
      return;
    }
    const small = w === 1 && h === 1;
    if (small && room) return decorate();

    if (!small && !(h === 1 && w === 2 && rng() < 0.55)) {
      const article = nextArticle();
      if (article) {
        // Usually the passage with a keyword, which comes first when there is one.
        const snippet = article.snippets[rng() < 0.65 ? 0 : article.snippets.length - 1];
        tiles.push({ ...base, type: "text", article, snippet });
        return;
      }
    }
    const tag = nextTag(w);
    if (tag) tiles.push({ ...base, type: "keyword", tag });
    else decorate();
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (taken[r][c]) continue;
      let run = 0;
      while (c + run < cols && !taken[r][c + run]) run++;

      // Never strand a one-column gap: it is too narrow to set text in.
      const options = (narrow ? NARROW : WIDE).filter(
        (s) =>
          r + s.h <= rows &&
          (narrow ? s.w <= run : s.w === 1 ? run === 2 || run >= 4 : s.w <= run && run - s.w !== 1)
      );
      let pick = rng() * options.reduce((sum, s) => sum + s.weight, 0);
      const shape = options.find((s) => (pick -= s.weight) < 0) ?? options[options.length - 1];

      place(c, r, shape.w, shape.h);
      if (!narrow && shape.w === 1) place(c + 1, r, 1, 1);
    }
  }
  return tiles;
}
