import type { Metadata } from "next";
import { getArticleSnippets } from "@/lib/excerpt";
import { getArticleById, getArticleBySlug, getAllArticles, resolveObsidianLinks, toListing } from "@/lib/content";
import { getBacklinksFor, getTagLinks } from "@/lib/backlinks";
import { parseArticleZones } from "@/lib/zone-parser";
import { goBackLinksFor, linkGoBackLines, unshownGoBackLinks } from "@/lib/go-back-links";
import { ArticleLayout } from "@/components/article-layout";
import { getMdxComponents } from "@/components/reader/mdx-components";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = true;

export async function generateStaticParams() {
  const articles = getAllArticles();
  return articles.map((article) => ({ slug: article.id }));
}

// Multi-pass tolerant resolution: canonical ID -> slug -> raw slug -> title
function findArticle(slug: string) {
  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {
    decodedSlug = slug;
  }
  return (
    getArticleById(decodedSlug) ||
    getArticleBySlug(decodedSlug) ||
    getArticleById(slug) ||
    getArticleBySlug(slug)
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findArticle((await params).slug);
  if (!article) return {};
  const title = article.frontmatter.title_th;
  const { cardSnippet } = getArticleSnippets(article.content, title);
  const description = cardSnippet.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 160) || undefined;
  return {
    title: `${title} | Midnight University`,
    description,
    openGraph: { title, description, type: "article" },
  };
}

export default async function ArticlePage({ params }: Props) {
  const article = findArticle((await params).slug);

  if (!article) {
    notFound();
  }

  const allArticles = getAllArticles();
  const currentIndex = allArticles.findIndex((a) => a.id === article.id);
  const prevArticle = currentIndex > 0 ? allArticles[currentIndex - 1] : null;
  const nextArticle = currentIndex < allArticles.length - 1 ? allArticles[currentIndex + 1] : null;

  const backlinks = getBacklinksFor(article.id);

  // 1. Parse zones from markdown structure
  const zones = parseArticleZones(article.content, article.id, article.rawPath);

  // 2. Resolve wikilinks on body markdown, "go back to part 1" lines included
  const goBackLinks = goBackLinksFor(article.id, (id) => allArticles.some((a) => a.id === id));
  const resolvedBody = resolveObsidianLinks(linkGoBackLines(zones.bodyMarkdown, goBackLinks), allArticles, undefined, article.rawPath);

  // 3. Custom MDX components
  const mdxComponents = getMdxComponents();

  return (
    <ArticleLayout
      article={toListing(article)}
      tags={getTagLinks(article.frontmatter.tags)}
      backlinks={backlinks}
      zones={zones}
      goBackLinks={goBackLinks}
      unshownGoBackLinks={unshownGoBackLinks(zones, goBackLinks)}
      prevArticle={prevArticle && toListing(prevArticle)}
      nextArticle={nextArticle && toListing(nextArticle)}
    >
      <MDXRemote
        source={resolvedBody}
        components={mdxComponents}
        options={{
          mdxOptions: {
            remarkPlugins: [remarkGfm, remarkBreaks],
          },
        }}
      />
    </ArticleLayout>
  );
}
