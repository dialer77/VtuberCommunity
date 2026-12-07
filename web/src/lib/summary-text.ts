// 데이터로 만든 요약 문단 — 프로필·주간 요약 첫머리. 버모아가 모은 방송 기록·키리누키 분류만 쓴다 (지어내는 문장 없음)
import { PLATFORMS, type ChannelProfile, type WeeklySummary } from "@/types";
import { profileTopics } from "@/lib/seo";

/** 끝 글자에 받침이 있으면 a, 없으면 b. 한글·숫자가 아니면 "a(b)" */
export function josa(word: string, a: string, b: string): string {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? a : b;
  // 숫자: 영·일·삼·육·칠·팔 받침 있음 / 이·사·오·구 없음
  if (/[0-9]/.test(ch)) return "013678".includes(ch) ? a : b;
  return `${a}(${b})`;
}

const md = (mmdd: string) => `${Number(mmdd.slice(0, 2))}월 ${Number(mmdd.slice(3, 5))}일`;
const ymd = (d: string) => `${Number(d.slice(0, 4))}년 ${md(d.slice(5))}`;
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
const count = (n: number) => n.toLocaleString("ko-KR");
/** "A·B·C" + 끝 조사 */
const list = (items: string[], a: string, b: string) => `${items.join("·")}${josa(items[items.length - 1] ?? "", a, b)}`;

/** 프로필 첫머리 "버모아 요약" — 몇 문장으로 */
export function profileSummary(p: ChannelProfile): string {
  const out: string[] = [];
  const name = p.name;
  const agency = p.tags.find((t) => t.kind === "agency")?.label;

  if (p.ytOnly) {
    out.push(`${name}${josa(name, "은", "는")} ${p.ytOnly.group ? `${p.ytOnly.group} 소속으로 ` : ""}유튜브에서 활동하는 ${p.ytOnly.region === "foreign" ? "해외 " : ""}버튜버예요.`);
  } else {
    out.push(`${name}${josa(name, "은", "는")} ${PLATFORMS[p.platform].label}에서 방송하는 ${agency ? `${agency} 소속 ` : ""}버튜버예요.`);
  }

  const f = p.facts;
  if (f?.birthday && f?.debutDate) out.push(`생일은 ${md(f.birthday)}이고, ${ymd(f.debutDate)}에 데뷔했어요.`);
  else if (f?.birthday) out.push(`생일은 ${md(f.birthday)}이에요.`);
  else if (f?.debutDate) out.push(`${ymd(f.debutDate)}에 데뷔했어요.`);

  if (!p.ytOnly) {
    const topics = profileTopics(p.broadcasts, 3).map((t) => t.label);
    const last = p.broadcasts[0];
    const lastDay = last ? (last.day ?? (last.startedAt ? kstDay(last.startedAt) : null)) : null;
    if (p.isLive) out.push(`지금 방송 중이에요${topics.length ? `. 최근에는 주로 ${list(topics, "을", "를")} 방송했어요` : ""}.`);
    else if (topics.length && lastDay) out.push(`최근에는 주로 ${list(topics, "을", "를")} 방송했고, 마지막 방송은 ${md(lastDay.slice(5))}이에요.`);
    else if (lastDay) out.push(`마지막 방송은 ${md(lastDay.slice(5))}이에요.`);
    if (p.broadcastCount > 0) {
      out.push(`버모아가 기록한 방송은 ${count(p.broadcastCount)}회, 최고 동시 시청자는 ${count(p.peakViewers)}명이에요.`);
    }
    const r = p.stats?.recent;
    if (r) {
      out.push(
        r.rank && r.rank <= 300
          ? `최근 30일 평균 시청자는 ${count(r.avgViewers)}명이고, 총 시청시간은 버튜버 가운데 ${r.rank}위예요.`
          : `최근 30일 평균 시청자는 ${count(r.avgViewers)}명이에요.`,
      );
    }
  }

  const c = p.clips;
  if (c && c.total > 0) {
    const moments = c.traits.filter((t) => t.kind === "moment").slice(0, 2).map((t) => `'${t.label}'`);
    const games = c.topics.slice(0, 2).map((t) => t.topic);
    let s = `팬들이 만든 키리누키는 ${count(c.total)}개가 모였어요.`;
    if (moments.length && games.length) s += ` 클립에서는 ${moments.join("·")} 같은 순간이 많고, ${games.join("·")} 클립이 특히 자주 올라와요.`;
    else if (moments.length) s += ` 클립에서는 ${moments.join("·")} 같은 순간이 많아요.`;
    else if (games.length) s += ` ${games.join("·")} 클립이 특히 자주 올라와요.`;
    out.push(s);
    const co = (c.coStars ?? []).slice(0, 3).map((x) => x.name);
    if (co.length) out.push(`클립에 자주 함께 나오는 버튜버는 ${list(co, "이에요", "예요")}.`);
  }

  if (p.songs && p.songs.total > 0) out.push(`공식 유튜브 채널에 커버·오리지널 노래 ${count(p.songs.total)}곡이 있어요.`);
  if (f?.next) out.push(`다음 기념일은 ${f.next.label}${f.next.dDay === 0 ? "(오늘)" : `(D-${f.next.dDay})`}이에요.`);
  return out.join(" ");
}

/** 주간 요약 첫머리 문단 */
export function weeklySummaryText(w: WeeklySummary): string {
  const out: string[] = [];
  const range = `${md(w.start.slice(5))}부터 ${md(w.end.slice(5))}까지`;
  out.push(
    w.current
      ? `이번 주(${range})에는 지금까지 키리누키 ${count(w.stats.clips)}개가 새로 올라왔어요.`
      : `${range} 한 주 동안 키리누키 ${count(w.stats.clips)}개가 새로 올라왔어요.`,
  );
  const ev = w.events.slice(0, 2);
  if (ev.length) out.push(`가장 많이 다뤄진 사건·밈은 ${ev.map((e) => `'${e.name}'(클립 ${e.count}개)`).join(", ")}였어요.`);
  const games = w.games.slice(0, 3);
  if (games.length) out.push(`게임·콘텐츠는 ${games.map((g) => `${g.name}(${g.count}개)`).join("·")} 클립이 많았어요.`);
  const duo = w.duos[0];
  if (duo) out.push(`가장 자주 같이 나온 조합은 ${duo.a.name} × ${duo.b.name}(함께 나온 클립 ${duo.count}개)였어요.`);
  const [r1, r2, r3] = w.ranking;
  if (r1) {
    const rest = [r2, r3].filter((r): r is NonNullable<typeof r> => !!r).map((r) => r.name);
    out.push(
      `치지직·SOOP 총 시청시간은 ${r1.name}${josa(r1.name, "이", "가")} ${count(r1.watchHours)}시간으로 가장 많았${rest.length ? `고, ${list(rest, "이", "가")} 뒤를 이었어요` : "어요"}.`,
    );
  }
  if (w.debuts.length) {
    const names = w.debuts.slice(0, 3).map((d) => d.name);
    out.push(`새로 데뷔한 버튜버는 ${w.debuts.length}명이에요 (${names.join("·")}${w.debuts.length > 3 ? " 등" : ""}).`);
  }
  const people = new Set(w.anniversaries.map((a) => a.name)).size;
  if (people) out.push(`생일·데뷔 기념일을 맞은 버튜버는 ${people}명이에요.`);
  if (w.stats.songs) out.push(`공식 채널에는 새 노래 ${w.stats.songs}곡이 올라왔어요.`);
  return out.join(" ");
}
