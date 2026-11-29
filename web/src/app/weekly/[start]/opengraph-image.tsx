import { getWeekly } from "@/lib/data";
import { formatCount, formatWeekRange } from "@/lib/format";
import { C, Chip, Frame, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, plain, youtubeThumb } from "@/lib/og/card";

export const alt = "버모아 이번 주 버튜버 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 주간 요약 공유 카드 — 기간 + 새 키리누키·데뷔 수 + 사건·밈 + 화제의 클립 썸네일 2개 */
export default async function Image({ params }: { params: Promise<{ start: string }> }) {
  const { start } = await params;
  return cardResponse(async () => {
    const w = await getWeekly(start);
    if (!w || w === "error") return null;
    const thumbs = (await Promise.all(w.clips.slice(0, 2).map((c) => youtubeThumb(c.clip.videoId, c.clip.thumbnailUrl)))).filter(
      (t): t is string => t !== null,
    );
    const facts = [
      `새 키리누키 ${formatCount(w.stats.clips)}개`,
      w.stats.debuts ? `신규 데뷔 ${w.stats.debuts}명` : "",
      w.stats.songs ? `새 노래 ${w.stats.songs}곡` : "",
    ].filter(Boolean);
    const tags = [...w.events.slice(0, 3).map((e) => e.name), ...w.games.slice(0, 2).map((g) => g.name)].map((t) => plain(t, 14));
    return (
      <Frame kind={w.current ? "이번 주 버튜버" : "주간 버튜버"} note="버모아 주간 요약">
        <div style={{ display: "flex", gap: 40, width: "100%", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 20 }}>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 800, letterSpacing: -2, lineHeight: 1.12 }}>
              {formatWeekRange(w.start, w.end)}
            </div>
            <div style={{ display: "flex", fontSize: 32, fontWeight: 800, color: C.accent }}>{facts.join(" · ")}</div>
            {tags.length ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {tags.map((t) => (
                  <Chip key={t} label={t} />
                ))}
              </div>
            ) : null}
          </div>
          {thumbs.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {thumbs.map((t, i) => (
                <Thumb key={i} src={t} width={352} height={198} />
              ))}
            </div>
          ) : null}
        </div>
      </Frame>
    );
  });
}
