"use client";

import { useState, useSyncExternalStore } from "react";

// Web Share API 지원 여부 (서버 렌더에서는 false → 붙은 뒤에 버튼이 생김)
const noop = () => () => {};
function useCanShare(): boolean {
  return useSyncExternalStore(
    noop,
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  );
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

const BTN =
  "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-medium hover:border-accent/50 hover:text-accent transition-colors";

/**
 * 공유 버튼 한 줄 — 휴대폰 등 Web Share API 가 되면 "공유", 늘 "링크 복사"·"X 에 공유".
 * path 는 이 페이지의 기본 주소(쿼리 없이). text 는 공유 글.
 */
export function ShareButton({ path, text, className }: { path: string; text: string; className?: string }) {
  const canShare = useCanShare();
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  const url = () => new URL(path, window.location.origin).toString();

  const share = async () => {
    try {
      await navigator.share({ title: text, text, url: url() });
    } catch {
      // 사용자가 닫은 경우 등 — 아무것도 안 함
    }
  };

  const copy = async () => {
    const text = url();
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      // 클립보드 API 가 없거나 막힌 인앱 브라우저용 예전 방식
      setCopied(legacyCopy(text) ? "ok" : "fail");
    }
    setTimeout(() => setCopied(null), 2000);
  };

  const openX = () => {
    const q = new URLSearchParams({ text, url: url() });
    window.open(`https://twitter.com/intent/tweet?${q}`, "_blank", "noopener,noreferrer,width=600,height=500");
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className ?? ""}`} aria-label="공유">
      {canShare ? (
        <button type="button" onClick={share} className={`${BTN} border-accent/40 text-accent`}>
          <span aria-hidden>↗</span> 공유
        </button>
      ) : null}
      <button type="button" onClick={copy} className={BTN} aria-live="polite">
        <span aria-hidden>🔗</span> {copied === "ok" ? "복사했어요" : copied === "fail" ? "복사하지 못했어요" : "링크 복사"}
      </button>
      <button type="button" onClick={openX} className={BTN}>
        <span aria-hidden className="font-bold">𝕏</span> X 에 공유
      </button>
    </div>
  );
}
