import type { Metadata } from "next";
import Link from "next/link";
import type { WorldcupSource } from "@/types";
import { getWorldcupSources } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { RemoteImage } from "@/components/remote-image";
import { ClipNotice } from "@/components/clip-card";
import { formatCount } from "@/lib/format";
import { playHref } from "@/lib/worldcup";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "클립 월드컵 — 버튜버 키리누키 이상형 월드컵",
  description:
    "버튜버 키리누키 이상형 월드컵. 버튜버별·순간별·게임별 클립 16강에서 내 최애 클립을 골라 공유해 보세요. 가장 많이 우승한 클립 순위도 볼 수 있어요.",
  alternates: { canonical: "/worldcup" },
};

const GROUPS: { id: WorldcupSource["group"]; title: string }[] = [
  { id: "pick", title: "추천 월드컵" },
  { id: "vtuber", title: "버튜버별" },
  { id: "moment", title: "어떤 순간" },
  { id: "game", title: "게임·콘텐츠별" },
];

function CupCard({ s }: { s: WorldcupSource }) {
  return (
    <Link href={playHref(s.src)} className="group flex flex-col gap-2 rounded-xl border border-border bg-surface p-2.5 transition-colors hover:border-accent/60">
      <span className="grid aspect-video grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-lg bg-surface-2">
        {s.thumbs.slice(0, 4).map((v) => (
          <span key={v} className="relative block overflow-hidden">
            <RemoteImage src={`https://i.ytimg.com/vi/${v}/mqdefault.jpg`} className="absolute inset-0 h-full w-full object-cover" />
          </span>
        ))}
      </span>
      <span className="text-sm font-bold leading-snug group-hover:text-accent transition-colors">{s.title}</span>
      <span className="text-xs text-muted-2">
        후보 {formatCount(s.count)}개{s.plays ? ` · ${formatCount(s.plays)}번 플레이` : ""}
      </span>
    </Link>
  );
}

export default async function WorldcupHubPage() {
  const d = await getWorldcupSources();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="클립 월드컵"
        description="두 키리누키 중 더 좋은 쪽을 골라 우승 클립을 뽑는 이상형 월드컵이에요. 후보는 매번 버모아 분류(좋아요·같은 사건·같은 방송·대표 순간)로 고른 클립 중에서 무작위로 나와요."
      />

      {d === "error" ? (
        <p className="py-12 text-center text-muted">월드컵 목록을 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</p>
      ) : (
        <>
          {GROUPS.map((g) => {
            const list = d.sources.filter((s) => s.group === g.id);
            if (list.length === 0) return null;
            return (
              <section key={g.id} className="flex flex-col gap-3">
                <h2 className="text-base font-bold">{g.title}</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {list.map((s) => (
                    <CupCard key={s.src} s={s} />
                  ))}
                </div>
              </section>
            );
          })}

          {d.ranking.length ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-base font-bold">가장 많이 우승한 클립</h2>
              <ol className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
                {d.ranking.map((r, i) => (
                  <li key={r.clip.videoId} className="border-b border-border last:border-b-0">
                    <Link href={`/clips/${r.clip.videoId}`} className="flex items-center gap-3 px-3 py-2 hover:bg-surface-2">
                      <span className="w-5 text-right text-sm font-bold tabular-nums text-muted">{i + 1}</span>
                      <span className="relative block aspect-video w-20 shrink-0 overflow-hidden rounded bg-surface-2">
                        <RemoteImage src={r.clip.thumbnailUrl} className="absolute inset-0 h-full w-full object-cover" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{r.clip.title}</span>
                        <span className="block truncate text-xs text-muted-2">{r.clip.vtubers.map((v) => v.name).join(", ") || r.clip.channelTitle}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs tabular-nums text-muted">
                        🏆 {r.wins}
                        <span className="block text-muted-2">결승 {r.finals}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
              <p className="text-xs text-muted-2">
                지금까지 {formatCount(d.totalPlays)}번의 월드컵 결과를 모은 순위예요. 누가 골랐는지는 남기지 않고 합계만 세요.
              </p>
            </section>
          ) : null}

          <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 text-sm text-muted">
            <h2 className="font-bold text-foreground">어떻게 하나요?</h2>
            <p>월드컵을 고르면 후보 클립 16개(8강·32강도 가능)가 무작위로 나와요. 두 클립 중 더 좋은 쪽을 계속 고르면 마지막에 우승 클립이 남아요.</p>
            <p>썸네일을 누르면 사이트 안에서 바로 미리 볼 수 있고, 끝나면 결과를 공유할 수 있는 주소가 생겨요. 같은 월드컵이라도 할 때마다 대진이 달라져요.</p>
          </section>
          <ClipNotice />
        </>
      )}
    </div>
  );
}
