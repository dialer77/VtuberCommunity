// 클립 월드컵 저장 — 결과(공유 페이지용)와 클립별 합계(참가·결승·우승). 사용자·IP 는 저장하지 않는다.
import type { DatabaseSync } from "node:sqlite";

export interface WcResultRow {
  id: string;
  src: string;
  n: number;
  winner: string;
  runnerUp: string;
  semis: string[];
  createdAt: string;
}

export interface WcStat {
  videoId: string;
  plays: number;
  finals: number;
  wins: number;
}

export class WorldcupRepo {
  constructor(private readonly db: DatabaseSync) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS wc_results (
        id         TEXT PRIMARY KEY,
        nonce      TEXT NOT NULL UNIQUE,
        src        TEXT NOT NULL,
        n          INTEGER NOT NULL,
        winner     TEXT NOT NULL,
        runner_up  TEXT NOT NULL,
        semis      TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_wc_results_src ON wc_results(src, created_at);
      CREATE TABLE IF NOT EXISTS wc_stats (
        src      TEXT NOT NULL,
        video_id TEXT NOT NULL,
        plays    INTEGER NOT NULL DEFAULT 0,
        finals   INTEGER NOT NULL DEFAULT 0,
        wins     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (src, video_id)
      );
      CREATE INDEX IF NOT EXISTS idx_wc_stats_video ON wc_stats(video_id);
    `);
  }

  /** 결과 저장 + 합계. 같은 대진(nonce)으로 두 번 저장하면 false */
  saveResult(r: WcResultRow, nonce: string, candidates: string[]): boolean {
    if (this.db.prepare(`SELECT 1 FROM wc_results WHERE nonce = ?`).get(nonce)) return false;
    const up = this.db.prepare(`
      INSERT INTO wc_stats (src, video_id, plays, finals, wins) VALUES (?, ?, 1, ?, ?)
      ON CONFLICT(src, video_id) DO UPDATE SET plays = plays + 1, finals = finals + excluded.finals, wins = wins + excluded.wins
    `);
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(`INSERT INTO wc_results (id, nonce, src, n, winner, runner_up, semis, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(r.id, nonce, r.src, r.n, r.winner, r.runnerUp, JSON.stringify(r.semis), r.createdAt);
      for (const id of candidates) {
        const final = id === r.winner || id === r.runnerUp ? 1 : 0;
        up.run(r.src, id, final, id === r.winner ? 1 : 0);
      }
      this.db.exec("COMMIT");
      return true;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  getResult(id: string): WcResultRow | null {
    const r = this.db.prepare(`SELECT * FROM wc_results WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    let semis: string[] = [];
    try {
      const v = JSON.parse(String(r.semis ?? "[]"));
      if (Array.isArray(v)) semis = v.filter((x) => typeof x === "string");
    } catch {
      /* 무시 */
    }
    return {
      id: r.id as string,
      src: r.src as string,
      n: Number(r.n),
      winner: r.winner as string,
      runnerUp: r.runner_up as string,
      semis,
      createdAt: r.created_at as string,
    };
  }

  /** 많이 우승한 클립 (src 를 주면 그 월드컵만, 아니면 전체 합계) */
  topWinners(src: string | null, limit: number): WcStat[] {
    const rows = (
      src
        ? this.db
            .prepare(`SELECT video_id, plays, finals, wins FROM wc_stats WHERE src = ? AND wins > 0 ORDER BY wins DESC, finals DESC, plays ASC LIMIT ?`)
            .all(src, limit)
        : this.db
            .prepare(`
              SELECT video_id, SUM(plays) AS plays, SUM(finals) AS finals, SUM(wins) AS wins FROM wc_stats
              GROUP BY video_id HAVING SUM(wins) > 0 ORDER BY wins DESC, finals DESC, plays ASC LIMIT ?
            `)
            .all(limit)
    ) as unknown as Array<{ video_id: string; plays: number; finals: number; wins: number }>;
    return rows.map((r) => ({ videoId: r.video_id, plays: Number(r.plays), finals: Number(r.finals), wins: Number(r.wins) }));
  }

  statFor(src: string, videoId: string): WcStat | null {
    const r = this.db.prepare(`SELECT video_id, plays, finals, wins FROM wc_stats WHERE src = ? AND video_id = ?`).get(src, videoId) as
      | { video_id: string; plays: number; finals: number; wins: number }
      | undefined;
    return r ? { videoId: r.video_id, plays: Number(r.plays), finals: Number(r.finals), wins: Number(r.wins) } : null;
  }

  /** 월드컵별 끝까지 한 횟수 */
  playCounts(): Map<string, number> {
    const rows = this.db.prepare(`SELECT src, COUNT(*) AS n FROM wc_results GROUP BY src`).all() as unknown as Array<{ src: string; n: number }>;
    return new Map(rows.map((r) => [r.src, Number(r.n)]));
  }

  totalPlays(): number {
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM wc_results`).get() as { n: number }).n);
  }
}
