import type { Metadata } from "next";
import { getGraphDataset } from "@/lib/graph-data";
import { GraphPageClient } from "@/components/graph/graph-page-client";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Knowledge Graph — เครือข่ายความคิด | Midnight University",
  description: "เครือข่ายความสัมพันธ์ระหว่างแนวคิด บุคคล สถานที่ และบทความในคลัง",
};

export default function GraphPage() {
  const dataset = getGraphDataset();

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <GraphPageClient dataset={dataset} />
    </main>
  );
}
