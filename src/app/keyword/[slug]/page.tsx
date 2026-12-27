import type { Metadata } from "next";
import { getHubArticles, getTopicName } from "@/lib/backlinks";
import { getAllTagNotes, getAllArticles, slugify, resolveObsidianLinks } from "@/lib/content";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { KeywordHubClient } from "@/components/keyword/keyword-hub-client";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const tagNotes = getAllTagNotes();
  const articles = getAllArticles();
  const tagSet = new Set<string>();

  for (const n of tagNotes) {
    tagSet.add(n.slug);
  }
  for (const a of articles) {
    for (const t of a.frontmatter.tags) {
      tagSet.add(slugify(t));
    }
  }

  return Array.from(tagSet).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = getTopicName(decodeURIComponent((await params).slug).replace(/-/g, " "));
  const count = getHubArticles(name).articles.length;
  if (count === 0) return {};
  return {
    title: `${name} | Midnight University`,
    description: `${count} บทความที่เกี่ยวข้องกับ ${name} ในคลังมหาวิทยาลัยเที่ยงคืน`,
  };
}

export default async function KeywordHubPage({ params }: Props) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug).replace(/-/g, " ");

  const hubData = getHubArticles(decodedSlug);
  const tagNotes = getAllTagNotes();
  const allArticles = getAllArticles();

  // Find corresponding tag note if exists
  const note = tagNotes.find(
    (n) =>
      n.slug.toLowerCase() === slug.toLowerCase() ||
      n.filename.toLowerCase() === decodedSlug.toLowerCase() ||
      n.aliases.some((a) => a.toLowerCase() === decodedSlug.toLowerCase())
  );

  // Not a topic: no note and no article uses it.
  if (hubData.articles.length === 0 && !note) notFound();

  let renderedNoteBody: React.ReactNode = null;
  if (note && note.body && note.body.trim().length > 0) {
    const resolved = resolveObsidianLinks(note.body, allArticles);
    renderedNoteBody = (
      <MDXRemote
        source={resolved}
        options={{
          mdxOptions: {
            remarkPlugins: [remarkGfm],
          },
        }}
      />
    );
  }

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <KeywordHubClient
        title={note?.title || hubData.keyword}
        aliases={note?.aliases ?? []}
        type={note?.type}
        articles={hubData.articles.map((a) => ({ id: a.sourceId, title: a.sourceTitle, titleEn: a.sourceTitleEn }))}
        quotes={hubData.contextSnippets.map((q) => ({ id: q.articleId, text: q.snippet }))}
        related={hubData.coOccurringKeywords.map((k) => ({ name: k.tag, slug: k.slug, articleIds: k.articleIds }))}
        renderedNoteBody={renderedNoteBody}
      />
    </main>
  );
}
