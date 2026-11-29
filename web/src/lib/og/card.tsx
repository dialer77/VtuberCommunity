import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement, ReactNode } from "react";
import { PLATFORMS, type Platform } from "@/types";

/*
 * 공유 카드(OG 이미지) 공통 도우미.
 * - 1200×630 PNG. 페이지별 opengraph-image.tsx 가 데이터를 받아 cardResponse() 로 그린다.
 * - 바깥 자원(백엔드·유튜브 썸네일·이모지·글꼴)이 하나라도 실패하면 그 부분만 빼거나
 *   사이트 공통 카드로 떨어진다. 깨진 이미지(500)는 내보내지 않는다.
 * - YouTube 정책: 썸네일은 비율을 유지한 채(objectFit contain) 따로 둔 칸에만 두고 위에 아무것도 덮지 않는다.
 *   조회수 같은 YouTube 수치는 쓰지 않는다. 분류·요약은 버모아가 만든 정보라 "버모아" 표기를 항상 넣는다.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

// 다크 테마 토큰 (globals.css 와 같은 값)
export const C = {
  bg: "#0c0c12",
  surface: "#16161f",
  surface2: "#1e1e2a",
  border: "#2a2a38",
  fg: "#ececf4",
  muted: "#a8a8be",
  muted2: "#6f6f89",
  accent: "#ff4c86",
};

const FONT = "VMOA Card Sans";
const ASSET_TIMEOUT_MS = 3500;
const RENDER_TIMEOUT_MS = 9000;

// ---- 글꼴: Pretendard(OFL-1.1)에서 KS X 1001 한글 2,350자 + 영문·기호만 남긴 정적 TTF (src/lib/og/fonts/README.md)
// 없는 글자(드문 한글 등)는 next/og 가 구글 Noto Sans KR 을 그 글자만 받아 채운다. 글꼴 파일을 못 읽어도 기본 글꼴로 그린다.
type OgFont = { name: string; data: ArrayBuffer; weight: 500 | 800; style: "normal" };
let fontsPromise: Promise<OgFont[]> | null = null;
function loadFonts(): Promise<OgFont[]> {
  fontsPromise ??= (async () => {
    const dir = join(process.cwd(), "src", "lib", "og", "fonts");
    const read = async (file: string, weight: 500 | 800): Promise<OgFont | null> => {
      try {
        const buf = await readFile(join(dir, file));
        return { name: FONT, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, weight, style: "normal" };
      } catch (e) {
        console.error("[og] 글꼴을 읽지 못함", file, e);
        return null;
      }
    };
    const list = await Promise.all([read("VmoaCardSans-Medium.ttf", 500), read("VmoaCardSans-ExtraBold.ttf", 800)]);
    const ok = list.filter((f): f is OgFont => f !== null);
    // 실패했으면 다음 요청에서 다시 시도
    if (ok.length < list.length) fontsPromise = null;
    return ok;
  })();
  return fontsPromise;
}

// ---- 바깥 이미지: 직접 받아 data URI 로 넣는다 (실패하면 null → 그 칸을 빼고 그림)
async function fetchImage(url: string, accept: RegExp): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ASSET_TIMEOUT_MS), cache: "force-cache" });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!accept.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 200) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

/** 유튜브 썸네일 — 고화질(maxres, 16:9)이 있으면 그것, 없으면 주어진 주소(hqdefault 등) */
export async function youtubeThumb(videoId: string, fallbackUrl?: string | null): Promise<string | null> {
  const jpeg = /^image\/(jpeg|jpg|png)$/;
  const id = encodeURIComponent(videoId);
  return (
    (await fetchImage(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, jpeg)) ??
    (await fetchImage(fallbackUrl || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, jpeg))
  );
}

/** 분류 태그 이모지 → twemoji SVG (실패하면 null → 이모지 없이 이름만) */
export async function emojiImage(emoji: string | null | undefined): Promise<string | null> {
  if (!emoji) return null;
  const cps = [...emoji].map((ch) => ch.codePointAt(0)!.toString(16));
  // twemoji 파일 이름 규칙: ZWJ 가 없으면 FE0F(이모지 표시 선택자)를 뺀다
  const code = (emoji.includes("‍") ? cps : cps.filter((c) => c !== "fe0f")).join("-");
  return fetchImage(`https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${code}.svg`, /^image\/svg\+xml$/);
}

// 자유 글(제목·요약·이름)의 이모지는 뺀다 — 이모지를 글자로 두면 렌더러가 CDN 에서 받다가 실패할 수 있다
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️⃣]/gu;
export function plain(text: string | null | undefined, max = 120): string {
  const t = (text ?? "").replace(EMOJI_RE, "").replace(/\s+/g, " ").trim();
  return [...t].length > max ? `${[...t].slice(0, max - 1).join("").trimEnd()}…` : t;
}

export function joinNames(names: string[], max = 3): string {
  const shown = names.slice(0, max).map((n) => plain(n, 18)).filter(Boolean);
  const rest = names.length - shown.length;
  return shown.join(" · ") + (rest > 0 ? ` 외 ${rest}명` : "");
}

export function platformLabel(p: Platform | undefined | null): string {
  return p && PLATFORMS[p] ? PLATFORMS[p].label : "";
}
export function platformColor(p: Platform | undefined | null): string {
  return p && PLATFORMS[p] ? PLATFORMS[p].color : C.accent;
}

// ---- 공통 조각

/** 왼쪽 위 로고 + 오른쪽 위 종류 라벨 */
function TopBar({ kind }: { kind?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ display: "flex", width: 18, height: 18, borderRadius: 9, background: C.accent }} />
        <div style={{ display: "flex", fontSize: 32, fontWeight: 800, color: C.fg, letterSpacing: -0.5 }}>버모아</div>
        <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: C.muted2, letterSpacing: 2 }}>VMOA</div>
      </div>
      {kind ? (
        <div
          style={{
            display: "flex",
            fontSize: 24,
            fontWeight: 800,
            color: C.accent,
            border: `2px solid ${C.accent}66`,
            borderRadius: 999,
            padding: "6px 20px",
          }}
        >
          {kind}
        </div>
      ) : null}
    </div>
  );
}

/** 아래쪽 줄 — 버모아 분류 표기 + 주소 */
function BottomBar({ note }: { note?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", fontSize: 22, color: C.muted2 }}>
      <div style={{ display: "flex" }}>{note ?? "한국 버튜버 허브"}</div>
      <div style={{ display: "flex", fontWeight: 800, color: C.muted }}>vmoa.live</div>
    </div>
  );
}

/** 카드 바탕 — 위 로고, 가운데 내용, 아래 표기 */
export function Frame({ kind, note, children }: { kind?: string; note?: string; children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        padding: "44px 56px 40px",
        background: C.bg,
        backgroundImage: `radial-gradient(circle at 100% 0%, ${C.accent}26 0%, ${C.bg} 55%)`,
        color: C.fg,
        fontFamily: FONT,
        gap: 28,
      }}
    >
      <TopBar kind={kind} />
      <div style={{ display: "flex", flex: 1, minHeight: 0, width: "100%" }}>{children}</div>
      <BottomBar note={note} />
    </div>
  );
}

/** 유튜브 썸네일 칸 — 비율 유지(contain), 위에 덮는 것 없음 */
export function Thumb({ src, width, height }: { src: string; width: number; height: number }) {
  return (
    <div style={{ display: "flex", width, height, background: "#000", flexShrink: 0 }}>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img src={src} width={width} height={height} style={{ width, height, objectFit: "contain" }} />
    </div>
  );
}

/** 분류 칩 (이모지 그림 + 이름) */
export function Chip({ label, emoji, strong }: { label: string; emoji?: string | null; strong?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontSize: 26,
        fontWeight: strong ? 800 : 500,
        color: strong ? C.accent : C.fg,
        background: strong ? `${C.accent}1f` : C.surface2,
        border: `2px solid ${strong ? `${C.accent}55` : C.border}`,
        borderRadius: 999,
        padding: "8px 20px",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      {emoji ? <img src={emoji} width={28} height={28} style={{ width: 28, height: 28 }} /> : null}
      <div style={{ display: "flex" }}>{label}</div>
    </div>
  );
}

/** 이니셜 원 (프로필 이미지 대신 — 사이트의 Avatar 와 같은 모양) */
export function Initial({ name, platform, size }: { name: string; platform?: Platform | null; size: number }) {
  const color = platformColor(platform);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size / 2,
        fontSize: Math.round(size * 0.42),
        fontWeight: 800,
        color: C.fg,
        background: `linear-gradient(135deg, ${color}55, ${color}18)`,
        border: `3px solid ${color}77`,
        flexShrink: 0,
      }}
    >
      {[...plain(name, 10)][0] ?? "V"}
    </div>
  );
}

/** 사이트 공통 카드 (데이터가 없거나 그리기 실패 시). 바깥 자원을 쓰지 않는다 */
export function SiteCard({ headline, sub }: { headline?: string; sub?: string }) {
  return (
    <Frame>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 24, width: "100%" }}>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 800, letterSpacing: -2, lineHeight: 1.15 }}>
          {headline ?? "지금 방송 중인 버튜버"}
        </div>
        <div style={{ display: "flex", fontSize: 34, color: C.muted, lineHeight: 1.4 }}>
          {sub ?? "치지직·SOOP·유튜브 한국 버튜버의 실시간 방송, 키리누키, 이슈를 한 곳에서"}
        </div>
      </div>
    </Frame>
  );
}

async function render(element: ReactElement): Promise<ArrayBuffer> {
  const fonts = await loadFonts();
  const res = new ImageResponse(element, { ...OG_SIZE, fonts: fonts.length ? fonts : undefined });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      res.arrayBuffer(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("og render timeout")), RENDER_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function png(buf: ArrayBuffer, maxAge: number): Response {
  return new Response(buf, {
    headers: {
      "Content-Type": OG_CONTENT_TYPE,
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=86400`,
    },
  });
}

/**
 * 카드 그리기. build() 가 null 을 주면(데이터 없음) 사이트 공통 카드.
 * 그리다 실패해도 사이트 공통 카드로 응답한다 (공통 카드는 짧게만 캐시 — 백엔드가 돌아오면 다시 그림).
 */
export async function cardResponse(build: () => Promise<ReactElement | null>): Promise<Response> {
  try {
    const el = await build();
    if (el) return png(await render(el), 3600);
  } catch (e) {
    console.error("[og] 카드를 그리지 못해 공통 카드로 대신함", e);
  }
  try {
    return png(await render(<SiteCard />), 300);
  } catch (e) {
    console.error("[og] 공통 카드도 그리지 못함", e);
    // 최후: 404 — 미리보기는 이미지 없이 글만 보인다 (깨진 이미지보다 낫다)
    return new Response(null, { status: 404 });
  }
}
