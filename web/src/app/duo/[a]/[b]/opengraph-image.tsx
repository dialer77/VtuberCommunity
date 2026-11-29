import { getDuo } from "@/lib/data";
import { safeDecode } from "@/components/topic-view";
import { C, Frame, Initial, OG_CONTENT_TYPE, OG_SIZE, Thumb, cardResponse, plain, youtubeThumb } from "@/lib/og/card";
import type { GraphNode } from "@/types";

export const alt = "버모아 합방 조합 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

function Person({ n }: { n: GraphNode }) {
  const name = plain(n.label, 14);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, width: 380 }}>
      <Initial name={n.label} platform={n.platform} size={88} />
      <div style={{ display: "flex", fontSize: name.length > 8 ? 36 : 46, fontWeight: 800, letterSpacing: -1 }}>{name}</div>
    </div>
  );
}

/** 합방 조합 공유 카드 — 두 버튜버 + 함께 나온 클립 수 + 같이 한 게임 + 대표 클립 썸네일 */
export default async function Image({ params }: { params: Promise<{ a: string; b: string }> }) {
  const { a, b } = await params;
  return cardResponse(async () => {
    const d = await getDuo(safeDecode(a), safeDecode(b), 3, 0);
    if (!d || d === "error") return null;
    const thumbs = (await Promise.all(d.clips.slice(0, 3).map((c) => youtubeThumb(c.videoId, c.thumbnailUrl)))).filter(
      (t): t is string => t !== null,
    );
    const games = d.games.slice(0, 3).map((g) => plain(g.node.label, 14));
    const agency = d.sameAgency[0] ? plain(d.sameAgency[0].node.label, 14) : null;
    const sub = [agency ? `같은 소속 ${agency}` : null, games.length ? `같이 한 게임 ${games.join("·")}` : null].filter(Boolean).join("  ·  ");

    return (
      <Frame kind="합방 조합" note="키리누키 공동 출연 기록 · 버모아 분류">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
            <Person n={d.a} />
            <div style={{ display: "flex", fontSize: 72, fontWeight: 800, color: C.accent }}>×</div>
            <Person n={d.b} />
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, fontSize: 38, fontWeight: 800 }}>
            <div style={{ display: "flex" }}>함께 나온 키리누키</div>
            <div style={{ display: "flex", color: C.accent, fontSize: 52 }}>{d.together}</div>
            <div style={{ display: "flex" }}>개</div>
          </div>
          {sub ? <div style={{ display: "flex", fontSize: 26, color: C.muted }}>{sub}</div> : null}
          {thumbs.length ? (
            <div style={{ display: "flex", gap: 16 }}>
              {thumbs.map((t, i) => (
                <Thumb key={i} src={t} width={200} height={113} />
              ))}
            </div>
          ) : null}
        </div>
      </Frame>
    );
  });
}
