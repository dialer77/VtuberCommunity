import type { MetadataRoute } from "next";
import { getFactPeople, getIssues } from "@/lib/data";
import { MIN_YEAR_PEOPLE, birthdaysInMonth, debutYearCounts } from "@/lib/people";
import { fetchSitemapEntries } from "@/lib/backend";

const SITE = process.env.SITE_URL ?? "http://localhost:3000";

// 자동 수집 이슈가 계속 늘어나므로 빌드 시점 고정이 아니라 요청 시 생성
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 백엔드가 멈춰 있어도 사이트맵은 나가야 하므로 프로필·클립은 실패하면 뺀다
  const [issues, entries, facts] = await Promise.all([
    getIssues(),
    fetchSitemapEntries().catch(() => ({ channels: [], clips: [], topics: [], duos: [], intros: [], weeks: [] as string[], rankingMonths: [] as string[] })),
    getFactPeople(),
  ]);
  const latestIssue = issues[0]?.publishedAt;

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE}/issue`, changeFrequency: "hourly", priority: 0.9, lastModified: latestIssue },
    { url: `${SITE}/debut`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/ranking`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${SITE}/clips`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${SITE}/worldcup`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/songs`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/calendar`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/songs?kind=cover`, changeFrequency: "daily", priority: 0.5 },
    { url: `${SITE}/songs?kind=original`, changeFrequency: "daily", priority: 0.5 },
    { url: `${SITE}/about`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${SITE}/contact`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE}/terms`, changeFrequency: "yearly", priority: 0.2 },
  ];

  // 이슈 상세: 게시 시각을 lastModified 로 → 새 글이 빨리 수집되게
  const issueRoutes: MetadataRoute.Sitemap = issues.map((i) => ({
    url: `${SITE}/issue/${i.slug}`,
    lastModified: i.publishedAt,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  // 버튜버 프로필: 키리누키 3개 이상이거나 월간 시청시간 상위 300 (그 밖의 프로필도 페이지는 색인 가능, 사이트맵에서만 뺌)
  const profileRoutes: MetadataRoute.Sitemap = entries.channels.map((c) => ({
    url: `${SITE}/vtuber/${c.platform}/${encodeURIComponent(c.channelId)}`,
    lastModified: c.lastLiveAt,
    changeFrequency: "daily",
    priority: 0.6,
  }));

  // 키리누키 상세 — 색인 대상만 (버모아 좋아요·같은 사건·같은 방송이 있는 클립. 나머지는 페이지에서 noindex)
  const clipRoutes: MetadataRoute.Sitemap = entries.clips.map((c) => ({
    url: `${SITE}/clips/${encodeURIComponent(c.videoId)}`,
    lastModified: c.publishedAt,
    changeFrequency: "weekly",
    priority: 0.4,
  }));

  // 게임·사건 페이지 (클립 3개 이상)
  const topicRoutes: MetadataRoute.Sitemap = entries.topics.map((t) => ({
    url: `${SITE}/${t.kind}/${encodeURIComponent(t.name)}`,
    ...(t.lastAt ? { lastModified: t.lastAt } : {}),
    changeFrequency: "weekly",
    priority: 0.5,
  }));

  // 합방 조합 (함께 나온 클립 5개 이상) · 입문 모음 (클립 10개 이상)
  const duoRoutes: MetadataRoute.Sitemap = entries.duos.map((d) => ({ url: `${SITE}${d.path}`, changeFrequency: "weekly", priority: 0.4 }));
  const introRoutes: MetadataRoute.Sitemap = entries.intros.map((v) => ({
    url: `${SITE}/vtuber/${v.platform}/${encodeURIComponent(v.channelId)}/intro`,
    changeFrequency: "weekly",
    priority: 0.5,
  }));

  // 월별 생일 (그 달에 1명 이상) · 연도별 데뷔 (MIN_YEAR_PEOPLE 명 이상 — 페이지의 noindex 기준과 같게)
  const people = facts?.people ?? [];
  const birthdayRoutes: MetadataRoute.Sitemap = people.length
    ? [
        { url: `${SITE}/birthday`, changeFrequency: "weekly", priority: 0.7 },
        ...Array.from({ length: 12 }, (_, i) => i + 1)
          .filter((m) => birthdaysInMonth(people, m).length > 0)
          .map((m) => ({ url: `${SITE}/birthday/${m}`, changeFrequency: "weekly" as const, priority: 0.6 })),
      ]
    : [];
  const debutYearRoutes: MetadataRoute.Sitemap = debutYearCounts(people)
    .filter((x) => x.n >= MIN_YEAR_PEOPLE)
    .map((x) => ({ url: `${SITE}/debut/${x.year}`, changeFrequency: "weekly", priority: 0.6 }));

  // 이번 주 버튜버 (최근 12주) — 매주 새 페이지
  const weekRoutes: MetadataRoute.Sitemap = entries.weeks.map((w, i) => ({
    url: `${SITE}/weekly/${w}`,
    changeFrequency: i === 0 ? "daily" : "monthly",
    priority: i === 0 ? 0.8 : 0.5,
  }));

  // 월간 순위 기록 (7일 이상 집계된 달) — 전체·치지직·SOOP
  const thisMonth = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 7);
  const rankingRoutes: MetadataRoute.Sitemap = entries.rankingMonths.flatMap((m) =>
    ["", "/chzzk", "/soop"].map((p) => ({
      url: `${SITE}/ranking/${m}${p}`,
      changeFrequency: m === thisMonth ? ("daily" as const) : ("yearly" as const),
      priority: p ? 0.6 : 0.7,
    })),
  );

  return [...staticRoutes, ...rankingRoutes, ...birthdayRoutes, ...debutYearRoutes, ...weekRoutes, ...issueRoutes, ...profileRoutes, ...introRoutes, ...topicRoutes, ...duoRoutes, ...clipRoutes];
}
