import { getClip } from "@/lib/data";
import { C, Chip, Frame, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, emojiImage, joinNames, plain, youtubeThumb } from "@/lib/og/card";

export const alt = "버모아 키리누키 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 클립 상세 공유 카드 — 유튜브 썸네일 + 출연 버튜버 + 버모아 분류(대표 순간·게임/주제) + 한 줄 요약 */
export default async function Image({ params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params;
  return cardResponse(async () => {
    const d = await getClip(videoId);
    if (!d) return null;
    const c = d.clip;
    const moment = c.primaryMoment ?? c.moments[0] ?? null;
    const [thumb, momentEmoji, categoryEmoji] = await Promise.all([
      youtubeThumb(c.videoId, c.thumbnailUrl),
      emojiImage(moment?.emoji),
      emojiImage(c.category?.emoji),
    ]);
    const who = joinNames(c.vtubers.map((v) => v.name));
    const summary = plain(c.summary, 70);
    const title = plain(c.title, 64);
    const topic = plain(c.topic ?? c.event, 16);

    return (
      <Frame kind="키리누키" note="분류·요약 버모아 · 영상 YouTube">
        <div style={{ display: "flex", gap: 40, width: "100%", alignItems: "center" }}>
          {thumb ? <Thumb src={thumb} width={560} height={315} /> : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 20 }}>
            {who ? (
              <div style={{ display: "flex", fontSize: who.length > 16 ? 40 : 50, fontWeight: 800, color: C.accent, lineHeight: 1.2, letterSpacing: -1 }}>
                {who}
              </div>
            ) : null}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              {moment ? <Chip label={moment.label} emoji={momentEmoji} strong /> : null}
              {c.category ? <Chip label={c.category.label} emoji={categoryEmoji} /> : null}
              {topic ? <Chip label={topic} /> : null}
            </div>
            {summary ? (
              <div style={{ display: "flex", fontSize: 34, fontWeight: 800, lineHeight: 1.35, color: C.fg }}>{summary}</div>
            ) : null}
            <div
              style={{
                display: "flex",
                fontSize: summary ? 24 : 34,
                fontWeight: summary ? 500 : 800,
                lineHeight: 1.4,
                color: summary ? C.muted : C.fg,
              }}
            >
              {title}
            </div>
          </div>
        </div>
      </Frame>
    );
  });
}
