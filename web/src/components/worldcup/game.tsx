"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Clip, ClipTag } from "@/types";
import { PlayVideo } from "@/components/player/play-video";
import { RemoteImage } from "@/components/remote-image";
import { ShareButton } from "@/components/share-button";

interface Cup {
  src: string;
  title: string;
  n: number;
  token: string;
  clips: Clip[];
}

/** 진행 상태 — 되돌리기를 위해 통째로 쌓는다 */
interface State {
  round: Clip[];
  idx: number;
  next: Clip[];
  semiLosers: Clip[];
  champion: Clip | null;
  runnerUp: Clip | null;
}

function roundLabel(size: number): string {
  return size === 2 ? "결승" : size === 4 ? "준결승" : `${size}강`;
}

function Contender({ clip, onPick, side }: { clip: Clip; onPick: () => void; side: "왼쪽" | "오른쪽" }) {
  const who = clip.vtubers.map((v) => v.name).join(", ");
  const tags = [clip.primaryMoment ?? clip.moments[0], clip.topic ? null : clip.category].filter((t): t is ClipTag => !!t).slice(0, 2);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border border-border bg-surface p-3">
      <PlayVideo
        video={{ id: clip.videoId, title: clip.title, channel: clip.channelTitle }}
        className="group relative block aspect-video overflow-hidden rounded-lg bg-surface-2"
      >
        <RemoteImage src={clip.thumbnailUrl} className="absolute inset-0 h-full w-full object-cover" />
        <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">▶ 미리 보기</span>
      </PlayVideo>
      <p className="text-sm font-semibold leading-snug line-clamp-2">{clip.title}</p>
      {clip.summary ? <p className="text-xs text-muted line-clamp-2">{clip.summary}</p> : null}
      <p className="flex flex-wrap items-center gap-1 text-xs text-muted-2">
        {who ? <span className="truncate">{who}</span> : null}
        {clip.topic ? <span>· {clip.topic}</span> : null}
        {tags.map((t) => (
          <span key={t.id} className="rounded-full bg-accent/10 px-1.5 py-0.5 text-[11px] text-accent">
            {t.emoji} {t.label}
          </span>
        ))}
      </p>
      <button
        type="button"
        onClick={onPick}
        aria-label={`${side} 클립 선택: ${clip.title}`}
        className="mt-auto rounded-lg bg-accent py-2.5 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90"
      >
        이 클립!
      </button>
    </div>
  );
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

/** 클립 월드컵 진행 — 두 클립 중 하나를 고르며 우승 클립까지. 끝나면 결과를 저장하고 공유 주소를 준다 */
export function WorldcupGame({ cup, replayHref }: { cup: Cup; replayHref: string }) {
  const [history, setHistory] = useState<State[]>([
    { round: cup.clips, idx: 0, next: [], semiLosers: [], champion: null, runnerUp: null },
  ]);
  const [saved, setSaved] = useState<{ id: string } | "failed" | null>(null);
  const started = useRef(false);
  const st = history[history.length - 1]!;
  const a = st.round[st.idx * 2];
  const b = st.round[st.idx * 2 + 1];

  const pick = useCallback(
    (winner: Clip, loser: Clip) => {
      setHistory((h) => {
        const cur = h[h.length - 1]!;
        const next = [...cur.next, winner];
        const semiLosers = cur.round.length === 4 ? [...cur.semiLosers, loser] : cur.semiLosers;
        if (cur.round.length === 2) {
          return [...h, { ...cur, next, semiLosers, champion: winner, runnerUp: loser }];
        }
        const last = cur.idx + 1 >= cur.round.length / 2;
        return [...h, last ? { round: next, idx: 0, next: [], semiLosers, champion: null, runnerUp: null } : { ...cur, idx: cur.idx + 1, next, semiLosers }];
      });
    },
    [],
  );

  // 키보드: ← 왼쪽, → 오른쪽
  useEffect(() => {
    if (!a || !b || st.champion) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (e.key === "ArrowLeft") pick(a, b);
      if (e.key === "ArrowRight") pick(b, a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [a, b, st.champion, pick]);

  // 끝나면 결과 저장 (한 번만)
  useEffect(() => {
    if (!st.champion || !st.runnerUp || started.current) return;
    started.current = true;
    const ranking = [st.champion.videoId, st.runnerUp.videoId, ...st.semiLosers.map((c) => c.videoId)];
    fetch("/api/worldcup/result", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: cup.token, ranking }),
    })
      .then(async (r) => (r.ok ? ((await r.json()) as { id: string }) : null))
      .then((j) => setSaved(j?.id ? { id: j.id } : "failed"))
      .catch(() => setSaved("failed"));
  }, [st.champion, st.runnerUp, st.semiLosers, cup.token]);

  if (st.champion) {
    const champ = st.champion;
    const share = typeof saved === "object" && saved ? `/worldcup/r/${saved.id}` : null;
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-sm font-semibold text-accent">🏆 {cup.title} 우승</p>
          <h2 className="text-xl font-extrabold leading-snug">{champ.title}</h2>
          {champ.vtubers.length ? <p className="text-sm text-muted">{champ.vtubers.map((v) => v.name).join(", ")}</p> : null}
        </div>
        <PlayVideo
          video={{ id: champ.videoId, title: champ.title, channel: champ.channelTitle, clip: true }}
          className="group relative block w-full aspect-video overflow-hidden rounded-xl border border-border bg-black"
        >
          <RemoteImage src={champ.thumbnailUrl} className="absolute inset-0 h-full w-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-3xl text-white">▶</span>
          </span>
        </PlayVideo>
        <div className="grid gap-2 sm:grid-cols-3">
          {st.runnerUp ? <SmallClip clip={st.runnerUp} label="준우승" /> : null}
          {st.semiLosers.map((c) => (
            <SmallClip key={c.videoId} clip={c} label="4강" />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {share ? (
            <>
              <ShareButton path={share} text={`내 ${cup.title} 우승: ${champ.title} — 버모아`} />
              <Link href={share} className="rounded-full border border-border px-3 py-1.5 text-[13px] hover:border-accent/50">
                결과 페이지
              </Link>
            </>
          ) : saved === "failed" ? (
            <span className="text-xs text-muted-2">결과를 저장하지 못했어요 (공유 주소 없음)</span>
          ) : (
            <span className="text-xs text-muted-2">결과 저장 중…</span>
          )}
          <a href={replayHref} className="rounded-full border border-border px-3 py-1.5 text-[13px] hover:border-accent/50">
            새 대진으로 다시
          </a>
          <Link href="/worldcup" className="rounded-full border border-border px-3 py-1.5 text-[13px] hover:border-accent/50">
            다른 월드컵
          </Link>
        </div>
      </div>
    );
  }

  if (!a || !b) return null;
  const total = st.round.length / 2;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-extrabold">
          {roundLabel(st.round.length)} <span className="text-sm font-semibold text-muted tabular-nums">{st.idx + 1} / {total}</span>
        </p>
        <button
          type="button"
          disabled={history.length <= 1}
          onClick={() => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h))}
          className="rounded-md px-2 py-1 text-xs text-muted hover:text-foreground disabled:opacity-40"
        >
          ↶ 되돌리기
        </button>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full bg-accent transition-all" style={{ width: `${(st.idx / total) * 100}%` }} />
      </div>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row">
        <Contender key={a.videoId} clip={a} side="왼쪽" onPick={() => pick(a, b)} />
        <div className="flex items-center justify-center text-lg font-black text-muted-2" aria-hidden>
          VS
        </div>
        <Contender key={b.videoId} clip={b} side="오른쪽" onPick={() => pick(b, a)} />
      </div>
      <p className="text-center text-xs text-muted-2">썸네일을 누르면 사이트 안에서 미리 볼 수 있어요 · 키보드 ← → 로도 고를 수 있어요</p>
    </div>
  );
}
