/** The home page's article list: only what its rows show, with repeated names stored once. */

export const HOME_INDEX_URL = "/home-index";

export interface HomeArticle {
  id: string;
  title_th: string;
  title_en: string;
  date: string;
  author: string;
  tags: string[];
  reading_time: string;
}

/** [id, title_th, title_en, date, author no., tag nos., reading time] */
type Row = [string, string, string, string, number, number[], string];

export interface HomeIndex {
  authors: string[];
  tags: string[];
  rows: Row[];
}

export function packHomeIndex(articles: HomeArticle[]): HomeIndex {
  const authors = new Map<string, number>();
  const tags = new Map<string, number>();
  const number = (seen: Map<string, number>, name: string) => {
    if (!seen.has(name)) seen.set(name, seen.size);
    return seen.get(name)!;
  };
  const rows = articles.map(
    (a): Row => [
      a.id,
      a.title_th,
      a.title_en,
      a.date,
      number(authors, a.author),
      a.tags.map((t) => number(tags, t)),
      a.reading_time,
    ]
  );
  return { authors: [...authors.keys()], tags: [...tags.keys()], rows };
}

let loading: Promise<HomeArticle[]> | null = null;
let loaded: HomeArticle[] | null = null;

export const getLoadedHomeIndex = () => loaded;

export function loadHomeIndex(): Promise<HomeArticle[]> {
  loading ??= fetch(HOME_INDEX_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`${HOME_INDEX_URL}: ${r.status}`);
      return r.json() as Promise<HomeIndex>;
    })
    .then(({ authors, tags, rows }) => {
      loaded = rows.map(([id, title_th, title_en, date, author, tagNos, reading_time]) => ({
        id,
        title_th,
        title_en,
        date,
        author: authors[author],
        tags: tagNos.map((n) => tags[n]),
        reading_time,
      }));
      return loaded;
    })
    .catch((err) => {
      loading = null; // let a retry fetch again
      throw err;
    });
  return loading;
}
