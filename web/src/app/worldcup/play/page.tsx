import type { Metadata } from "next";
import Link from "next/link";
import { getWorldcupStart } from "@/lib/data";
import { WorldcupGame } from "@/components/worldcup/game";
import { WORLDCUP_SIZES, playHref } from "@/lib/worldcup";

export const dynamic = "force-dynamic";

// 할 때마다 대진이 바뀌는 게임 화면 — 검색에는 월드컵 목록(/worldcup)만 내보낸다
export const metadata: Metadata = {
  title: "클립 월드컵",
  robots: { index: false, follow: true },
};

type Search = Promise<{ src?: string; n?: string }>;

export default async function WorldcupPlayPage({ searchParams }: { searchParams: Search }) {
  const { src = "all", n: nRaw } = await searchParams;
  const n = (WORLDCUP_SIZES as readonly number[]).includes(Number(nRaw)) ? Number(nRaw) : 16;
  const cup = await getWorldcupStart(src, n);

  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-5">
      <Link href="/worldcup" className="text-sm text-muted hover:text-accent transition-colors w-fit">
        ← 클립 월드컵
      </Link>
      {cup === "error" ? (
        <p className="py-12 text-center text-muted">대진을 만들지 못했어요. 잠시 뒤에 다시 해 주세요.</p>
      ) : !cup ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center text-muted">
          <p>이 월드컵은 {n}강을 만들 만큼 클립이 아직 없어요.</p>
          {n > 8 ? (
            <Link href={playHref(src, 8)} className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-accent/60">
              8강으로 하기
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight">{cup.title}</h1>
            <nav className="flex gap-1.5 text-sm" aria-label="대진 크기">
              {WORLDCUP_SIZES.map((k) => (
                <a
                  key={k}
                  href={playHref(cup.src, k)}
                  className={`rounded-full border px-3 py-1 ${k === n ? "border-accent bg-accent text-accent-fg font-semibold" : "border-border text-muted hover:border-accent/50"}`}
                >
                  {k}강
                </a>
              ))}
            </nav>
          </header>
          <WorldcupGame key={cup.token} cup={cup} replayHref={playHref(cup.src, n)} />
        </>
      )}
    </div>
  );
}
