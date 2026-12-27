import type { Metadata } from "next";
import { getLOCBySlug, getLOCFiles, toListing } from "@/lib/content";
import { notFound } from "next/navigation";
import { VolumeLedgerClient } from "@/components/loc/volume-ledger-client";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const volumes = getLOCFiles();
  return volumes.map((vol) => ({
    slug: vol.slug,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const volume = getLOCBySlug(decodeURIComponent((await params).slug));
  if (!volume) return {};
  return { title: `สารบัญ ${volume.slug.replace("List of Content ", "")} | Midnight University` };
}

export default async function LOCVolumePage({ params }: Props) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);

  const volume = getLOCBySlug(decodedSlug);

  if (!volume) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <VolumeLedgerClient volume={{
        ...volume,
        content: "",
        items: volume.items.map((item) => ({ ...item, article: item.article && toListing(item.article) })),
      }} />
    </main>
  );
}
