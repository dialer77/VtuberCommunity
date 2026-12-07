import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getChannelProfile, getGraphNode } from "@/lib/data";
import { MindMap } from "@/components/mind-map";
import { Avatar } from "@/components/avatar";
import { PlatformBadge } from "@/components/platform-badge";
import { formatCount, formatDate, formatDateTime, formatYmd } from "@/lib/format";
import { FavoriteButton } from "@/components/auth/favorite-button";
import { YoutubeLiveBox, YoutubeVideos } from "@/components/youtube-videos";
import { ClipGrid, ClipNotice, ClipTagChip } from "@/components/clip-card";
import { PlayAllSongs, SongGrid, SongNotice } from "@/components/song-card";
import { SocialLinksRow, SocialTab } from "@/components/profile-social";
import { ShareButton } from "@/components/share-button";
import { isIndexableProfile, profileDescription, profileTopics } from "@/lib/seo";
import { profileSummary } from "@/lib/summary-text";
import { PLATFORMS, type ChannelProfile } from "@/types";

export const dynamic = "force-dynamic";

type Params = Promise<{ platform: string; channelId: string }>;
type Search = Promise<{ tab?: string; kind?: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { platform, channelId } = await params;
  const p = await getChannelProfile(platform, channelId);
  if (!p) return { title: "스트리머를 찾을 수 없음" };
  const description = profileDescription(p);
  const title = p.ytOnly
    ? `${p.name} (YouTube) 노래·영상·클립`
    : p.stats?.recent
      ? `${p.name} 시청자수·방송 통계 (${PLATFORMS[p.platform].label})`
      : `${p.name} (${PLATFORMS[p.platform].label}) 방송 기록·클립`;
  return {
    title,
    description,
    // ?tab= 등은 같은 페이지 — 기본 주소 하나로 모은다
    alternates: { canonical: `/vtuber/${p.platform}/${encodeURIComponent(p.channelId)}` },
    // 방송 기록이 거의 없는 채널은 검색 노출에서 뺀다 (빈약한 페이지가 많으면 사이트 평가에 불리)
    robots: isIndexableProfile(p) ? undefined : { index: false, follow: true },
    openGraph: { title, description, type: "profile" },
  };
}

export default async function VtuberProfilePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const [{ platform, channelId }, { tab, kind }] = await Promise.all([params, searchParams]);
  const p = await getChannelProfile(platform, channelId);
  if (!p) notFound();
  const yt = p.youtube ?? null;
  const clips = p.clips ?? null;
  const songs = p.songs ?? null;
  const social = p.social ?? null;
  const hasMap = (p.graphDegree ?? 0) > 0;
  // 유튜브 전용 버튜버는 방송 기록이 없다 → 공식 영상(또는 노래·키리누키)이 첫 탭
  const ytOnly = p.ytOnly ?? null;
  type Tab = "history" | "videos" | "songs" | "clips" | "sns" | "map";
  const firstTab: Tab = ytOnly ? (yt ? "videos" : songs ? "songs" : "clips") : "history";
  const activeTab: Tab =
    tab === "videos" && yt
      ? "videos"
      : tab === "songs" && songs
        ? "songs"
        : tab === "clips" && clips
          ? "clips"
          : tab === "sns" && social
            ? "sns"
            : tab === "map" && hasMap
              ? "map"
              : firstTab;
  const egoMap = activeTab === "map" ? await getGraphNode(`v:${p.platform}:${p.channelId}`) : null;
  const songKind = kind === "cover" || kind === "original" ? kind : undefined;
  const shownSongs = songs ? songs.songs.filter((s) => !songKind || s.kind === songKind) : [];
  const base = `/vtuber/${p.platform}/${p.channelId}`;
  const topics = profileTopics(p.broadcasts);
  // 구조화 데이터 (검색엔진용) — 공식 채널 주소를 sameAs 로
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    name: ytOnly ? `${p.name} 노래·영상·클립` : `${p.name} 방송 기록·클립`,
    url: `${process.env.SITE_URL ?? ""}${base}`,
    mainEntity: {
      "@type": "Person",
      name: p.name,
      description: profileDescription(p),
      sameAs: [p.channelUrl, ...(yt ? [yt.url] : [])],
    },
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Link
        href="/"
        className="text-sm text-muted hover:text-accent transition-colors w-fit"
      >
        ← LIVE
      </Link>

      {/* 헤더 */}
      <header className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-4">
          <Avatar name={p.name} platform={p.platform} size={56} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-extrabold tracking-tight truncate">
                {p.name}
              </h1>
              <PlatformBadge platform={p.platform} />
              {p.isLive ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-live px-2 py-0.5 text-[11px] font-bold text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted-2">
                  오프라인
                </span>
              )}
            </div>
            {ytOnly ? (
              <p className="mt-1.5 text-xs text-muted-2">
                {ytOnly.group ? <span className="text-muted">{ytOnly.group} · </span> : null}
                유튜브에서 활동하는 버튜버{ytOnly.region === "foreign" ? " (해외)" : ""}
              </p>
            ) : null}
            {p.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {p.tags.map((t) => (
                  <Link
                    key={t.id}
                    href={`/search?tag=${t.id}`}
                    title={`${t.label} 버튜버 모두 보기`}
                    className="text-[11px] rounded-full bg-accent/10 text-accent px-1.5 py-0.5 hover:bg-accent/20 transition-colors"
                  >
                    {t.emoji} {t.label}
                  </Link>
                ))}
              </div>
            ) : null}
            {p.facts ? <FactsLine facts={p.facts} /> : null}
            {topics.length > 0 ? (
              <p className="mt-1.5 text-xs text-muted-2">
                주로 하는 방송{" "}
                <span className="text-muted">{topics.map((t) => t.label).join(" · ")}</span>
              </p>
            ) : null}
          </div>
          <FavoriteButton target={{ platform: p.platform, channelId: p.channelId, channelName: p.name }} />
        </div>

        {ytOnly ? (
          <a
            href={p.channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-border text-sm font-semibold px-3 py-2 text-center hover:border-accent/60 transition-colors"
          >
            YouTube 채널 방문 →
          </a>
        ) : p.isLive ? (
          <div className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
            <p className="text-sm font-medium line-clamp-1">
              {p.currentTitle ?? "방송 중"}
            </p>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted tabular-nums">
                시청자 {formatCount(p.currentViewers ?? 0)}명
              </span>
              <a
                href={p.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md bg-accent text-accent-fg text-sm font-semibold px-3 py-1.5 hover:opacity-90 transition-opacity"
              >
                🔴 지금 방송 보러가기
              </a>
            </div>
          </div>
        ) : (
          <a
            href={p.channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-border text-sm font-semibold px-3 py-2 text-center hover:border-accent/60 transition-colors"
          >
            채널 방문 →
          </a>
        )}
        {social ? <SocialLinksRow social={social} /> : null}
        {yt ? <YoutubeLiveBox yt={yt} /> : null}
      </header>
      <ShareButton path={base} text={`${p.name} — 버모아`} />

      {/* 버모아 요약 — 모은 방송 기록·키리누키 분류로 만든 문단 */}
      <section aria-label="버모아 요약" className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-4">
        <p className="text-xs font-bold text-muted">버모아 요약</p>
        <p className="text-[15px] leading-relaxed">{profileSummary(p)}</p>
        <p className="text-[11px] text-muted-2">버모아가 모은 방송 기록과 키리누키 분류로 자동으로 정리한 내용이라 실제와 다를 수 있어요.</p>
      </section>

      {/* 큐레이션 정보 */}
      {p.curated.bio || p.curated.schedule || p.curated.links?.length ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
          {p.curated.bio ? (
            <p className="text-[15px] leading-relaxed">{p.curated.bio}</p>
          ) : null}
          {p.curated.schedule ? (
            <p className="text-sm">
              <span className="text-muted-2">방송 스케줄</span>{" "}
              <span className="font-medium">{p.curated.schedule}</span>
            </p>
          ) : null}
          {p.curated.links?.length ? (
            <div className="flex flex-wrap gap-2">
              {p.curated.links.map((l) => (
                <a
                  key={l.url}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm rounded-full bg-surface-2 px-3 py-1 text-accent hover:underline"
                >
                  {l.label} ↗
                </a>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 통계 (유튜브 전용 버튜버는 방송 수치를 모으지 않는다 — 노래·클립 수만) */}
      {ytOnly ? (
        <section className="grid grid-cols-3 gap-3">
          <StatBox label="공식 노래" value={`${formatCount(songs?.total ?? 0)}곡`} />
          <StatBox label="키리누키" value={`${formatCount(clips?.total ?? 0)}개`} />
          <StatBox label="버모아 등록" value={formatDate(p.firstSeenAt)} />
        </section>
      ) : (
        <section className="grid grid-cols-3 gap-3">
          <StatBox label="최고 동접" value={`${formatCount(p.peakViewers)}명`} />
          <StatBox label="관측 방송" value={`${formatCount(p.broadcastCount)}회`} />
          <StatBox label="감지일" value={formatDate(p.firstSeenAt)} />
        </section>
      )}
      {p.stats ? <ViewerStats name={p.name} stats={p.stats} platform={p.platform} /> : null}

      {/* 탭: 이전 방송 기록 · 공식 영상(유튜브 채널이 연결됐을 때) · 노래 · 키리누키(클립이 있을 때) */}
      {yt || clips || songs || social || hasMap ? (
        <nav className="flex flex-wrap gap-2" aria-label="프로필 탭">
          {ytOnly ? null : <TabLink href={base} active={activeTab === "history"} label="이전 방송 기록" />}
          {yt ? (
            <TabLink
              href={firstTab === "videos" ? base : `${base}?tab=videos`}
              active={activeTab === "videos"}
              label={`공식 영상${yt.videos.length ? ` ${yt.videos.length}` : ""}`}
            />
          ) : null}
          {songs ? (
            <TabLink href={firstTab === "songs" ? base : `${base}?tab=songs`} active={activeTab === "songs"} label={`노래 ${songs.total}`} />
          ) : null}
          {clips ? (
            <TabLink href={firstTab === "clips" ? base : `${base}?tab=clips`} active={activeTab === "clips"} label={`키리누키 ${clips.total}`} />
          ) : null}
          {social ? <TabLink href={`${base}?tab=sns`} active={activeTab === "sns"} label="SNS·팬아트" /> : null}
          {hasMap ? <TabLink href={`${base}?tab=map`} active={activeTab === "map"} label="관계도" /> : null}
        </nav>
      ) : null}

      {activeTab === "videos" && yt ? (
        <section className="flex flex-col gap-3" aria-label="공식 영상">
          <YoutubeVideos yt={yt} ytOnly={!!ytOnly} />
        </section>
      ) : activeTab === "map" ? (
        <section aria-label="관계도">
          {egoMap ? <MindMap graph={egoMap} narrow /> : <p className="text-sm text-muted-2">관계도를 불러오지 못했어요.</p>}
        </section>
      ) : activeTab === "sns" && social ? (
        <section aria-label="SNS·팬아트">
          <SocialTab social={social} name={p.name} />
        </section>
      ) : activeTab === "songs" && songs ? (
        <section className="flex flex-col gap-4" aria-label="노래">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[
                { id: undefined, label: `전체 ${songs.total}` },
                { id: "cover" as const, label: `커버 ${songs.cover}` },
                { id: "original" as const, label: `오리지널 ${songs.original}` },
              ]
                .filter((o) => !o.id || (o.id === "cover" ? songs.cover : songs.original) > 0)
                .map((o) => (
                  <Link
                    key={o.label}
                    href={`${base}?tab=songs${o.id ? `&kind=${o.id}` : ""}`}
                    scroll={false}
                    className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                      songKind === o.id
                        ? "border-accent bg-accent text-accent-fg font-semibold"
                        : "border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground"
                    }`}
                  >
                    {o.label}
                  </Link>
                ))}
            </div>
            <PlayAllSongs songs={shownSongs} />
          </div>
          <SongGrid songs={shownSongs} narrow showVtuber={false} />
          {songs.total > songs.songs.length ? (
            <Link href={`/songs?v=${p.platform}:${p.channelId}`} className="w-fit text-sm text-accent hover:underline">
              노래 {songs.total}곡 모두 보기 →
            </Link>
          ) : null}
          <SongNotice />
        </section>
      ) : activeTab === "clips" && clips ? (
        <section className="flex flex-col gap-4" aria-label="키리누키">
          {clips.total >= 6 ? (
            <Link
              href={`${base}/intro`}
              className="flex items-center justify-between rounded-xl border border-accent/50 bg-accent/5 px-4 py-3 hover:bg-accent/10 transition-colors"
            >
              <span>
                <span className="block font-bold">{p.name} 처음이라면</span>
                <span className="text-xs text-muted">명장면·좋아요·자주 하는 게임을 골고루 고른 입문 키리누키</span>
              </span>
              <span className="text-accent">→</span>
            </Link>
          ) : null}
          {clips.traits.length || clips.topics.length ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
              <p className="text-xs font-bold text-muted">클립으로 본 {p.name} (버모아 분류)</p>
              {clips.traits.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {clips.traits.map((t) => (
                    <ClipTagChip key={t.id} tag={t} count={t.count} href={`/clips?tag=${t.id}&v=${p.platform}:${p.channelId}`} />
                  ))}
                </div>
              ) : null}
              {clips.topics.length ? (
                <p className="text-sm text-muted">
                  자주 나오는 것: <span className="text-foreground">{clips.topics.map((t) => t.topic).join(" · ")}</span>
                </p>
              ) : null}
            </div>
          ) : null}
          {clips.coStars?.length ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
              <p className="text-xs font-bold text-muted">클립에 자주 함께 나오는 버튜버</p>
              <div className="flex flex-wrap gap-1.5">
                {clips.coStars.map((v) => (
                  <Link
                    key={`${v.platform}:${v.channelId}`}
                    href={`/vtuber/${v.platform}/${v.channelId}?tab=clips`}
                    className="rounded-full border border-border px-2.5 py-0.5 text-[13px] text-muted hover:border-accent/50 hover:text-foreground transition-colors"
                  >
                    {v.name} <span className="text-muted-2 tabular-nums">{v.count}</span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
          <ClipGrid clips={clips.clips} narrow />
          {clips.total > clips.clips.length ? (
            <Link href={`/clips?v=${p.platform}:${p.channelId}`} className="w-fit text-sm text-accent hover:underline">
              클립 {clips.total}개 모두 보기 →
            </Link>
          ) : null}
          <ClipNotice />
        </section>
      ) : (
      <section className="flex flex-col gap-3">
        {yt || clips || songs || social || hasMap ? null : <h2 className="text-sm font-bold text-muted">이전 방송 기록</h2>}
        {p.broadcasts.length === 0 ? (
          <p className="text-sm text-muted-2">아직 기록된 방송이 없어요.</p>
        ) : (
          <ol className="flex flex-col rounded-xl border border-border bg-surface overflow-hidden">
            {p.broadcasts.map((b, i) => (
              <li
                key={`${b.startedAt}-${i}`}
                className="flex items-center gap-3 p-3 border-b border-border last:border-b-0"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {b.title ?? "제목 없음"}
                  </p>
                  <p className="text-xs text-muted-2">
                    {b.day ? formatYmd(b.day) : b.startedAt ? formatDateTime(b.startedAt) : "-"}
                    {b.category ? ` · ${b.category}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-muted">
                  peak {formatCount(b.peakViewers)}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-xs text-muted-2">
          ※ 방송 기록·통계는 VMOA가 수집한 시점 기준이라 실제와 차이가 있을 수
          있어요.
        </p>
      </section>
      )}
    </div>
  );
}

/** 생일·데뷔일 + 가까운 기념일 (30일 안이면 D-day) */
function FactsLine({ facts }: { facts: NonNullable<ChannelProfile["facts"]> }) {
  const md = (s: string) => `${Number(s.slice(0, 2))}월 ${Number(s.slice(3))}일`;
  const next = facts.next && facts.next.dDay <= 30 ? facts.next : null;
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
      {facts.birthday ? (
        <Link href={`/birthday/${Number(facts.birthday.slice(0, 2))}`} title={`${Number(facts.birthday.slice(0, 2))}월 생일 버튜버`} className="hover:text-accent">
          🎂 생일 {md(facts.birthday)}
        </Link>
      ) : null}
      {facts.debutDate ? (
        <Link href={`/debut/${facts.debutDate.slice(0, 4)}`} title={`${facts.debutDate.slice(0, 4)}년 데뷔 버튜버`} className="hover:text-accent">
          🌱 {Number(facts.debutDate.slice(0, 4))}년 {md(facts.debutDate.slice(5))} 데뷔
        </Link>
      ) : null}
      {next ? (
        <Link
          href={`/calendar?month=${next.date.slice(0, 7)}`}
          className="rounded-full bg-accent/10 px-1.5 py-0.5 font-semibold text-accent hover:bg-accent/20"
        >
          {next.label} {next.dDay === 0 ? "오늘!" : `D-${next.dDay}`}
        </Link>
      ) : null}
    </p>
  );
}

function TabLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
        active
          ? "border-accent bg-accent text-accent-fg font-semibold"
          : "border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

/** 시청자 통계 — 최근 30일 + 지난달 월간 순위 (치지직·SOOP 일별 집계) */
function ViewerStats({ name, stats, platform }: { name: string; stats: NonNullable<ChannelProfile["stats"]>; platform: ChannelProfile["platform"] }) {
  const r = stats.recent;
  const lm = stats.lastMonth;
  const h = (x: number) => (x < 1 ? `${Math.max(1, Math.round(x * 60))}분` : `${x >= 100 ? formatCount(Math.round(x)) : x.toFixed(1)}시간`);
  const monthText = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5, 7))}월`;
  return (
    <section aria-label="시청자 통계" className="flex flex-col gap-3">
      <h2 className="text-base font-bold">{name} 시청자 통계</h2>
      {r ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatBox label="평균 시청자 (30일)" value={`${formatCount(r.avgViewers)}명`} />
          <StatBox label="최고 동접 (30일)" value={`${formatCount(r.peakViewers)}명`} />
          <StatBox label="방송시간 (30일)" value={`${h(r.liveHours)} · ${r.broadcastDays}일`} />
          {r.rank && r.rank <= 300 ? <StatBox label="시청시간 순위 (30일)" value={`${r.rank}위`} /> : <StatBox label="총 시청시간 (30일)" value={h(r.watchHours)} />}
        </div>
      ) : (
        <p className="text-sm text-muted">최근 30일에는 집계된 방송이 없어요.</p>
      )}
      {lm ? (
        <p className="text-sm text-muted">
          {monthText(lm.month)}에는 평균 시청자 {formatCount(lm.avgViewers)}명, 최고 동접 {formatCount(lm.peakViewers)}명, 방송 {h(lm.liveHours)}
          {lm.rank <= 100 ? `으로 총 시청시간 ${lm.rank}위였어요` : "이었어요"}.{" "}
          <Link href={`/ranking/${lm.month}/${platform}`} className="text-accent hover:underline">
            {monthText(lm.month)} {PLATFORMS[platform].label} 버튜버 순위 보기
          </Link>
        </p>
      ) : null}
      <p className="text-[11px] text-muted-2">치지직·SOOP 공개 방송의 시청자 수를 1분마다 모아 계산했어요.</p>
    </section>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-surface px-4 py-3">
      <span className="text-xs text-muted-2">{label}</span>
      <span className="text-base font-extrabold tabular-nums tracking-tight">
        {value}
      </span>
    </div>
  );
}
