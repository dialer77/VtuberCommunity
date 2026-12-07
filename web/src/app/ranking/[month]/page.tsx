import type { Metadata } from "next";
import { MonthlyRankingView, monthlyMetadata } from "@/components/monthly-ranking-view";

export const dynamic = "force-dynamic";

type Params = Promise<{ month: string }>;
type Search = Promise<{ metric?: string }>;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const [{ month }, { metric }] = await Promise.all([params, searchParams]);
  return monthlyMetadata(month, "all", metric);
}

export default async function MonthlyRankingPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ month }, { metric }] = await Promise.all([params, searchParams]);
  return <MonthlyRankingView month={month} platform="all" metricRaw={metric} />;
}
