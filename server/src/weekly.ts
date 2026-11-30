// 이번 주 버튜버 — 한 주(월~일, KST) 요약. 이미 모은 데이터만으로 매주 한 장씩 자동으로 만든다.
//  눈에 띈 클립 · 사건·밈 · 많이 한 게임 · 자주 같이 나온 조합 · 시청시간 TOP · 새로 데뷔 · 기념일 · 이슈 · 새 노래
// 정책: 순위는 치지직·SOOP 방송을 버모아가 직접 모은 시청시간과 버모아 좋아요만 쓴다 (YouTube 조회수 같은 수치는 쓰지 않음)
import type { SqliteStore } from "./store/sqlite";
import type { Platform } from "./domain";
import type { ClipRow } from "./clips/store";
import { toClipOuts, type ClipOut } from "./clips/view";
import { isSpecificTopic } from "./clips/topics";
import { calendarEvents, type CalendarEvent } from "./calendar/view";
import { toSongOuts, type SongOut } from "./youtube/view";
import { getGraph, vtuberId, eventId, gameId } from "./graph/build";
import { duoHref } from "./graph/view";

const DAY = 86_400_000;
const KST = 9 * 3_600_000;

/** KST 날짜(YYYY-MM-DD) */
function kstDate(ms: number): string {
  return new Date(ms + KST).toISOString().slice(0, 10);
}

function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** 그 날짜가 속한 주의 월요일 (KST 날짜 기준) */
export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0=일
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

export function currentWeekStart(nowMs = Date.now()): string {
  return mondayOf(kstDate(nowMs));
}

/** 주 시작(월요일) → 기간. toIso 는 다음 주 월요일 0시(KST) */
function weekRange(start: string) {
  const end = addDays(start, 6);
  return {
    start,
    end,
    fromIso: new Date(Date.parse(`${start}T00:00:00+09:00`)).toISOString(),
    toIso: new Date(Date.parse(`${addDays(start, 7)}T00:00:00+09:00`)).toISOString(),
  };
}

/** 볼 수 있는 주 목록 (최신 먼저) — 일별 집계가 시작된 주부터 이번 주까지 */
export function weekStarts(store: SqliteStore, max = 104): string[] {
  const cur = currentWeekStart();
  const first = store.firstTrackedDate();
  const firstWeek = first ? mondayOf(first) : cur;
  const out: string[] = [];
  for (let w = cur; w >= firstWeek && out.length < max; w = addDays(w, -7)) out.push(w);
  return out;
}

export interface WeeklySummary {
  start: string;
  end: string;
  /** 이번 주(진행 중)인지 */
  current: boolean;
  today: string;
  stats: { clips: number; events: number; debuts: number; songs: number };
  /** 눈에 띈 클립 (좋아요·같은 사건·같은 방송이 많은 순, 한 채널·한 버튜버가 독차지하지 않게) */
  clips: { clip: ClipOut; reason: string }[];
  events: { name: string; count: number; href: string | null; videoId: string }[];
  games: { name: string; count: number; href: string | null }[];
  duos: { a: { platform: Platform; channelId: string; name: string }; b: { platform: Platform; channelId: string; name: string }; count: number; href: string | null }[];
  ranking: { platform: Platform; channelId: string; name: string; watchHours: number; liveHours: number; peakViewers: number }[];
  debuts: { name: string; agency: string | null; date: string; vtuber: { platform: Platform; channelId: string } | null }[];
  anniversaries: CalendarEvent[];
  issues: { slug: string; title: string; summary: string; date: string }[];
  songs: SongOut[];
  prev: string | null;
  next: string | null;
}

const vtKey = (v: { platform: Platform; channelId: string }) => `${v.platform}:${v.channelId}`;

/** 눈에 띈 클립 고르기 */
function pickClips(rows: ClipRow[], eventCount: Map<string, number>, sourceCount: Map<string, number>, max: number) {
  const scored = rows.map((r) => {
    const ev = r.event ? (eventCount.get(r.event) ?? 0) : 0;
    const src = r.sourceKey ? (sourceCount.get(r.sourceKey) ?? 0) : 0;
    // 버모아 좋아요 + 클립 월드컵 우승 (둘 다 이용자가 직접 고른 신호)
    let score = r.likes * 3 + Math.min(r.wcWins, 5) * 2;
    let reason = "";
    if (r.wcWins > 0) reason = `🏆 월드컵 우승 ${r.wcWins}회`;
    else if (r.likes > 0) reason = `♥ ${r.likes}`;
    if (ev >= 2) {
      score += 1.5 + Math.min(ev, 6) * 0.5;
      if (!reason) reason = `${r.event} · 클립 ${ev}개`;
    }
    if (src >= 2) {
      score += 1 + Math.min(src, 6) * 0.3;
      if (!reason) reason = `같은 방송 클립 ${src}개`;
    }
    // 대표 순간이 '웃음' 말고 뚜렷한 클립을 조금 더
    if (r.primaryMoment && r.primaryMoment !== "funny") score += 0.4;
    return { r, score, reason };
  });
  scored.sort((a, b) => b.score - a.score || b.r.publishedAt.localeCompare(a.r.publishedAt));
  const perChannel = new Map<string, number>();
  const perVtuber = new Map<string, number>();
  const perGroup = new Map<string, number>(); // 같은 사건·같은 방송은 2개까지
  const out: { r: ClipRow; reason: string }[] = [];
  for (const s of scored) {
    if (out.length >= max) break;
    const ch = perChannel.get(s.r.ytChannelId) ?? 0;
    const main = s.r.vtubers[0] ? vtKey(s.r.vtubers[0]) : null;
    const vt = main ? (perVtuber.get(main) ?? 0) : 0;
    const groups = [s.r.event ? `e:${s.r.event}` : null, s.r.sourceKey ? `s:${s.r.sourceKey}` : null].filter((x): x is string => !!x);
    if (ch >= 2 || vt >= 2 || groups.some((k) => (perGroup.get(k) ?? 0) >= 2)) continue;
    perChannel.set(s.r.ytChannelId, ch + 1);
    if (main) perVtuber.set(main, vt + 1);
    for (const k of groups) perGroup.set(k, (perGroup.get(k) ?? 0) + 1);
    out.push({ r: s.r, reason: s.reason || (s.r.topic && isSpecificTopic(s.r.topic) ? s.r.topic : "") });
  }
  return out;
}

function countBy<T>(items: T[], key: (t: T) => string | null): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function build(store: SqliteStore, start: string): WeeklySummary {
  const { end, fromIso, toIso } = weekRange(start);
  const cur = currentWeekStart();
  const today = kstDate(Date.now());
  const rows = store.clips.clipsPublishedBetween(fromIso, toIso, 3000);
  const g = getGraph(store);

  // 사건·게임·같은 방송
  const eventCount = countBy(rows, (r) => r.event || null);
  const sourceCount = countBy(rows, (r) => r.sourceKey || null);
  const firstOfEvent = new Map<string, string>();
  for (const r of rows) if (r.event && !firstOfEvent.has(r.event)) firstOfEvent.set(r.event, r.videoId);
  const events = [...eventCount.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({
      name,
      count,
      href: g.nodes.has(eventId(name)) ? `/event/${encodeURIComponent(name)}` : null,
      videoId: firstOfEvent.get(name)!,
    }));
  const games = [...countBy(rows, (r) => (isSpecificTopic(r.topic) ? r.topic : null)).entries()]
    .filter(([name, n]) => n >= 2 && g.nodes.has(gameId(name))) // 관계 그래프에 게임으로 있는 것만 (소속사 이름 등 제외)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count, href: `/game/${encodeURIComponent(name)}` as string | null }));

  // 자주 같이 나온 조합 (한 클립에 함께 나온 버튜버 쌍)
  const pairCount = new Map<string, { a: { platform: Platform; channelId: string }; b: { platform: Platform; channelId: string }; n: number }>();
  for (const r of rows) {
    const vs = [...new Map(r.vtubers.map((v) => [vtKey(v), v])).values()].slice(0, 6);
    for (let i = 0; i < vs.length; i++) {
      for (let j = i + 1; j < vs.length; j++) {
        const [a, b] = vtKey(vs[i]!) < vtKey(vs[j]!) ? [vs[i]!, vs[j]!] : [vs[j]!, vs[i]!];
        const k = `${vtKey(a)}|${vtKey(b)}`;
        const cur2 = pairCount.get(k) ?? { a, b, n: 0 };
        cur2.n++;
        pairCount.set(k, cur2);
      }
    }
  }
  const topPairs = [...pairCount.values()].filter((p) => p.n >= 2).sort((x, y) => y.n - x.n).slice(0, 8);
  const names = store.channelNames(topPairs.flatMap((p) => [p.a.channelId, p.b.channelId]));
  const duos = topPairs.map((p) => {
    const na = g.nodes.get(vtuberId(p.a.platform, p.a.channelId));
    const nb = g.nodes.get(vtuberId(p.b.platform, p.b.channelId));
    return {
      a: { ...p.a, name: names.get(p.a.channelId) ?? na?.label ?? p.a.channelId },
      b: { ...p.b, name: names.get(p.b.channelId) ?? nb?.label ?? p.b.channelId },
      count: p.n,
      href: na && nb ? duoHref(na, nb) : null,
    };
  });

  // 눈에 띈 클립
  const picked = pickClips(rows, eventCount, sourceCount, 12);
  const outs = toClipOuts(store, picked.map((p) => p.r));
  const clips = picked.map((p, i) => ({ clip: outs[i]!, reason: p.reason }));

  // 시청시간 TOP 10 (치지직·SOOP, 버모아가 직접 모은 방송)
  const ranking = store.getRangeRanking(start, end, 10).map((r) => ({
    platform: r.platform,
    channelId: r.channelId,
    name: r.channelName,
    watchHours: Math.round(r.watchHours),
    liveHours: Math.round(r.liveHours * 10) / 10,
    peakViewers: r.peakViewers,
  }));

  // 새로 데뷔 (웹 데뷔 소식 + 데뷔 방송으로 감지한 채널)
  const debutsMap = new Map<string, WeeklySummary["debuts"][number]>();
  for (const r of store.listDebutReports(false, 2000)) {
    if (r.debutDate < start || r.debutDate > end || r.debutDate > today) continue;
    const vtuber = r.platform && r.channelId ? { platform: r.platform, channelId: r.channelId } : null;
    debutsMap.set(vtuber ? vtKey(vtuber) : `name:${r.name}`, { name: r.name, agency: r.agency, date: r.debutDate, vtuber });
  }
  for (const d of store.getDebutsSince(fromIso, 0).confirmed) {
    if (d.debutAt >= toIso) continue;
    const k = vtKey(d);
    if (!debutsMap.has(k)) {
      debutsMap.set(k, { name: d.channelName, agency: d.agency ?? null, date: kstDate(Date.parse(d.debutAt)), vtuber: { platform: d.platform, channelId: d.channelId } });
    }
  }
  const debuts = [...debutsMap.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 30);

  // 기념일 (사람 기념일만 — 노래는 아래 '새 노래')
  const anniversaries = calendarEvents(store, start, end, { songs: false }).slice(0, 40);

  // 이슈 (사건 날짜, 없으면 올린 날짜 기준)
  const issues = store
    .listIssues(200)
    .map((i) => ({ i, date: i.eventDate ?? kstDate(Date.parse(i.publishedAt)) }))
    .filter((x) => x.date >= start && x.date <= end)
    .slice(0, 10)
    .map(({ i, date }) => ({ slug: i.slug, title: i.title, summary: i.summary, date }));

  // 새 노래 (공식 채널, 올린 날짜순)
  const songRows = store.youtube
    .listSongs({ limit: 400, offset: 0 })
    .songs.filter((s) => s.publishedAt >= fromIso && s.publishedAt < toIso);
  const songs = toSongOuts(store, songRows.slice(0, 12));

  const weeks = weekStarts(store);
  const idx = weeks.indexOf(start);
  return {
    start,
    end,
    current: start === cur,
    today,
    stats: { clips: rows.length, events: events.length, debuts: debuts.length, songs: songRows.length },
    clips,
    events,
    games,
    duos,
    ranking,
    debuts,
    anniversaries,
    issues,
    songs,
    prev: idx >= 0 && idx + 1 < weeks.length ? weeks[idx + 1]! : null,
    next: idx > 0 ? weeks[idx - 1]! : null,
  };
}

const cache = new Map<string, { at: number; data: WeeklySummary }>();

/** 주간 요약. start 가 없으면 이번 주. 볼 수 없는 주(미래·집계 전)는 null */
export function weeklySummary(store: SqliteStore, start?: string): WeeklySummary | null {
  const s = start && /^\d{4}-\d{2}-\d{2}$/.test(start) ? mondayOf(start) : currentWeekStart();
  if (!weekStarts(store).includes(s)) return null;
  const hit = cache.get(s);
  // 이번 주는 10분, 지난 주는 6시간 (늦게 분류된 클립·좋아요가 들어올 수 있음)
  const ttl = s === currentWeekStart() ? 10 * 60_000 : 6 * 3_600_000;
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const data = build(store, s);
  cache.set(s, { at: Date.now(), data });
  if (cache.size > 30) cache.delete(cache.keys().next().value!);
  return data;
}
