import type { Metadata } from "next";
import Link from "next/link";
import { getFactPeople } from "@/lib/data";
import { birthdaysInMonth, byPopularity, daysBetween, mdLabel, nextBirthday } from "@/lib/people";
import { PageHeader } from "@/components/page-header";
import { FactsNotice, PersonRow } from "@/components/people-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "버튜버 생일 모음 — 월별 한국 버튜버 생일",
  description: "치지직·SOOP·유튜브 한국 버튜버의 생일을 1월부터 12월까지 달별로 모았어요. 다가오는 생일, 같은 날 생일인 버튜버, 프로필 바로가기.",
  alternates: { canonical: "/birthday" },
};

export default async function BirthdayHubPage() {
  const data = await getFactPeople();
  if (!data) {
    return <div className="max-w-3xl mx-auto py-12 text-center text-muted">생일 목록을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>;
  }
  const total = data.people.filter((p) => p.birthday).length;
  const months = Array.from({ length: 12 }, (_, i) => {
    const list = birthdaysInMonth(data.people, i + 1);
    return { m: i + 1, list, top: [...list].sort(byPopularity).slice(0, 3) };
  });
  const upcoming = data.people
    .filter((p) => p.birthday)
    .map((p) => ({ p, d: nextBirthday(p.birthday!, data.today) }))
    .filter((x) => daysBetween(data.today, x.d) <= 30)
    .sort((a, b) => a.d.localeCompare(b.d) || byPopularity(a.p, b.p))
    .slice(0, 12);
  const thisMonth = Number(data.today.slice(5, 7));

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-8">
      <PageHeader
        title="버튜버 생일 모음"
        description={`버모아가 생일을 확인한 한국 버튜버 ${total.toLocaleString("ko-KR")}명의 생일을 달별로 모았어요. 달을 누르면 그 달 생일 버튜버를 날짜순으로 볼 수 있어요.`}
      />

      {upcoming.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-bold">다가오는 생일 (30일 안)</h2>
          <ol className="flex flex-col gap-2">
            {upcoming.map(({ p, d }) => {
              const n = daysBetween(data.today, d);
              return (
                <PersonRow key={`${p.vtuber.platform}:${p.vtuber.channelId}`} p={p} date={mdLabel(p.birthday!)} note={n === 0 ? "오늘 생일 🎂" : `D-${n}`} />
              );
            })}
          </ol>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold">달별 생일</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {months.map(({ m, list, top }) => (
            <li key={m}>
              <Link
                href={`/birthday/${m}`}
                className={`flex h-full flex-col gap-1 rounded-xl border p-3 transition-colors hover:border-accent/60 ${
                  m === thisMonth ? "border-accent/50 bg-accent/5" : "border-border bg-surface"
                }`}
              >
                <span className="flex items-baseline justify-between">
                  <span className="font-bold">{m}월 생일 버튜버</span>
                  <span className="text-sm tabular-nums text-muted">{list.length}명</span>
                </span>
                <span className="truncate text-xs text-muted">{top.length ? top.map((p) => p.name).join(" · ") : "모으는 중"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted">
        데뷔 연도별로 보려면 <Link href="/debut" className="text-accent hover:underline">신규 데뷔</Link>의 연도별 데뷔 버튜버를, 날짜별 기념일은{" "}
        <Link href="/calendar" className="text-accent hover:underline">기념일 캘린더</Link>를 보세요.
      </p>
      <FactsNotice />
    </div>
  );
}
