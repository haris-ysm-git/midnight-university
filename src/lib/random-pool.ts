import { getAllArticles, getAllTagNotes, slugify } from "./content";
import { getHubArticles } from "./backlinks";
import {
  POOL_SHARDS,
  phraseBreaks,
  type PoolArticle,
  type PoolSnippet,
  type RandomTag,
} from "./random-types";

const MAX_CHARS = 280;
/** How far into a snippet its keyword may sit, so small tiles still show it. */
const KEYWORD_WITHIN = 45;

const OPEN = "\uE000";
const MID = "\uE001";
const CLOSE = "\uE002";

const SKIP_START = /^(#|>|\[\d+\]|-|\||!|<|\*\s|\d+\s*[).]|[๑-๙]+\s*[).])/;
const SKIP_ANY = /https?:|www\.|@|!\[|<\/?[a-z]|ผู้แปล|ต้นฉบับ|ที่มา|เชิงอรรถ|บรรณานุกรม|หมายเหตุ|แปลและเรียบเรียง/i;

type Resolve = (target: string) => string | null;

interface Passage {
  text: string;
  keywords: { slug: string; start: number; end: number }[];
}

/** Clean a paragraph first, then read keyword offsets off the finished text. */
function parsePassage(raw: string, resolve: Resolve): Passage {
  const marked = raw
    .replace(/\\([[\]()*_\-#.])/g, "$1")
    .replace(/\[\[([^\]]*?)\]\]/g, (_, inner: string) => {
      const [target, display] = inner.split("|");
      const label = (display || target).trim();
      const slug = resolve(target.trim());
      return slug ? `${OPEN}${slug}${MID}${label}${CLOSE}` : label;
    })
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*+|__+|`+/g, "")
    .replace(/[\s\u00A0\u200B]+/g, " ")
    .trim();

  let text = "";
  const keywords: Passage["keywords"] = [];
  const re = new RegExp(`${OPEN}([^${MID}]*)${MID}([^${CLOSE}]*)${CLOSE}`, "g");
  let last = 0;
  for (let m = re.exec(marked); m; m = re.exec(marked)) {
    text += marked.slice(last, m.index);
    const start = text.length;
    text += m[2];
    keywords.push({ slug: m[1], start, end: text.length });
    last = re.lastIndex;
  }
  text += marked.slice(last);
  return { text, keywords };
}

const thaiWords = new Intl.Segmenter("th", { granularity: "word" });

/** Whole words only: "public" must not match inside "Republic". */
function findWholeWord(text: string, term: string): number {
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    const end = at + term.length;
    const joined = (a: string | undefined, b: string | undefined) =>
      !!a && !!b && /[\p{Script=Latin}\p{N}]/u.test(a) && /[\p{Script=Latin}\p{N}]/u.test(b);
    if (joined(text[at - 1], text[at]) || joined(text[end - 1], text[end])) continue;
    if (/[\u0E00-\u0E7F]/.test(term)) {
      const edges = new Set([text.length]);
      for (const s of thaiWords.segment(text)) edges.add(s.index);
      if (!edges.has(at) || !edges.has(end)) continue;
    }
    return at;
  }
  return -1;
}

function cutSnippet(text: string, start: number): { text: string; lead: boolean } {
  const rest = text.slice(start);
  if (rest.length <= MAX_CHARS) return { text: rest, lead: start > 0 };
  const breaks = phraseBreaks(rest).filter((b) => b <= MAX_CHARS && b > MAX_CHARS * 0.6);
  let end = breaks.at(-1) ?? 0;
  if (!end) {
    for (const s of thaiWords.segment(rest)) {
      if (s.index > MAX_CHARS) break;
      end = s.index;
    }
  }
  return { text: rest.slice(0, end).trimEnd(), lead: start > 0 };
}

function keywordSnippet(p: Passage): PoolSnippet | null {
  const starts = [0, ...phraseBreaks(p.text)];
  for (const k of p.keywords) {
    const start = starts.filter((s) => s <= k.start).at(-1) ?? 0;
    if (k.start - start > KEYWORD_WITHIN) continue;
    // Step back one more phrase when there is room, for context.
    const earlier = starts.filter((s) => s < start && k.start - s <= KEYWORD_WITHIN)[0];
    const from = earlier ?? start;
    const cut = cutSnippet(p.text, from);
    if (cut.text.length < 80 || k.end - from > cut.text.length) continue;
    return { ...cut, keyword: { slug: k.slug, start: k.start - from, end: k.end - from } };
  }
  return null;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function buildArticle(id: string, title: string, content: string, resolve: Resolve, terms: RandomTag[]): PoolArticle | null {
  const all: { raw: string; at: number }[] = [];
  let pos = 0;
  for (const block of content.split(/(\r?\n[ \t]*\r?\n+)/)) {
    const raw = block.trim();
    if (raw.length >= 80 && !SKIP_START.test(raw) && !SKIP_ANY.test(raw) && !raw.startsWith(title)) {
      all.push({ raw, at: pos / content.length });
    }
    pos += block.length;
  }
  if (all.length === 0) return null;

  // Prefer the body of the article; fall back to anything readable.
  const body = all.filter((p) => p.at >= 0.15 && p.at <= 0.85 && p.raw.length >= 120);
  const thai = (s: string) => (s.match(/[\u0E00-\u0E7F]/g) || []).length / s.length >= 0.4;
  const bodyThai = body.filter((p) => thai(p.raw));
  const choice = bodyThai.length ? bodyThai : body.length ? body : all;

  // Start somewhere different in each article, but the same on every build.
  const offset = hash(id) % choice.length;
  const passages = [...choice.slice(offset), ...choice.slice(0, offset)].map((p) => parsePassage(p.raw, resolve));

  const snippets: PoolSnippet[] = [];
  let used: Passage | null = null;

  for (const p of passages) {
    if (p.keywords.length === 0) {
      for (const t of terms) {
        const at = findWholeWord(p.text, t.title);
        if (at !== -1) {
          p.keywords.push({ slug: t.slug, start: at, end: at + t.title.length });
          break;
        }
      }
    }
    const s = keywordSnippet(p);
    if (s) {
      snippets.push(s);
      used = p;
      break;
    }
  }
  const plain = passages.find((p) => p !== used && p.text.length >= 80);
  if (plain) {
    const starts = [0, ...phraseBreaks(plain.text)].filter((s) => plain.text.length - s >= 120);
    snippets.push(cutSnippet(plain.text, starts.length ? starts[hash(id + "p") % starts.length] : 0));
  }
  return snippets.length ? { id, title, snippets } : null;
}

let cachedTags: RandomTag[] | null = null;

/** Keywords with the same article counts their own pages show. */
export function getRandomTags(): RandomTag[] {
  if (cachedTags) return cachedTags;
  cachedTags = getAllTagNotes()
    .filter((n) => n.rawPath)
    .map((n) => ({ slug: n.slug, title: n.title, count: getHubArticles(n.title).articles.length }))
    .filter((t) => t.slug && t.count > 0);
  return cachedTags;
}

let cachedPool: PoolArticle[][] | null = null;

/** Deal every article across the shards in turn, so each shard spans all volumes. */
export function getRandomShards(): PoolArticle[][] {
  if (cachedPool) return cachedPool;
  const tags = getRandomTags();
  const known = new Set(tags.map((t) => t.slug));
  const bySlug = new Map<string, string>();
  for (const n of getAllTagNotes()) {
    if (!known.has(n.slug)) continue;
    bySlug.set(n.slug, n.slug);
    for (const a of n.aliases) if (!bySlug.has(slugify(a))) bySlug.set(slugify(a), n.slug);
  }
  const resolve: Resolve = (target) => bySlug.get(slugify(target)) ?? null;
  const terms = tags.filter((t) => t.title.length >= 4).sort((a, b) => b.title.length - a.title.length);

  const shards: PoolArticle[][] = Array.from({ length: POOL_SHARDS }, () => []);
  const articles = [...getAllArticles()].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  articles.forEach((a, i) => {
    const item = buildArticle(a.id, a.frontmatter.title_th, a.content, resolve, terms);
    if (item) shards[i % POOL_SHARDS].push(item);
  });
  cachedPool = shards;
  return shards;
}
