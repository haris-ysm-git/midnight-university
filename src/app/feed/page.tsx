import type { Metadata } from "next";
import { FeedView } from "@/components/feed/feed-view";
import { getAllArticles, toListing } from "@/lib/content";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Feed — บทความตามลำดับเวลา | Midnight University",
  description: "บทความทั้งหมดในคลังมหาวิทยาลัยเที่ยงคืน เรียงตามเวลาที่ถูกบันทึก",
};

export default function FeedPage() {
  const articles = getAllArticles();

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <FeedView articles={articles.map(toListing)} />
    </main>
  );
}
