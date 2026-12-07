// 월간 순위 기록 (/ranking/2026-11) + 프로필의 시청자 통계. 치지직·SOOP 일별 집계(channel_daily)만 쓴다 — 유튜브 수치는 순위에 넣지 않음
import type { Platform } from "../domain";
import type { PeriodRankingItem, RankingMetric, SqliteStore } from "../store/sqlite";
import { resolveChannelTags, tagById } from "../tags/catalog";

const DAY_MS = 86_400_000;
const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/** 월간 평균 시청자 순위에 넣는 최소 방송시간 — 잠깐 켠 방송이 튀지 않게 */
export const MONTH_AVG_MIN_HOURS = 10;

export type RankPlatform = "all" | "chzzk" | "soop";

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** 기록이 있는 달 (최근 달 먼저) */
export function rankingMonths(store: SqliteStore): string[] {
  return store.trackedMonths().map((m) => m.month);
}

/** 그 달 기간 (기록이 있는 날로 잘라서). 기록 없는 달이면 null */
function monthRange(
  store: SqliteStore,
  month: string,
): { from: string; to: string; complete: boolean; partialStart: boolean; daysTracked: number } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const t = store.trackedMonths().find((m) => m.month === month);
  if (!t) return null;
  const today = kstToday();
  const start = `${month}-01`;
  const end = monthEnd(month);
  return {
    from: t.first > start ? t.first : start,
    to: end < today ? end : today,
    complete: end < today,
    partialStart: t.first > start,
    daysTracked: t.days,
  };
}

const KEY: Record<RankingMetric, (x: PeriodRankingItem) => number> = {
  watch: (x) => x.watchHours,
  avg: (x) => x.avgViewers,
  peak: (x) => x.peakViewers,
  hours: (x) => x.liveHours,
};

function sorted(items: PeriodRankingItem[], metric: RankingMetric, platform: RankPlatform): PeriodRankingItem[] {
  let pool = platform === "all" ? items : items.filter((x) => x.platform === platform);
  if (metric === "avg") pool = pool.filter((x) => x.liveHours >= MONTH_AVG_MIN_HOURS);
  return [...pool].sort((a, b) => KEY[metric](b) - KEY[metric](a) || b.watchHours - a.watchHours);
}

function agencyOf(channelId: string, store: SqliteStore): string | null {
  for (const id of resolveChannelTags(channelId, store.lastRawTags(channelId))) {
    const t = tagById(id);
    if (t?.kind === "agency") return t.label;
  }
  return null;
}

export interface MonthlyRankingItem extends PeriodRankingItem {
  rank: number;
  /** 지난달 같은 기준 순위 (지난달 기록이 없거나 순위 밖이면 null) */
  prevRank: number | null;
  agency: string | null;
}

export interface MonthlyRanking {
  month: string;
  metric: RankingMetric;
  platform: RankPlatform;
  from: string;
  to: string;
  /** 달이 끝났는지 (false = 진행 중) */
  complete: boolean;
  /** 달 초반 기록이 빠졌는지 (집계 시작 전) */
  partialStart: boolean;
  /** 기록이 있는 날 수 */
  daysTracked: number;
  /** 이 기간에 방송한 채널 수·합계 (플랫폼 필터 적용) */
  totals: { channels: number; watchHours: number; liveHours: number; chzzk: number; soop: number };
  ranking: MonthlyRankingItem[];
  /** 기준별 1위 (요약 문단용) */
  leaders: Record<RankingMetric, { name: string; platform: Platform; channelId: string; value: number } | null>;
  months: string[];
}

export function monthlyRanking(
  store: SqliteStore,
  month: string,
  metric: RankingMetric,
  platform: RankPlatform,
  limit = 100,
): MonthlyRanking | null {
  const r = monthRange(store, month);
  if (!r) return null;
  const items = store.getRangeItems(r.from, r.to);
  const list = sorted(items, metric, platform).slice(0, limit);
  const pr = monthRange(store, prevMonth(month));
  const prev = pr
    ? new Map(sorted(store.getRangeItems(pr.from, pr.to), metric, platform).map((x, i) => [x.channelId, i + 1]))
    : null;
  const scoped = platform === "all" ? items : items.filter((x) => x.platform === platform);
  return {
    month,
    metric,
    platform,
    ...r,
    totals: {
      channels: scoped.length,
      watchHours: scoped.reduce((s, x) => s + x.watchHours, 0),
      liveHours: scoped.reduce((s, x) => s + x.liveHours, 0),
      chzzk: items.filter((x) => x.platform === "chzzk").length,
      soop: items.filter((x) => x.platform === "soop").length,
    },
    ranking: list.map((x, i) => ({ ...x, rank: i + 1, prevRank: prev?.get(x.channelId) ?? null, agency: agencyOf(x.channelId, store) })),
    leaders: Object.fromEntries(
      (["watch", "avg", "peak", "hours"] as const).map((m) => {
        const top = m === metric ? list[0] : sorted(items, m, platform)[0];
        return [m, top ? { name: top.channelName, platform: top.platform, channelId: top.channelId, value: KEY[m](top) } : null];
      }),
    ) as MonthlyRanking["leaders"],
    months: rankingMonths(store),
  };
}

/** 프로필의 시청자 통계 — 최근 30일 + 지난달(끝난 달) 순위 */
export interface ChannelStats {
  recent: { days: number; from: string; avgViewers: number; peakViewers: number; liveHours: number; watchHours: number; broadcastDays: number; rank: number | null; total: number } | null;
  lastMonth: { month: string; rank: number; total: number; avgViewers: number; peakViewers: number; liveHours: number } | null;
}

export function channelStats(store: SqliteStore, platform: Platform, channelId: string): ChannelStats | null {
  if (platform !== "chzzk" && platform !== "soop") return null;
  const today = kstToday();
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * DAY_MS).toISOString().slice(0, 10);
  const first = store.firstTrackedDate();
  const recentItems = sorted(store.getRangeItems(first && first > from ? first : from, today), "watch", "all");
  const ri = recentItems.findIndex((x) => x.channelId === channelId);
  const me = ri >= 0 ? recentItems[ri]! : null;

  let lastMonth: ChannelStats["lastMonth"] = null;
  const lm = prevMonth(today.slice(0, 7));
  const lr = monthRange(store, lm);
  if (lr) {
    const li = sorted(store.getRangeItems(lr.from, lr.to), "watch", "all");
    const k = li.findIndex((x) => x.channelId === channelId);
    if (k >= 0) lastMonth = { month: lm, rank: k + 1, total: li.length, avgViewers: li[k]!.avgViewers, peakViewers: li[k]!.peakViewers, liveHours: li[k]!.liveHours };
  }
  if (!me && !lastMonth) return null;
  return {
    recent: me
      ? {
          days: 30,
          from: first && first > from ? first : from,
          avgViewers: me.avgViewers,
          peakViewers: me.peakViewers,
          liveHours: me.liveHours,
          watchHours: me.watchHours,
          broadcastDays: me.days,
          rank: ri + 1,
          total: recentItems.length,
        }
      : null,
    lastMonth,
  };
}
