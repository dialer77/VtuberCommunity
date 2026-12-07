// 월간 순위 기록 (/ranking/2026-11) — 주소 해석·제목·요약 문단. 버모아가 1분마다 모은 치지직·SOOP 시청자 집계만 쓴다
import type { MonthlyRanking, RankPlatform, RankingMetric } from "@/types";

export const RANK_PLATFORMS: { id: RankPlatform; label: string; path: string }[] = [
  { id: "all", label: "전체", path: "" },
  { id: "chzzk", label: "치지직", path: "/chzzk" },
  { id: "soop", label: "SOOP", path: "/soop" },
];

export const MONTH_METRICS: { id: RankingMetric; label: string }[] = [
  { id: "watch", label: "총 시청시간" },
  { id: "avg", label: "평균 시청자" },
  { id: "peak", label: "최고 동접" },
  { id: "hours", label: "방송시간" },
];

/** 이 일수보다 적게 집계된 달은 검색에 내보내지 않음 */
export const MIN_INDEX_DAYS = 7;

/** "2026-11" 만 통과 */
export function parseMonthKey(s: string): string | null {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null;
}

export function parseRankPlatform(s: string | undefined): RankPlatform | null {
  if (s === undefined) return "all";
  return s === "chzzk" || s === "soop" ? s : null;
}

export function parseMetric(s: string | undefined): RankingMetric {
  return s === "avg" || s === "peak" || s === "hours" ? s : "watch";
}

/** 지금 KST 달 "YYYY-MM" */
export function currentKstMonth(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 7);
}

export const monthLabel = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5, 7))}월`;
const dayLabel = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const platformWord = (p: RankPlatform) => (p === "chzzk" ? "치지직 " : p === "soop" ? "SOOP " : "");

export function monthlyPath(month: string, platform: RankPlatform, metric: RankingMetric = "watch"): string {
  const base = `/ranking/${month}${RANK_PLATFORMS.find((x) => x.id === platform)!.path}`;
  return metric === "watch" ? base : `${base}?metric=${metric}`;
}

export function monthlyTitle(month: string, platform: RankPlatform): string {
  return `${monthLabel(month)} ${platformWord(platform)}버튜버 시청자 순위`;
}

const count = (n: number) => Math.round(n).toLocaleString("ko-KR");

/** 시간 표시: 1시간 미만은 분, 100시간 이상은 정수 */
export function hoursText(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}분`;
  return `${h >= 100 ? count(h) : h.toFixed(1)}시간`;
}

/** 첫 문단 */
export function monthlySummary(r: MonthlyRanking): string {
  const out: string[] = [];
  const pf = platformWord(r.platform);
  const where = r.platform === "all" ? "치지직·SOOP" : pf.trim();
  const range = `${Number(r.from.slice(8, 10))}일부터 ${Number(r.to.slice(8, 10))}일까지`;
  const split = r.platform === "all" ? ` (치지직 ${count(r.totals.chzzk)}명, SOOP ${count(r.totals.soop)}명)` : "";
  out.push(
    `${monthLabel(r.month)} ${range} ${where}에서 방송한 버튜버 ${count(r.totals.channels)}명${split}의 시청자 수를 1분마다 모아 집계한 ${r.complete ? "" : "중간 "}순위예요.`,
  );
  // 서버가 웹보다 늦게 배포되면 leaders 가 없을 수 있음
  const L: Partial<MonthlyRanking["leaders"]> = r.leaders ?? {};
  const w = r.ranking.slice(0, 3);
  if (r.metric === "watch" && w.length) {
    out.push(`총 시청시간은 ${w.map((x, i) => `${i + 1}위 ${x.channelName}(${hoursText(x.watchHours)})`).join(", ")} 순이에요.`);
  } else if (L.watch) {
    out.push(`총 시청시간 1위는 ${L.watch.name}(${hoursText(L.watch.value)})이에요.`);
  }
  const more: string[] = [];
  if (L.avg) more.push(`평균 시청자 1위는 ${L.avg.name}(${count(L.avg.value)}명)`);
  if (L.peak) more.push(`최고 동접 1위는 ${L.peak.name}(${count(L.peak.value)}명)`);
  if (L.hours) more.push(`가장 오래 방송한 버튜버는 ${L.hours.name}(${hoursText(L.hours.value)})`);
  if (more.length) out.push(`${more.join(", ")}이에요.`);
  out.push(`이 기간 버튜버 방송의 총 시청시간은 ${count(r.totals.watchHours)}시간, 총 방송시간은 ${count(r.totals.liveHours)}시간이에요.`);
  return out.join(" ");
}

/** 집계 범위 안내 (진행 중·초반 누락) */
export function monthlyNotes(r: MonthlyRanking): string[] {
  const out: string[] = [];
  if (!r.complete) out.push(`${dayLabel(r.to)}까지 집계한 중간 순위예요. 달이 끝나면 순위가 확정돼요.`);
  if (r.partialStart) out.push(`버모아는 ${dayLabel(r.from)}부터 집계해서 그 전 기록은 빠져 있어요.`);
  if (r.metric === "avg") out.push("평균 시청자는 이 달에 10시간 이상 방송한 채널만 집계해요.");
  return out;
}
