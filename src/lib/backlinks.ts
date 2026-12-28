import { getAllArticles, getAllTagNotes, slugify, stripMarkdown } from './content';
import { topicHref } from './slug';
import { getTopicCategory } from './topics';

export interface Backlink {
  sourceId: string;
  sourceTitle: string;
  sourceTitleEn: string;
  sourceTags: string[];
  contextSnippet?: string;
}

export interface HubData {
  keyword: string;
  articles: Backlink[];
  contextSnippets: {
    articleId: string;
    articleTitle: string;
    snippet: string;
  }[];
  /** Topics sharing articles with this one, most shared first. */
  coOccurringKeywords: { tag: string; slug: string; articleIds: string[] }[];
}

export function getBacklinksFor(targetArticleId: string): Backlink[] {
  const allArticles = getAllArticles();
  const targetArticle = allArticles.find((a) => a.id === targetArticleId);

  if (!targetArticle) return [];

  const targetTitleTh = targetArticle.frontmatter.title_th;
  const targetTitleEn = targetArticle.frontmatter.title_en;

  const linkPatterns = [
    `[[${targetTitleTh}]]`,
    `[[${targetTitleEn}]]`,
    `[[${targetArticle.id}]]`,
    `[[${targetArticle.id} `,
  ];

  const backlinks: Backlink[] = [];

  for (const article of allArticles) {
    if (article.id === targetArticleId) continue;

    const containsLink = linkPatterns.some((pattern) => article.content.includes(pattern));

    if (containsLink) {
      backlinks.push({
        sourceId: article.id,
        sourceTitle: article.frontmatter.title_th,
        sourceTitleEn: article.frontmatter.title_en,
        sourceTags: article.frontmatter.tags,
      });
    }
  }

  return backlinks;
}

let topicNames: Map<string, string> | null = null;

/** One name per topic: "Derrida" and "derrida" both give "Jacques Derrida" when its note says so. */
export function getTopicName(tag: string): string {
  if (!topicNames) {
    topicNames = new Map();
    const notes = getAllTagNotes();
    for (const n of notes) topicNames.set(n.slug, n.title);
    for (const n of notes) {
      for (const a of n.aliases) if (!topicNames.has(slugify(a))) topicNames.set(slugify(a), n.title);
    }
    // Tags without a note: the first spelling met is used for all.
    for (const a of getAllArticles()) {
      for (const t of a.frontmatter.tags) if (!topicNames.has(slugify(t))) topicNames.set(slugify(t), t.trim());
    }
  }
  return topicNames.get(slugify(tag)) ?? tag.trim();
}

/** An article's tag as written, with its topic's own page, symbol and colour. */
export interface TagLink {
  label: string;
  href: string;
  color: string;
  glyph: string;
}

export function getTagLinks(tags: string[]): TagLink[] {
  return tags.map((label) => {
    const name = getTopicName(label);
    const { color, glyph } = getTopicCategory(name);
    return { label, href: topicHref(name), color, glyph };
  });
}

const hubCache = new Map<string, HubData>();

/** Every article tagged with, or linking to, a topic. The one source for article counts. */
export function getHubArticles(keyword: string): HubData {
  let hub = hubCache.get(keyword);
  if (!hub) hubCache.set(keyword, (hub = findHubArticles(keyword)));
  return hub;
}

function findHubArticles(keyword: string): HubData {
  const allArticles = getAllArticles();
  const tagNotes = getAllTagNotes();
  const normalizedKeyword = slugify(keyword);
  const lowerKeyword = keyword.toLowerCase().trim();

  // Find note and its aliases
  const matchedNote = tagNotes.find(
    (n) =>
      n.slug === normalizedKeyword ||
      n.filename.toLowerCase() === lowerKeyword ||
      n.aliases.some((a) => a.toLowerCase() === lowerKeyword || slugify(a) === normalizedKeyword)
  );

  const lookupTerms = new Set<string>([lowerKeyword]);
  if (matchedNote) {
    lookupTerms.add(matchedNote.filename.toLowerCase());
    matchedNote.aliases.forEach((a) => lookupTerms.add(a.toLowerCase()));
  }

  const hubArticles: Backlink[] = [];
  const contextSnippets: { articleId: string; articleTitle: string; snippet: string }[] = [];
  const coOccurMap = new Map<string, string[]>();
  const ownName = getTopicName(matchedNote?.title ?? keyword);

  for (const article of allArticles) {
    let isMatched = false;
    let snippetFound: string | null = null;

    // 1. Tag match
    const hasTag = article.frontmatter.tags.some(
      (tag) => lookupTerms.has(tag.toLowerCase()) || slugify(tag) === normalizedKeyword
    );
    if (hasTag) isMatched = true;

    // 2. Link match and snippet extraction
    for (const term of lookupTerms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const linkRegex = new RegExp(`\\[\\[${escaped}(\\|.*?)?\\]\\]`, 'gi');

      if (linkRegex.test(article.content)) {
        isMatched = true;

        if (!snippetFound) {
          // Extract paragraph where link occurs
          const paragraphs = article.content.split(/\n\s*\n/);
          for (const p of paragraphs) {
            if (new RegExp(`\\[\\[${escaped}(\\|.*?)?\\]\\]`, 'i').test(p)) {
              snippetFound = stripMarkdown(p).substring(0, 240);
              break;
            }
          }
        }
      }
    }

    if (isMatched) {
      hubArticles.push({
        sourceId: article.id,
        sourceTitle: article.frontmatter.title_th,
        sourceTitleEn: article.frontmatter.title_en,
        sourceTags: article.frontmatter.tags,
        contextSnippet: snippetFound || undefined,
      });

      if (snippetFound) {
        contextSnippets.push({
          articleId: article.id,
          articleTitle: article.frontmatter.title_th,
          snippet: snippetFound,
        });
      }

      // Count co-occurring tags
      for (const name of new Set(article.frontmatter.tags.map(getTopicName))) {
        if (name === ownName) continue;
        if (!coOccurMap.has(name)) coOccurMap.set(name, []);
        coOccurMap.get(name)!.push(article.id);
      }
    }
  }

  const coOccurringKeywords = Array.from(coOccurMap.entries())
    .map(([tag, articleIds]) => ({ tag, slug: slugify(tag), articleIds }))
    .sort((a, b) => b.articleIds.length - a.articleIds.length)
    .slice(0, 10);

  return {
    keyword,
    articles: hubArticles,
    contextSnippets,
    coOccurringKeywords,
  };
}
