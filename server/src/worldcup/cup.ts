// 클립 월드컵 — 키리누키 이상형 월드컵. 로그인 없이 하고, 결과는 공유 페이지(/worldcup/r/<id>)로 남긴다.
//  대진(src): all · week:<월요일> · vtuber:<platform>:<channelId> · tag:<순간> · game:<게임 이름>
//  후보는 그 대진의 좋은 클립(좋아요·같은 사건·같은 방송·대표 순간) 중에서 무작위로 뽑고, 서버가 서명한 표(token)를 같이 준다.
//  결과는 그 표의 후보 안에서만, 표 하나에 한 번만 받는다 → 지어낸 결과로 순위를 올리기 어렵게.
// 정책: 순위는 버모아 이용자의 선택 합계만 쓴다 (YouTube 조회수 같은 수치는 쓰지 않음)
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SqliteStore } from "../store/sqlite";
import type { Platform } from "../domain";
import type { ClipRow } from "../clips/store";
import { toClipOuts, type ClipOut } from "../clips/view";
import { clipTagById, MOMENT_IDS } from "../clips/vocab";
import { getGraph, gameId } from "../graph/build";
import { currentWeekStart, mondayOf } from "../weekly";

export const SIZES = [8, 16, 32] as const;
const TOKEN_TTL_MS = 3 * 3_600_000;
const SOURCES_TTL_MS = 10 * 60_000;

export type Src =
  | { kind: "all" }
  | { kind: "week"; start: string }
  | { kind: "vtuber"; platform: Platform; channelId: string }
  | { kind: "tag"; tag: string }
  | { kind: "game"; name: string };

export function parseSrc(raw: string | undefined): Src | null {
  const s = (raw ?? "").trim();
  if (s === "all") return { kind: "all" };
  let m = /^week:(\d{4}-\d{2}-\d{2})$/.exec(s);
  if (m) return { kind: "week", start: mondayOf(m[1]!) };
  m = /^vtuber:(chzzk|soop|youtube):([\w-]{1,64})$/.exec(s);
  if (m) return { kind: "vtuber", platform: m[1] as Platform, channelId: m[2]! };
  m = /^tag:([a-z_]{2,20})$/.exec(s);
  if (m && MOMENT_IDS.includes(m[1]!)) return { kind: "tag", tag: m[1]! };
  m = /^game:(.{1,60})$/.exec(s);
  if (m) return { kind: "game", name: m[1]! };
  return null;
}

export function srcKey(s: Src): string {
  switch (s.kind) {
    case "all":
      return "all";
    case "week":
      return `week:${s.start}`;
    case "vtuber":
      return `vtuber:${s.platform}:${s.channelId}`;
    case "tag":
      return `tag:${s.tag}`;
    case "game":
      return `game:${s.name}`;
  }
}

function ymdText(d: string): string {
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
}

export function srcTitle(store: SqliteStore, s: Src): string {
  switch (s.kind) {
    case "all":
      return "버튜버 키리누키 월드컵";
    case "week":
      return s.start === currentWeekStart() ? "이번 주 화제의 클립 월드컵" : `${ymdText(s.start)} 주간 클립 월드컵`;
    case "vtuber":
      return `${store.channelNames([s.channelId]).get(s.channelId) ?? "버튜버"} 클립 월드컵`;
    case "tag": {
      const t = clipTagById(s.tag);
      return `${t ? `${t.emoji} ${t.label}` : s.tag} 순간 월드컵`;
    }
    case "game":
      return `${s.name} 클립 월드컵`;
  }
}

/** 대진의 후보 풀 — 좋은 클립이 앞에 오도록 정렬 */
function pool(store: SqliteStore, s: Src): ClipRow[] {
  const c = store.clips;
  switch (s.kind) {
    case "all":
      // 좋아요·같은 사건·같은 방송이 있는 클립 (검색 노출 기준과 같은 '이야깃거리 있는' 클립)
      return c.clipsByIds(c.indexableClips(400).map((x) => x.videoId));
    case "week": {
      const from = new Date(Date.parse(`${s.start}T00:00:00+09:00`)).toISOString();
      const to = new Date(Date.parse(`${s.start}T00:00:00+09:00`) + 7 * 86_400_000).toISOString();
      const rows = c.clipsPublishedBetween(from, to, 3000);
      const groups = new Map<string, number>();
      for (const r of rows) for (const k of [r.event && `e:${r.event}`, r.sourceKey && `s:${r.sourceKey}`]) if (k) groups.set(k, (groups.get(k) ?? 0) + 1);
      const score = (r: ClipRow) =>
        r.likes * 3 +
        Math.min(groups.get(`e:${r.event}`) ?? 0, 6) * 0.6 +
        Math.min(groups.get(`s:${r.sourceKey}`) ?? 0, 6) * 0.4 +
        (r.primaryMoment && r.primaryMoment !== "funny" ? 0.5 : 0);
      return rows.sort((a, b) => score(b) - score(a));
    }
    case "vtuber":
      return c.vtuberPool({ platform: s.platform, channelId: s.channelId }, 300);
    case "tag":
      return c.listClips({ tag: s.tag, sort: "likes", limit: 300, offset: 0 }).clips;
    case "game": {
      const node = getGraph(store).nodes.get(gameId(s.name));
      return node ? c.clipsByTopicOrEvent("topic", node.key, 300, 0).clips : [];
    }
  }
}

const titleKey = (t: string) => t.replace(/\[[^\]]*\]|【[^】]*】|#\S+/g, "").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** 후보 n 개: 풀 앞쪽(좋은 클립) 3n 개 중 무작위, 한 채널은 n/4 까지, 제목이 같은 재업로드는 하나만 */
function pick(rows: ClipRow[], n: number): ClipRow[] {
  const seen = new Set<string>();
  const uniq = rows.filter((r) => {
    const k = titleKey(r.title) || r.videoId;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const top = shuffle(uniq.slice(0, n * 3));
  const rest = uniq.slice(n * 3);
  const perCh = new Map<string, number>();
  const cap = Math.max(2, Math.floor(n / 4));
  const out: ClipRow[] = [];
  for (const r of [...top, ...rest]) {
    if (out.length >= n) break;
    const k = perCh.get(r.ytChannelId) ?? 0;
    if (k >= cap) continue;
    perCh.set(r.ytChannelId, k + 1);
    out.push(r);
  }
  // 채널 제한 때문에 모자라면 남은 것으로 채운다
  for (const r of uniq) {
    if (out.length >= n) break;
    if (!out.includes(r)) out.push(r);
  }
  return shuffle(out);
}

// ---------------------------------------------------------------- 서명한 표

function secret(store: SqliteStore): string {
  let s = store.getMeta("wc_secret");
  if (!s) {
    s = randomBytes(32).toString("hex");
    store.setMeta("wc_secret", s);
  }
  return s;
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");

interface TokenBody {
  s: string;
  n: number;
  ids: string[];
  exp: number;
  nonce: string;
}

function sign(store: SqliteStore, body: TokenBody): string {
  const payload = b64(JSON.stringify(body));
  return `${payload}.${b64(createHmac("sha256", secret(store)).update(payload).digest())}`;
}

function verify(store: SqliteStore, token: string): TokenBody | null {
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const want = createHmac("sha256", secret(store)).update(payload).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenBody;
    if (typeof body.exp !== "number" || Date.now() > body.exp || !Array.isArray(body.ids)) return null;
    return body;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 공개 함수

/** 대진 하나 시작: 후보 n 개 + 서명한 표. 후보가 n 개보다 적으면 null */
export function startCup(store: SqliteStore, src: Src, n: number) {
  const rows = pick(pool(store, src), n);
  if (rows.length < n) return null;
  const key = srcKey(src);
  const ids = rows.map((r) => r.videoId);
  const token = sign(store, { s: key, n, ids, exp: Date.now() + TOKEN_TTL_MS, nonce: randomBytes(9).toString("base64url") });
  return { src: key, title: srcTitle(store, src), n, token, clips: toClipOuts(store, rows) };
}

/** 결과 저장. ranking = [우승, 준우승, 4강 둘] (8강 이상은 4개). 성공하면 공유 id */
export function finishCup(store: SqliteStore, token: string, ranking: string[]): { id: string } | { error: string } {
  const body = verify(store, token);
  if (!body) return { error: "invalid_token" };
  const need = body.n >= 4 ? 4 : 2;
  const uniq = [...new Set(ranking)];
  if (uniq.length !== ranking.length || ranking.length !== need || !ranking.every((id) => body.ids.includes(id))) {
    return { error: "invalid_ranking" };
  }
  const id = randomBytes(6).toString("base64url");
  const ok = store.worldcup.saveResult(
    { id, src: body.s, n: body.n, winner: ranking[0]!, runnerUp: ranking[1]!, semis: ranking.slice(2), createdAt: new Date().toISOString() },
    body.nonce,
    body.ids,
  );
  return ok ? { id } : { error: "already_saved" };
}

/** 공유 페이지: 결과 + 이 월드컵의 우승 순위 */
export function cupResult(store: SqliteStore, id: string) {
  const r = store.worldcup.getResult(id);
  if (!r) return null;
  const src = parseSrc(r.src);
  const rows = store.clips.clipsByIds([r.winner, r.runnerUp, ...r.semis]);
  const outs = toClipOuts(store, rows);
  const byId = new Map(outs.map((c) => [c.videoId, c]));
  const winner = byId.get(r.winner);
  if (!winner) return null; // 우승 클립이 사라졌으면 (삭제·차단) 보여 줄 것이 없음
  return {
    id: r.id,
    src: r.src,
    title: src ? srcTitle(store, src) : "클립 월드컵",
    n: r.n,
    createdAt: r.createdAt,
    winner,
    runnerUp: byId.get(r.runnerUp) ?? null,
    semis: r.semis.map((v) => byId.get(v)).filter((c): c is ClipOut => !!c),
    winnerStat: store.worldcup.statFor(r.src, r.winner),
    ranking: rankingOut(store, r.src, 5),
  };
}

/** 많이 우승한 클립 (src 없으면 전체) */
export function rankingOut(store: SqliteStore, src: string | null, limit: number) {
  const stats = store.worldcup.topWinners(src, limit * 2);
  const outs = toClipOuts(store, store.clips.clipsByIds(stats.map((s) => s.videoId)));
  const byId = new Map(outs.map((c) => [c.videoId, c]));
  return stats
    .filter((s) => byId.has(s.videoId))
    .slice(0, limit)
    .map((s) => ({ clip: byId.get(s.videoId)!, wins: s.wins, finals: s.finals, plays: s.plays }));
}

export interface CupSource {
  src: string;
  title: string;
  group: "pick" | "vtuber" | "moment" | "game";
  count: number;
  thumbs: string[];
  plays: number;
}

let sourcesCache: { at: number; list: CupSource[] } | null = null;

/** 할 수 있는 월드컵 목록 (후보 16개 이상인 대진만) */
export function cupSources(store: SqliteStore): CupSource[] {
  if (sourcesCache && Date.now() - sourcesCache.at < SOURCES_TTL_MS) return sourcesCache.list;
  const plays = store.worldcup.playCounts();
  const out: CupSource[] = [];
  const add = (s: Src, group: CupSource["group"]): boolean => {
    const rows = pool(store, s);
    if (rows.length < 16) return false;
    const key = srcKey(s);
    out.push({ src: key, title: srcTitle(store, s), group, count: rows.length, thumbs: rows.slice(0, 4).map((r) => r.videoId), plays: plays.get(key) ?? 0 });
    return true;
  };
  // 이번 주 클립이 아직 적으면(월요일 아침 등) 지난주
  const week = currentWeekStart();
  if (!add({ kind: "week", start: week }, "pick")) {
    add({ kind: "week", start: mondayOf(new Date(Date.parse(`${week}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)) }, "pick");
  }
  add({ kind: "all" }, "pick");
  for (const v of store.clips.vtubersWithClips(16).slice(0, 16)) add({ kind: "vtuber", platform: v.platform, channelId: v.channelId }, "vtuber");
  const counts = store.clips.tagCounts();
  for (const t of MOMENT_IDS.filter((t) => t !== "funny" && (counts.get(t) ?? 0) >= 16).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))) {
    add({ kind: "tag", tag: t }, "moment");
  }
  const games = [...getGraph(store).nodes.values()].filter((n) => n.type === "game").sort((a, b) => b.score - a.score).slice(0, 12);
  for (const g of games) add({ kind: "game", name: g.key }, "game");
  sourcesCache = { at: Date.now(), list: out };
  return out;
}
