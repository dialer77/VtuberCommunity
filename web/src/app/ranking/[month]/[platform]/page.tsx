import type { Metadata } from "next";
import { MonthlyRankingView, monthlyMetadata } from "@/components/monthly-ranking-view";
import { parseRankPlatform } from "@/lib/monthly-ranking";

export const dynamic = "force-dynamic";

type Params = Promise<{ month: string; platform: string }>;
type Search = Promise<{ metric?: string }>;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const [{ month, platform }, { metric }] = await Promise.all([params, searchParams]);
  const p = parseRankPlatform(platform);
  return monthlyMetadata(month, p === "all" ? null : p, metric);
}

export default async function MonthlyPlatformRankingPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ month, platform }, { metric }] = await Promise.all([params, searchParams]);
  const p = parseRankPlatform(platform);
  return <MonthlyRankingView month={month} platform={p === "all" ? null : p} metricRaw={metric} />;
}
