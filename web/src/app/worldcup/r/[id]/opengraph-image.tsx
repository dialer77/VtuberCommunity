import { getWorldcupResult } from "@/lib/data";
import { C, Frame, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, emojiImage, joinNames, plain, youtubeThumb } from "@/lib/og/card";

export const alt = "버모아 클립 월드컵 결과 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 월드컵 결과 공유 카드 — "OO 월드컵 우승" + 우승 클립 썸네일·제목·출연 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return cardResponse(async () => {
    const r = await getWorldcupResult(id);
    if (!r || r === "error") return null;
    const [thumb, trophy] = await Promise.all([youtubeThumb(r.winner.videoId, r.winner.thumbnailUrl), emojiImage("🏆")]);
    const who = joinNames(r.winner.vtubers.map((v) => v.name), 3);
    return (
      <Frame kind="클립 월드컵" note={`${r.n}강 · 버모아에서 나도 해 보기`}>
        <div style={{ display: "flex", gap: 40, width: "100%", alignItems: "center" }}>
          {thumb ? <Thumb src={thumb} width={560} height={315} /> : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 30, fontWeight: 800, color: C.accent }}>
              {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
              {trophy ? <img src={trophy} width={34} height={34} style={{ width: 34, height: 34 }} /> : null}
              <div style={{ display: "flex" }}>{`${plain(r.title, 22)} 우승`}</div>
            </div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, lineHeight: 1.25, letterSpacing: -1 }}>{plain(r.winner.title, 48)}</div>
            {who ? <div style={{ display: "flex", fontSize: 28, color: C.muted }}>{who}</div> : null}
          </div>
        </div>
      </Frame>
    );
  });
}
