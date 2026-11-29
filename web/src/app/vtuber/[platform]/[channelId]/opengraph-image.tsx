import { getChannelProfile } from "@/lib/data";
import { C, Chip, Frame, Initial, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, emojiImage, plain, platformColor, platformLabel, youtubeThumb } from "@/lib/og/card";

export const alt = "버모아 버튜버 프로필 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 버튜버 프로필 공유 카드 — 이름·플랫폼·소속/태그·버모아 기록(키리누키·노래·방송 수) + 대표 클립 썸네일 */
export default async function Image({ params }: { params: Promise<{ platform: string; channelId: string }> }) {
  const { platform, channelId } = await params;
  return cardResponse(async () => {
    const p = await getChannelProfile(platform, channelId);
    if (!p) return null;
    const tags = p.tags.slice(0, 4);
    const top = p.clips?.clips[0] ?? null;
    const [thumb, ...tagEmoji] = await Promise.all([
      top ? youtubeThumb(top.videoId, top.thumbnailUrl) : Promise.resolve(null),
      ...tags.map((t) => emojiImage(t.emoji)),
    ]);
    const name = plain(p.name, 14);
    const group = p.ytOnly?.group ? plain(p.ytOnly.group, 16) : null;
    const pf = p.ytOnly ? "YouTube" : platformLabel(p.platform);
    // 버모아가 모은 기록만 (YouTube 조회수 같은 수치는 넣지 않는다)
    const stats = [
      p.clips?.total ? `키리누키 ${p.clips.total}개` : null,
      p.songs?.total ? `노래 ${p.songs.total}곡` : null,
      // 방송 기록은 버모아 보관 기간 기준이라 적으면 오해를 사니 넉넉할 때만
      !p.ytOnly && p.broadcastCount >= 10 ? `방송 기록 ${p.broadcastCount}회` : null,
    ].filter(Boolean);

    return (
      <Frame kind="버튜버 프로필" note="방송 기록·키리누키 분류 버모아">
        <div style={{ display: "flex", gap: 40, width: "100%", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 22 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <Initial name={p.name} platform={p.platform} size={104} />
              <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <div style={{ display: "flex", fontSize: name.length > 7 ? 54 : 68, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.1 }}>
                  {name}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 26, color: C.muted }}>
                  <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: platformColor(p.ytOnly ? "youtube" : p.platform) }} />
                  <div style={{ display: "flex" }}>{group ? `${pf} · ${group}` : pf}</div>
                </div>
              </div>
            </div>
            {tags.length ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                {tags.map((t, i) => (
                  <Chip key={t.id} label={plain(t.label, 12)} emoji={tagEmoji[i]} strong={i === 0} />
                ))}
              </div>
            ) : null}
            {stats.length ? (
              <div style={{ display: "flex", fontSize: 30, fontWeight: 800, color: C.fg }}>{stats.join("  ·  ")}</div>
            ) : null}
          </div>
          {thumb ? <Thumb src={thumb} width={448} height={252} /> : null}
        </div>
      </Frame>
    );
  });
}
