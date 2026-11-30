import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { WeeklySummary } from "@/types";
import { PLATFORMS } from "@/types";
import { getWeekly } from "@/lib/data";
import { formatCount, formatWeekRange, formatYmd } from "@/lib/format";
import { ShareButton } from "@/components/share-button";
import { ClipCard, ClipNotice } from "@/components/clip-card";
import { SongGrid } from "@/components/song-card";
import { EventLink, dayLabel, groupByDate } from "@/components/calendar-events";
import { PlatformBadge } from "@/components/platform-badge";
import { weeklySummaryText } from "@/lib/summary-text";

export const dynamic = "force-dynamic";

type Params = Promise<{ start: string }>;

function rangeText(w: Pick<WeeklySummary, "start" | "end">): string {
  return formatWeekRange(w.start, w.end);
}

function titleOf(w: WeeklySummary): string {
  return `${w.current ? "이번 주" : `${Number(w.start.slice(0, 4))}년`} 버튜버 — ${rangeText(w)}`;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { start } = await params;
  const w = await getWeekly(start);
  if (!w || w === "error") return { title: "주간 버튜버", robots: { index: false, follow: true } };
  const top = [...w.events.slice(0, 3).map((e) => e.name), ...w.games.slice(0, 2).map((g) => g.name)];
  return {
    title: titleOf(w),
    description:
      `${rangeText(w)} 한국 버튜버 한 주 요약 — 새 키리누키 ${formatCount(w.stats.clips)}개` +
      (top.length ? `, ${top.join("·")}` : "") +
      (w.debuts.length ? `, 신규 데뷔 ${w.debuts.length}명` : "") +
      `. 화제의 클립·자주 같이 나온 조합·시청시간 TOP·기념일을 한 장에.`,
    alternates: { canonical: `/weekly/${w.start}` },
  };
}

function Section({ title, children, more }: { title: string; children: React.ReactNode; more?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {more}
      </div>
      {children}
    </section>
  );
}

function Chip({ href, children }: { href: string | null; children: React.ReactNode }) {
  const cls = "inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-sm";
  return href ? (
    <Link href={href} className={`${cls} hover:border-accent/60 hover:text-accent transition-colors`}>
      {children}
    </Link>
  ) : (
    <span className={cls}>{children}</span>
  );
}

export default async function WeeklyPage({ params }: { params: Params }) {
  const { start } = await params;
  const w = await getWeekly(start);
  if (w === "error") {
    return (
      <div className="max-w-3xl mx-auto py-12 text-center text-muted">요약을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>
    );
  }
  if (!w) notFound();
  // 주 중간 날짜로 들어오면 그 주 월요일 주소로
  if (w.start !== start) redirect(`/weekly/${w.start}`);

  const empty = w.stats.clips === 0 && w.ranking.length === 0 && w.debuts.length === 0;
  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-2">{w.current ? "이번 주 버튜버 · 진행 중" : "주간 버튜버"}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{rangeText(w)}</h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span>
            새 키리누키 <b className="text-foreground tabular-nums">{formatCount(w.stats.clips)}</b>개
          </span>
          {w.stats.events ? (
            <span>
              사건·밈 <b className="text-foreground tabular-nums">{w.stats.events}</b>개
            </span>
          ) : null}
          {w.stats.debuts ? (
            <span>
              신규 데뷔 <b className="text-foreground tabular-nums">{w.stats.debuts}</b>명
            </span>
          ) : null}
          {w.stats.songs ? (
            <span>
              새 노래 <b className="text-foreground tabular-nums">{w.stats.songs}</b>곡
            </span>
          ) : null}
        </div>
        <ShareButton path={`/weekly/${w.start}`} text={`${titleOf(w)} — 버모아`} />
        <nav className="flex gap-2 text-sm" aria-label="다른 주">
          {w.prev ? (
            <Link href={`/weekly/${w.prev}`} className="rounded-md border border-border px-3 py-1 hover:border-accent/60">
              ← 지난주
            </Link>
          ) : null}
          {w.next ? (
            <Link href={`/weekly/${w.next}`} className="rounded-md border border-border px-3 py-1 hover:border-accent/60">
              다음 주 →
            </Link>
          ) : null}
        </nav>
      </header>

      {empty ? (
        <p className="py-8 text-center text-muted">이 주에는 모은 내용이 없어요.</p>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-[15px] leading-relaxed">{weeklySummaryText(w)}</p>
      )}

      {w.clips.length ? (
        <Section title="화제의 클립" more={<Link href="/clips" className="text-sm text-accent hover:underline">클립 더 보기 →</Link>}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-5">
            {w.clips.map(({ clip, reason }) => (
              <div key={clip.videoId} className="flex min-w-0 flex-col gap-1">
                {reason ? <span className="truncate text-[11px] font-semibold text-accent">{reason}</span> : null}
                <ClipCard clip={clip} reason={reason || undefined} />
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {w.events.length ? (
        <Section title="사건·밈">
          <div className="flex flex-wrap gap-2">
            {w.events.map((e) => (
              <Chip key={e.name} href={e.href}>
                {e.name} <span className="text-muted-2 tabular-nums">클립 {e.count}</span>
              </Chip>
            ))}
          </div>
        </Section>
      ) : null}

      {w.games.length ? (
        <Section title="많이 한 게임·콘텐츠">
          <div className="flex flex-wrap gap-2">
            {w.games.map((g) => (
              <Chip key={g.name} href={g.href}>
                🎮 {g.name} <span className="text-muted-2 tabular-nums">{g.count}</span>
              </Chip>
            ))}
          </div>
        </Section>
      ) : null}

      {w.duos.length ? (
        <Section title="자주 같이 나온 조합">
          <ul className="grid gap-2 sm:grid-cols-2">
            {w.duos.map((d) => {
              const body = (
                <>
                  <span className="min-w-0 truncate font-semibold">
                    {d.a.name} × {d.b.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-2 tabular-nums">함께 나온 클립 {d.count}</span>
                </>
              );
              const cls = "flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm";
              return (
                <li key={`${d.a.channelId}-${d.b.channelId}`}>
                  {d.href ? (
                    <Link href={d.href} className={`${cls} hover:border-accent/60`}>
                      {body}
                    </Link>
                  ) : (
                    <div className={cls}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {w.ranking.length ? (
        <Section
          title="시청시간 TOP 10"
          more={<Link href="/ranking?period=week" className="text-sm text-accent hover:underline">랭킹 →</Link>}
        >
          <ol className="flex flex-col rounded-xl border border-border bg-surface overflow-hidden">
            {w.ranking.map((r, i) => (
              <li key={`${r.platform}:${r.channelId}`} className="border-b border-border last:border-b-0">
                <Link
                  href={`/vtuber/${r.platform}/${encodeURIComponent(r.channelId)}`}
                  className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2"
                >
                  <span className="w-5 text-right font-bold tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                  <PlatformBadge platform={r.platform} />
                  <span className="w-24 shrink-0 text-right tabular-nums text-muted">{formatCount(r.watchHours)}시간</span>
                </Link>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-2">
            총 시청시간 = 시청자 수 × 방송 시간. 버모아가 {PLATFORMS.chzzk.label}·{PLATFORMS.soop.label} 방송을 모은 시점 기준이라 실제와 차이가 있을 수 있어요.
          </p>
        </Section>
      ) : null}

      {w.debuts.length ? (
        <Section title="새로 데뷔" more={<Link href="/debut" className="text-sm text-accent hover:underline">신규 데뷔 →</Link>}>
          <ul className="flex flex-wrap gap-2">
            {w.debuts.map((d) => (
              <li key={`${d.name}-${d.date}`}>
                <Chip href={d.vtuber ? `/vtuber/${d.vtuber.platform}/${encodeURIComponent(d.vtuber.channelId)}` : null}>
                  🎀 {d.name}
                  {d.agency ? <span className="text-muted-2">· {d.agency}</span> : null}
                  <span className="text-muted-2 tabular-nums">{formatYmd(d.date)}</span>
                </Chip>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {w.anniversaries.length ? (
        <Section title="기념일" more={<Link href="/calendar" className="text-sm text-accent hover:underline">캘린더 →</Link>}>
          <ul className="flex flex-col gap-2">
            {groupByDate(w.anniversaries).map(([date, list]) => (
              <li key={date} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                <span className={`w-32 shrink-0 text-sm ${date === w.today ? "font-bold text-accent" : "text-muted-2"}`}>{dayLabel(date)}</span>
                <div className="flex min-w-0 flex-col gap-1">
                  {list.map((e) => (
                    <EventLink key={`${e.name}-${e.type}-${e.label}`} e={e} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {w.issues.length ? (
        <Section title="이슈" more={<Link href="/issue" className="text-sm text-accent hover:underline">이슈 타임라인 →</Link>}>
          <ul className="flex flex-col rounded-xl border border-border bg-surface overflow-hidden">
            {w.issues.map((i) => (
              <li key={i.slug} className="border-b border-border last:border-b-0">
                <Link href={`/issue/${i.slug}`} className="flex flex-col gap-0.5 px-3 py-2 hover:bg-surface-2">
                  <span className="text-sm font-semibold">{i.title}</span>
                  <span className="text-xs text-muted line-clamp-1">{i.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {w.songs.length ? (
        <Section title="새 노래" more={<Link href="/songs" className="text-sm text-accent hover:underline">노래 →</Link>}>
          <SongGrid songs={w.songs} narrow />
        </Section>
      ) : null}

      {w.clips.length ? <ClipNotice /> : null}
    </div>
  );
}
