import type { Metadata } from "next";
import { IndexDirectory } from "@/components/index/index-directory";
import { getAllArticles, getAllTagNotes, slugify } from "@/lib/content";
import { getHubArticles, getTopicName } from "@/lib/backlinks";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Index — ดรรชนี | Midnight University",
  description: "ดรรชนีบุคคล แนวคิด สถานที่ และชื่อเรื่องในคลัง",
};

export default function AZIndexPage() {
  const articles = getAllArticles();
  const topic = (name: string, slug: string, aliases: string[] = []) => ({
    name,
    slug,
    aliases,
    articleIds: getHubArticles(name).articles.map((a) => a.sourceId),
  });
  const notes = getAllTagNotes().map((n) => ({ ...topic(n.title, n.slug, n.aliases), type: n.type }));
  const tags = Array.from(new Set(articles.flatMap((a) => a.frontmatter.tags.map(getTopicName))))
    .map((name) => topic(name, slugify(name)));

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <IndexDirectory
        articles={articles.map((a) => ({ id: a.id, title: a.frontmatter.title_th, titleEn: a.frontmatter.title_en }))}
        notes={notes}
        tags={tags}
      />
    </main>
  );
}
