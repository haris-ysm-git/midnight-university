import { Suspense } from "react";
import { RandomMasthead } from "@/components/random/random-masthead";
import { RandomMosaic } from "@/components/random/random-mosaic";
import { getAllArticles } from "@/lib/content";
import { getRandomTags } from "@/lib/random-pool";
import type { DitherImage } from "@/components/random/pack-mosaic";
import path from "path";
import fs from "fs";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "สุ่มบทความ — Random Assembly | Midnight University",
  description: "ความคิดที่พบกันโดยบังเอิญในห้องอ่านยามค่ำคืน รวบรวมข้อความและคำสำคัญจากคลังบทความ",
};

/** One-bit cut-outs: art-<id>.png, with a smaller art-<id>-s.png for 1×1 tiles. */
function getDitherImages(): DitherImage[] {
  const ditherDir = path.join(process.cwd(), "public", "dither");
  if (!fs.existsSync(ditherDir)) return [];
  const files = new Set(fs.readdirSync(ditherDir));
  return [...files]
    .filter((f) => f.endsWith("-s.png") && files.has(f.replace("-s.png", ".png")))
    .sort()
    .map((f) => ({ large: `/dither/${f.replace("-s.png", ".png")}`, small: `/dither/${f}` }));
}

export default function RandomPage() {
  const total = getAllArticles().length;

  return (
    <div className="random-page-container max-w-[1360px] mx-auto px-4 md:px-8 pt-6 pb-24">
      {/* The mosaic reads its seed from the URL, which is only known in the browser. */}
      <Suspense fallback={<RandomMasthead total={total} />}>
        <RandomMosaic total={total} ditherImages={getDitherImages()} tags={getRandomTags()} />
      </Suspense>
    </div>
  );
}
