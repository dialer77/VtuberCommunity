import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { MonthlyRankingEntry, RankPlatform, RankingMetric } from "@/types";
import { getMonthlyRanking } from "@/lib/data";
import {
  MIN_INDEX_DAYS,
  MONTH_METRICS,
  RANK_PLATFORMS,
  hoursText,
  monthLabel,
  monthlyNotes,
  monthlyPath,
  monthlySummary,
  monthlyTitle,
  parseMetric,
  parseMonthKey,
} from "@/lib/monthly-ranking";
import { PlatformBadge } from "@/components/platform-badge";
import { Avatar } from "@/components/avatar";
import { ChipNav } from "@/components/people-list";
import { formatCount } from "@/lib/format";

/** /ranking/[month] 과 /ranking/[month]/[platform] 이 같이 쓰는 메타데이터 */
export async function monthlyMetadata(month: string, platform: RankPlatform | null, metricRaw?: string): Promise<Metadata> {
  const m = parseMonthKey(month);
  if (!m || !platform) return { title: "월간 버튜버 순위", robots: { index: false, follow: true } };
  const r = await getMonthlyRanking(m, parseMetric(metricRaw), platform, 10);
  const title = monthlyTitle(m, platform);
  const ok = r && r !== "none";
  const names = ok ? r.ranking.slice(0, 5).map((x) => x.channelName) : [];
  const description =
    `${title} — 버모아가 1분마다 모은 ${platform === "all" ? "치지직·SOOP" : platform === "chzzk" ? "치지직" : "SOOP"} 버튜버 방송 시청자 수로 집계한 총 시청시간·평균 시청자·최고 동접·방송시간 순위.` +
    (names.length ? ` ${names.join(", ")} 등.` : "");
  return {
    title,
    description,
    alternates: { canonical: monthlyPath(m, platform) },
    // 기록이 거의 없는 달·백엔드 실패·기준만 바꾼 주소(?metric=)는 검색에 내보내지 않음
    ...(!ok || r.daysTracked < MIN_INDEX_DAYS || r.totals.channels === 0 ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description },
  };
}

function Row({ s, metric }: { s: MonthlyRankingEntry; metric: RankingMetric }) {
  const main: Record<RankingMetric, string> = {
    watch: hoursText(s.watchHours),
    avg: `${formatCount(s.avgViewers)}명`,
    peak: `${formatCount(s.peakViewers)}명`,
    hours: hoursText(s.liveHours),
  };
  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex items-center gap-3 p-3">
        <span className={`w-8 shrink-0 text-center font-mono font-bold tabular-nums ${s.rank <= 3 ? "text-accent" : "text-muted-2"}`}>{s.rank}</span>
        <Avatar name={s.channelName} platform={s.platform} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link href={`/vtuber/${s.platform}/${encodeURIComponent(s.channelId)}`} prefetch={false} className="truncate font-semibold hover:text-accent">
              {s.channelName}
            </Link>
            <PlatformBadge platform={s.platform} />
          </div>
          <p className="truncate text-xs text-muted">
            {[s.agency, `방송 ${s.days}일`, s.prevRank ? `지난달 ${s.prevRank}위` : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-semibold tabular-nums">{main[metric]}</div>
          <div className="hidden text-xs tabular-nums text-muted-2 sm:block">
            평균 {formatCount(s.avgViewers)} · 최고 {formatCount(s.peakViewers)} · 방송 {hoursText(s.liveHours)}
          </div>
        </div>
      </div>
    </li>
  );
}

export async function MonthlyRankingView({ month, platform, metricRaw }: { month: string; platform: RankPlatform | null; metricRaw?: string }) {
  const m = parseMonthKey(month);
  if (!m || !platform) notFound();
  const metric = parseMetric(metricRaw);
  // ?metric=watch 는 기본 주소로
  if (metricRaw === "watch") redirect(monthlyPath(m, platform));
  const r = await getMonthlyRanking(m, metric, platform, 100);
  if (r === "none") notFound();
  if (!r) {
    return <div className="mx-auto max-w-3xl py-12 text-center text-muted">순위를 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>;
  }
  const notes = monthlyNotes(r);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-2">
          <Link href="/ranking" className="hover:text-foreground">랭킹</Link> · 월간 기록
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight">{monthlyTitle(m, platform)}</h1>
        <p className="text-sm leading-relaxed text-muted">{monthlySummary(r)}</p>
      </header>

      <ChipNav current={m} items={r.months.map((x) => ({ key: x, href: monthlyPath(x, platform, metric), label: monthLabel(x) }))} />
      <ChipNav current={platform} items={RANK_PLATFORMS.map((p) => ({ key: p.id, href: monthlyPath(m, p.id, metric), label: p.label }))} />
      <ChipNav current={metric} items={MONTH_METRICS.map((x) => ({ key: x.id, href: monthlyPath(m, platform, x.id), label: x.label }))} />

      {notes.length ? (
        <ul className="flex flex-col gap-0.5 text-xs text-muted-2">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}

      {r.ranking.length === 0 ? (
        <p className="py-12 text-center text-muted">이 달에 집계된 방송이 없어요.</p>
      ) : (
        <ol className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
          {r.ranking.map((s) => (
            <Row key={s.channelId} s={s} metric={metric} />
          ))}
        </ol>
      )}

      <p className="text-sm text-muted">
        실시간·오늘·최근 7일 순위는 <Link href="/ranking" className="text-accent hover:underline">랭킹</Link>에서, 주마다 정리한 기록은{" "}
        <Link href="/weekly" className="text-accent hover:underline">주간 요약</Link>에서 볼 수 있어요.
      </p>
      <p className="text-xs text-muted-2">
        ※ 치지직·SOOP 공개 방송의 시청자 수를 1분마다 모아 계산했어요 (유튜브 방송은 넣지 않아요). 총 시청시간은 시청자 수 × 방송 시간의 합이고,
        버모아가 버튜버로 분류한 채널만 집계해요. 빠진 버튜버나 틀린 값은{" "}
        <Link href="/contact" className="underline hover:text-foreground">문의</Link>로 알려 주세요.
      </p>
    </div>
  );
}
