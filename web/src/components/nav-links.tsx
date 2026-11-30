"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { ScrollRow } from "@/components/scroll-row";

// V코인(/coins)은 테스트 기능이라 메뉴에서 뺐다 — URL 로만 접근 (비공개 베타).
const LINKS = [
  { href: "/", label: "LIVE" },
  { href: "/ranking", label: "랭킹" },
  { href: "/weekly", label: "주간" },
  { href: "/clips", label: "클립" },
  { href: "/worldcup", label: "월드컵" },
  { href: "/songs", label: "노래" },
  { href: "/calendar", label: "캘린더" },
  { href: "/debut", label: "신규 데뷔" },
  { href: "/issue", label: "이슈" },
];

/**
 * 누른 메뉴의 페이지를 받는 동안 아래에 얇은 막대를 보여 준다.
 * (사이트 전체 loading.tsx 를 없앴기 때문 — 본문을 처음 HTML 에 바로 담아 검색·광고 검토 크롤러가 내용을 보게)
 */
function PendingBar() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-x-2 bottom-0.5 h-0.5 rounded-full bg-accent transition-opacity ${pending ? "opacity-100 animate-pulse" : "opacity-0"}`}
    />
  );
}

export function NavLinks() {
  const pathname = usePathname();
  return (
    <ScrollRow as="nav" className="flex items-center gap-0.5 sm:gap-1 text-[13px] sm:text-sm overflow-x-auto no-scrollbar">
      {LINKS.map((l) => {
        const active =
          l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`relative shrink-0 whitespace-nowrap px-2.5 sm:px-3 py-1.5 rounded-md transition-colors ${
              active
                ? "text-accent font-semibold bg-accent/10"
                : "text-muted hover:text-foreground hover:bg-surface-2"
            }`}
          >
            {l.label}
            <PendingBar />
          </Link>
        );
      })}
    </ScrollRow>
  );
}
