import { getChannelProfile, getIntro } from "@/lib/data";
import { C, Frame, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, plain, platformLabel, youtubeThumb } from "@/lib/og/card";

export const alt = "버모아 입문 키리누키 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 입문 모음 공유 카드 — "OO 처음이라면" + 대표 클립 썸네일 */
export default async function Image({ params }: { params: Promise<{ platform: string; channelId: string }> }) {
  const { platform, channelId } = await params;
  return cardResponse(async () => {
    const [p, clips] = await Promise.all([getChannelProfile(platform, channelId), getIntro(platform, channelId)]);
    if (!p) return null;
    const list = Array.isArray(clips) ? clips : [];
    const first = list[0];
    const thumb = first ? await youtubeThumb(first.videoId, first.thumbnailUrl) : null;
    const name = plain(p.name, 14);
    // "대표 장면 · 레전드" → "레전드" 처럼 뒤쪽 이름만 겹치지 않게
    const reasons = [...new Set(list.map((c) => plain(c.reason.split("·").pop(), 10)).filter(Boolean))].slice(0, 5);

    return (
      <Frame kind="입문 모음" note="버모아가 고른 입문 키리누키">
        <div style={{ display: "flex", gap: 44, width: "100%", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 18 }}>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 500, color: C.muted }}>
              {platformLabel(p.platform)} 버튜버
            </div>
            <div style={{ display: "flex", flexDirection: "column", fontSize: name.length > 7 ? 64 : 80, fontWeight: 800, lineHeight: 1.12, letterSpacing: -2 }}>
              <div style={{ display: "flex", color: C.accent }}>{name}</div>
              <div style={{ display: "flex" }}>처음이라면</div>
            </div>
            <div style={{ display: "flex", fontSize: 30, color: C.muted, lineHeight: 1.4 }}>
              {list.length ? `입문 키리누키 ${list.length}개를 골랐어요` : "입문 키리누키를 모았어요"}
            </div>
            {reasons.length ? (
              <div style={{ display: "flex", fontSize: 24, color: C.muted2 }}>{reasons.join(" · ")}</div>
            ) : null}
          </div>
          {thumb ? <Thumb src={thumb} width={512} height={288} /> : null}
        </div>
      </Frame>
    );
  });
}
