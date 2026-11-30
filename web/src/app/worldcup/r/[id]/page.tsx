import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Clip } from "@/types";
import { getWorldcupResult } from "@/lib/data";
import { PlayVideo } from "@/components/player/play-video";
import { RemoteImage } from "@/components/remote-image";
import { ShareButton } from "@/components/share-button";
import { ClipNotice } from "@/components/clip-card";
import { formatDate } from "@/lib/format";
import { playHref } from "@/lib/worldcup";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

const who = (c: Clip) => c.vtubers.map((v) => v.name).join(", ");

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const r = await getWorldcupResult(id);
  if (!r || r === "error") return { title: "클립 월드컵 결과", robots: { index: false, follow: true } };
  return {
    title: `${r.title} 우승: ${r.winner.title}`,
    description: `${r.n}강 클립 월드컵 결과 — 우승 ${who(r.winner) ? `${who(r.winner)}의 ` : ""}"${r.winner.title}". 나도 해 보고 내 우승 클립을 공유해 보세요.`,
    // 결과 페이지는 공유용 — 검색에는 월드컵 목록만
    robots: { index: false, follow: true },
  };
}

function SmallClip({ clip, label }: { clip: Clip; label: string }) {
  return (
    <Link href={`/clips/${clip.videoId}`} className="group flex min-w-0 items-center gap-2 rounded-lg border border-border bg-surface p-2 hover:border-accent/60">
      <span className="relative block aspect-video w-24 shrink-0 overflow-hidden rounded bg-surface-2">
        <RemoteImage src={clip.thumbnailUrl} className="absolute inset-0 h-full w-full object-cover" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold text-accent">{label}</span>
        <span className="block text-xs leading-snug line-clamp-2 group-hover:text-accent">{clip.title}</span>
      </span>
    </Link>
  );
}

export default async function WorldcupResultPage({ params }: { params: Params }) {
  const { id } = await params;
  const r = await getWorldcupResult(id);
  if (r === "error") {
    return <div className="max-w-3xl mx-auto py-12 text-center text-muted">결과를 불러오지 못했어요. 잠시 뒤에 다시 와 주세요.</div>;
  }
  if (!r) notFound();
  const w = r.winner;

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6">
      <Link href="/worldcup" className="text-sm text-muted hover:text-accent transition-colors w-fit">
        ← 클립 월드컵
      </Link>
      <header className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm font-semibold text-accent">
          🏆 {r.title} · {r.n}강 우승
        </p>
        <h1 className="text-xl font-extrabold leading-snug">{w.title}</h1>
        {who(w) ? <p className="text-sm text-muted">{who(w)}</p> : null}
        <p className="text-xs text-muted-2">{formatDate(r.createdAt)}의 결과</p>
      </header>

      <PlayVideo
        video={{ id: w.videoId, title: w.title, channel: w.channelTitle, clip: true }}
        className="group relative block w-full aspect-video overflow-hidden rounded-xl border border-border bg-black"
      >
        <RemoteImage src={w.thumbnailUrl} className="absolute inset-0 h-full w-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-3xl text-white transition-transform group-hover:scale-110">▶</span>
        </span>
      </PlayVideo>

      {r.winnerStat && r.winnerStat.wins > 1 ? (
        <p className="text-center text-sm text-muted">
          이 클립은 이 월드컵에서 지금까지 <b className="text-foreground">{r.winnerStat.wins}번</b> 우승했어요 (결승 {r.winnerStat.finals}번).
        </p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3">
        {r.runnerUp ? <SmallClip clip={r.runnerUp} label="준우승" /> : null}
        {r.semis.map((c) => (
          <SmallClip key={c.videoId} clip={c} label="4강" />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link href={playHref(r.src, r.n)} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-accent-fg hover:opacity-90">
          나도 해 보기
        </Link>
        <ShareButton path={`/worldcup/r/${r.id}`} text={`${r.title} 우승: ${w.title} — 버모아`} />
      </div>

      {r.ranking.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-bold">이 월드컵에서 많이 우승한 클립</h2>
          <ol className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
            {r.ranking.map((x, i) => (
              <li key={x.clip.videoId} className="border-b border-border last:border-b-0">
                <Link href={`/clips/${x.clip.videoId}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2">
                  <span className="w-5 text-right font-bold tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{x.clip.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">🏆 {x.wins}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <ClipNotice />
    </div>
  );
}
