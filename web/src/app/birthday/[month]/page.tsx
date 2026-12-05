import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFactPeople } from "@/lib/data";
import { birthdayMonthText, birthdaysInMonth, daysBetween, mdLabel, nextBirthday, parseMonth } from "@/lib/people";
import { ChipNav, FactsNotice, PersonRow } from "@/components/people-list";

export const dynamic = "force-dynamic";

type Params = Promise<{ month: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const m = parseMonth((await params).month);
  if (!m) return { title: "버튜버 생일", robots: { index: false, follow: true } };
  const data = await getFactPeople();
  const list = data ? birthdaysInMonth(data.people, m) : [];
  const names = list.slice(0, 6).map((p) => p.name);
  return {
    title: `${m}월 생일 버튜버${list.length ? ` ${list.length}명` : ""} — 한국 버튜버 생일 모음`,
    description:
      `${m}월에 생일인 한국 버튜버를 날짜순으로 모았어요.` +
      (names.length ? ` ${names.join(", ")}${list.length > names.length ? " 등" : ""}.` : "") +
      " 치지직·SOOP·유튜브 버튜버의 생일과 소속, 프로필 바로가기.",
    alternates: { canonical: `/birthday/${m}` },
    // 백엔드 실패·아직 아무도 없는 달은 검색에 내보내지 않음
    ...(list.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function BirthdayMonthPage({ params }: { params: Params }) {
  const raw = (await params).month;
  const m = parseMonth(raw);
  if (!m) notFound();
  if (raw !== String(m)) redirect(`/birthday/${m}`);
  const data = await getFactPeople();
  if (!data) {
    return <div className="max-w-3xl mx-auto py-12 text-center text-muted">생일 목록을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>;
  }
  const withBirthday = data.people.filter((p) => p.birthday);
  const list = birthdaysInMonth(data.people, m);
  const counts = Array.from({ length: 12 }, (_, i) => birthdaysInMonth(data.people, i + 1).length);
  const year = Number(data.today.slice(0, 4));

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-2">
          <Link href="/birthday" className="hover:text-foreground">버튜버 생일 모음</Link> · {m}월
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight">{m}월 생일 버튜버</h1>
        <p className="text-sm leading-relaxed text-muted">{birthdayMonthText(m, list, withBirthday.length, data.today)}</p>
      </header>

      <ChipNav current={String(m)} items={counts.map((n, i) => ({ key: String(i + 1), href: `/birthday/${i + 1}`, label: `${i + 1}월`, n }))} />

      {list.length ? (
        <ol className="flex flex-col gap-2">
          {list.map((p) => {
            const d = nextBirthday(p.birthday!, data.today);
            const n = daysBetween(data.today, d);
            const note = n === 0 ? "오늘 생일 🎂" : n <= 30 ? `D-${n}` : null;
            return <PersonRow key={`${p.vtuber.platform}:${p.vtuber.channelId}`} p={p} date={mdLabel(p.birthday!)} note={note} />;
          })}
        </ol>
      ) : (
        <p className="py-8 text-center text-muted">이 달 생일은 아직 모으는 중이에요.</p>
      )}

      <p className="text-sm text-muted">
        생일과 함께 데뷔 기념일·데뷔 예정·새 오리지널곡까지 날짜별로 보려면{" "}
        <Link href={`/calendar?month=${year}-${String(m).padStart(2, "0")}`} className="text-accent hover:underline">
          {year}년 {m}월 기념일 캘린더
        </Link>
        를 보세요.
      </p>
      <FactsNotice />
    </div>
  );
}
