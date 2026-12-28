import { NextResponse } from "next/server";
import { getTagLinks } from "@/lib/backlinks";
import { getAllArticles } from "@/lib/content";
import { feedYear, type FeedDetail } from "@/lib/feed";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from(new Set(getAllArticles().map((a) => feedYear(a.frontmatter.date)))).map((year) => ({ year }));
}

export async function GET(_: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const details: Record<string, FeedDetail> = {};
  for (const { id, frontmatter: f } of getAllArticles()) {
    if (feedYear(f.date) !== year) continue;
    details[id] = {
      titleEn: f.title_en,
      text: (f.description ?? "").replace(/!\[[^\]]*(\](\([^)]*\)?)?)?/g, "").replace(/\s+/g, " ").trim(),
      tags: getTagLinks(f.tags).map(({ label, href }) => ({ label, href })),
      info: `${f.reading_time} · ${f.author || "Midnight University"}`,
    };
  }
  return NextResponse.json(details);
}
