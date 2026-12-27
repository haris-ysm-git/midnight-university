import { NextResponse } from "next/server";
import { getRandomShards } from "@/lib/random-pool";
import { POOL_SHARDS } from "@/lib/random-types";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from({ length: POOL_SHARDS }, (_, i) => ({ shard: String(i) }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ shard: string }> }) {
  const { shard } = await params;
  return NextResponse.json(getRandomShards()[Number(shard)] ?? []);
}
