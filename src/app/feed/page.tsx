import type { Metadata } from "next";
import { FeedView } from "@/components/feed/feed-view";
import { getTopicName } from "@/lib/backlinks";
import { getAllArticles } from "@/lib/content";
import { getTopicType, TOPIC_CATEGORIES } from "@/lib/topics";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Feed — บทความตามลำดับเวลา | Midnight University",
  description: "บทความทั้งหมดในคลังมหาวิทยาลัยเที่ยงคืน เรียงตามเวลาที่ถูกบันทึก",
};

export default function FeedPage() {
  const articles = getAllArticles();

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <FeedView
        rows={articles.map(({ id, frontmatter: f }) => {
          const type = getTopicType(getTopicName(f.tags[0] ?? ""));
          return [id, f.title_th, f.date, TOPIC_CATEGORIES.findIndex((c) => c.type === type)];
        })}
      />
    </main>
  );
}
