import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFactPeople } from "@/lib/data";
import { MIN_YEAR_PEOPLE, debutYearCounts, debutYearText, debutsInYear, mdLabel } from "@/lib/people";
import { ChipNav, FactsNotice, PersonRow } from "@/components/people-list";

export const dynamic = "force-dynamic";

type Params = Promise<{ year: string }>;

/** 2010 ~ 올해 */
function parseYear(s: string): number | null {
  if (!/^\d{4}$/.test(s)) return null;
  const y = Number(s);
  const now = new Date(Date.now() + 9 * 3_600_000).getUTCFullYear();
  return y >= 2010 && y <= now ? y : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const y = parseYear((await params).year);
  if (!y) return { title: "데뷔 버튜버", robots: { index: false, follow: true } };
  const data = await getFactPeople();
  const list = data ? debutsInYear(data.people, y) : [];
  const names = list.slice(0, 6).map((p) => p.name);
  return {
    title: `${y}년 데뷔 버튜버${list.length ? ` ${list.length}명` : ""} — 한국 버튜버 데뷔일 모음`,
    description:
      `${y}년에 데뷔한 한국 버튜버를 데뷔일 순으로 모았어요.` +
      (names.length ? ` ${names.join(", ")}${list.length > names.length ? " 등" : ""}.` : "") +
      " 치지직·SOOP·유튜브 버튜버의 데뷔일과 소속, 데뷔 기념일.",
    alternates: { canonical: `/debut/${y}` },
    ...(list.length < MIN_YEAR_PEOPLE ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function DebutYearPage({ params }: { params: Params }) {
  const y = parseYear((await params).year);
  if (!y) notFound();
  const data = await getFactPeople();
  if (!data) {
    return <div className="max-w-3xl mx-auto py-12 text-center text-muted">데뷔 목록을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>;
  }
  const list = debutsInYear(data.people, y);
  const years = debutYearCounts(data.people).filter((x) => x.n >= MIN_YEAR_PEOPLE || x.year === y);
  const today = data.today;
  // 달별로 묶기
  const byMonth = new Map<number, typeof list>();
  for (const p of list) {
    const m = Number(p.debutDate!.slice(5, 7));
    byMonth.set(m, [...(byMonth.get(m) ?? []), p]);
  }
  const thisYear = Number(today.slice(0, 4));

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-2">
          <Link href="/debut" className="hover:text-foreground">신규 데뷔</Link> · 연도별
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight">{y}년 데뷔 버튜버</h1>
        <p className="text-sm leading-relaxed text-muted">{debutYearText(y, list, today)}</p>
      </header>

      {years.length > 1 ? (
        <ChipNav current={String(y)} items={years.map((x) => ({ key: String(x.year), href: `/debut/${x.year}`, label: `${x.year}년`, n: x.n }))} />
      ) : null}

      {list.length === 0 ? (
        <p className="py-8 text-center text-muted">이 해에 데뷔한 버튜버는 아직 모으는 중이에요.</p>
      ) : (
        [...byMonth.entries()].map(([m, ps]) => (
          <section key={m} className="flex flex-col gap-2">
            <h2 className="text-base font-bold">
              {y}년 {m}월 <span className="font-normal text-muted-2">{ps.length}명</span>
            </h2>
            <ol className="flex flex-col gap-2">
              {ps.map((p) => {
                const anniv = `${thisYear}-${p.debutDate!.slice(5)}`;
                const note = y < thisYear && anniv === today ? `오늘 ${thisYear - y}주년 🎉` : null;
                return <PersonRow key={`${p.vtuber.platform}:${p.vtuber.channelId}`} p={p} date={mdLabel(p.debutDate!.slice(5))} note={note} />;
              })}
            </ol>
          </section>
        ))
      )}

      <p className="text-sm text-muted">
        최근 데뷔·데뷔 예정은 <Link href="/debut" className="text-accent hover:underline">신규 데뷔</Link>에서, 생일은{" "}
        <Link href="/birthday" className="text-accent hover:underline">버튜버 생일 모음</Link>에서 볼 수 있어요.
      </p>
      <FactsNotice />
    </div>
  );
}
