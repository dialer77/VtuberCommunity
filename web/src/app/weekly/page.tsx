import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getWeekly } from "@/lib/data";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "이번 주 버튜버",
  robots: { index: false, follow: true },
};

/** 이번 주 요약은 주마다 고정 주소(/weekly/<월요일>)로 보낸다 — 같은 내용이 두 주소로 나뉘지 않게 */
export default async function WeeklyIndexPage() {
  const d = await getWeekly();
  if (d && d !== "error") redirect(`/weekly/${d.start}`);
  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6">
      <PageHeader title="이번 주 버튜버" />
      <p className="py-12 text-center text-muted">요약을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</p>
    </div>
  );
}
