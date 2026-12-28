import type { Metadata } from "next";
import { IndexDirectory } from "@/components/index/index-directory";
import { getAllArticles, getAllTagNotes, slugify } from "@/lib/content";
import { getHubArticles, getTopicName } from "@/lib/backlinks";
import { getTopicType } from "@/lib/topics";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Index — ดรรชนี | Midnight University",
  description: "ดรรชนีบุคคล แนวคิด สถานที่ และชื่อเรื่องในคลัง",
};

export default function AZIndexPage() {
  const articles = getAllArticles();
  const aliases = new Map(getAllTagNotes().map((n) => [n.title, n.aliases]));
  const names = new Set([...aliases.keys(), ...articles.flatMap((a) => a.frontmatter.tags.map(getTopicName))]);
  const topics = Array.from(names)
    .filter((name) => getTopicType(name) !== "label")
    .map((name) => ({
      name,
      slug: slugify(name),
      aliases: aliases.get(name) ?? [],
      type: getTopicType(name),
      articleIds: getHubArticles(name).articles.map((a) => a.sourceId),
    }));

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <IndexDirectory
        articles={articles.map((a) => ({ id: a.id, title: a.frontmatter.title_th, titleEn: a.frontmatter.title_en }))}
        topics={topics}
      />
    </main>
  );
}
