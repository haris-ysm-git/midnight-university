/** Shapes shared by the random-pool builder (server) and the mosaic (client). */

/** The archive is dealt into this many small files; one mosaic draws from one. */
export const POOL_SHARDS = 24;

export interface PoolKeyword {
  slug: string;
  /** Offsets into the snippet's final text: text.slice(start, end) is the keyword. */
  start: number;
  end: number;
}

export interface PoolSnippet {
  text: string;
  /** True when the passage starts part-way into its paragraph. */
  lead: boolean;
  keyword?: PoolKeyword;
}

export interface PoolArticle {
  id: string;
  title: string;
  snippets: PoolSnippet[];
}

export interface RandomTag {
  slug: string;
  title: string;
  count: number;
}

const THAI = /[\u0E00-\u0E7F]/;

/**
 * Thai has no full stops, so a space between two Thai phrases is the natural
 * place to start or stop reading. Spaces around Latin words and numbers are not.
 * Returns the index just after each such space.
 */
export function phraseBreaks(text: string): number[] {
  const out: number[] = [];
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] !== " ") continue;
    const before = text[i - 1];
    const after = text[i + 1];
    const endsPhrase = /[.!?;]/.test(before) || (THAI.test(before) && THAI.test(after));
    if (endsPhrase && !/[ๆฯ๐-๙,.;:)\]”’]/.test(after)) out.push(i + 1);
  }
  return out;
}
