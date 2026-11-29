import { getTopicPage } from "@/lib/data";
import { C, Frame, Thumb, cardResponse, joinNames, plain, youtubeThumb } from "@/lib/og/card";

/** 게임·사건 페이지 공유 카드 — 이름 + 키리누키 수 + 자주 나온 버튜버 + 대표 클립 썸네일 */
export function topicCard(kind: "game" | "event", name: string): Promise<Response> {
  return cardResponse(async () => {
    const d = await getTopicPage(kind, name, 2, 0);
    if (!d || d === "error") return null;
    const thumbs = (await Promise.all(d.clips.slice(0, 2).map((c) => youtubeThumb(c.videoId, c.thumbnailUrl)))).filter(
      (t): t is string => t !== null,
    );
    const label = plain(d.center.label, 20);
    const people = d.groups
      .flatMap((g) => g.items)
      .filter((it) => it.node.type === "vtuber")
      .sort((a, b) => b.weight - a.weight)
      .map((it) => it.node.label);
    const who = joinNames([...new Set(people)], 4);

    return (
      <Frame kind={kind === "game" ? "게임" : "사건·밈"} note="키리누키 분류 버모아">
        <div style={{ display: "flex", gap: 40, width: "100%", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 20 }}>
            <div style={{ display: "flex", fontSize: label.length > 10 ? 60 : 76, fontWeight: 800, letterSpacing: -2, lineHeight: 1.12 }}>
              {label}
            </div>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: C.accent }}>
              {`버튜버 키리누키 ${d.clipTotal}개`}
            </div>
            {who ? <div style={{ display: "flex", fontSize: 28, color: C.muted, lineHeight: 1.4 }}>{who}</div> : null}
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
