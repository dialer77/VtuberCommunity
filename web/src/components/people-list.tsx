import Link from "next/link";
import type { FactPerson } from "@/types";
import { PlatformBadge } from "@/components/platform-badge";
import { profileHref } from "@/lib/people";

/** 생일·데뷔 명단 한 줄 — 날짜 · 이름(프로필) · 플랫폼 · 소속 · 버모아 기록 */
export function PersonRow({ p, date, note }: { p: FactPerson; date: string; note?: string | null }) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5">
      <span className="w-16 shrink-0 text-sm font-bold tabular-nums text-accent">{date}</span>
      <div className="min-w-0 flex-1">
        <Link href={profileHref(p)} prefetch={false} className="font-semibold hover:text-accent transition-colors">
          {p.name}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          <PlatformBadge platform={p.vtuber.platform} />
          {p.agency ? <span>{p.agency}</span> : null}
          {p.rank ? <span>월간 시청시간 {p.rank}위</span> : null}
          {p.clips ? <span>키리누키 {p.clips.toLocaleString("ko-KR")}개</span> : null}
        </div>
      </div>
      {note ? <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">{note}</span> : null}
    </li>
  );
}

/** 칩 링크 줄 (다른 달·다른 해) */
export function ChipNav({ items, current }: { items: { href: string; label: string; n?: number; key: string }[]; current?: string }) {
  return (
    <nav className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <Link
          key={it.key}
          href={it.href}
          className={`rounded-full border px-3 py-1 text-sm transition-colors ${
            it.key === current
              ? "border-accent bg-accent text-accent-fg font-semibold"
              : "border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground"
          }`}
        >
          {it.label}
          {it.n != null ? <span className="ml-1 tabular-nums opacity-70">{it.n}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

export function FactsNotice() {
  return (
    <p className="text-xs text-muted-2">
      ※ 생일은 캐릭터(활동) 공식 생일, 데뷔일은 첫 방송·공식 데뷔일이에요. 공식 프로필·위키·기사에서 출처가 있는 값만 모았고, 실제
      생년·나이 같은 개인 정보는 다루지 않아요. 틀린 값은 <Link href="/contact" className="underline hover:text-foreground">문의</Link>로
      알려 주세요.
    </p>
  );
}
