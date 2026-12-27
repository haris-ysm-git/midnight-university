import { NextResponse } from "next/server";
import { getAllArticles } from "@/lib/content";
import { packHomeIndex } from "@/lib/home-index";

export const dynamic = "force-static";

export async function GET() {
  return NextResponse.json(
    packHomeIndex(
      getAllArticles().map(({ id, frontmatter: f }) => ({
        id,
        title_th: f.title_th,
        title_en: f.title_en,
        date: f.date,
        author: f.author || "NA",
        tags: f.tags,
        reading_time: f.reading_time || "",
      }))
    )
  );
}
