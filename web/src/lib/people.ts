// 월별 생일·연도별 데뷔 페이지 — 명단 나누기·정렬·요약 문단. 버모아가 모은 생일·데뷔일만 쓴다 (지어내는 문장 없음)
import type { FactPerson } from "@/types";
import { josa } from "@/lib/summary-text";

const count = (n: number) => n.toLocaleString("ko-KR");
export const mdLabel = (mmdd: string) => `${Number(mmdd.slice(0, 2))}월 ${Number(mmdd.slice(3, 5))}일`;

/** 널리 알려진 순 — 월간 시청시간 순위가 있으면 먼저, 그다음 키리누키 수 */
export function byPopularity(a: FactPerson, b: FactPerson): number {
  const ra = a.rank ?? 10_000;
  const rb = b.rank ?? 10_000;
  return ra - rb || b.clips - a.clips || a.name.localeCompare(b.name, "ko");
}

export function profileHref(p: FactPerson): string {
  return `/vtuber/${p.vtuber.platform}/${encodeURIComponent(p.vtuber.channelId)}`;
}

/** "1" ~ "12" → 1~12, 그 밖은 null */
export function parseMonth(s: string): number | null {
  if (!/^\d{1,2}$/.test(s)) return null;
  const m = Number(s);
  return m >= 1 && m <= 12 ? m : null;
}

/** 그 달 생일 (날짜순, 같은 날은 널리 알려진 순) */
export function birthdaysInMonth(people: FactPerson[], month: number): FactPerson[] {
  const mm = String(month).padStart(2, "0");
  return people
    .filter((p) => p.birthday?.slice(0, 2) === mm)
    .sort((a, b) => a.birthday!.localeCompare(b.birthday!) || byPopularity(a, b));
}

/** 그 해 데뷔 (날짜순) */
export function debutsInYear(people: FactPerson[], year: number): FactPerson[] {
  return people
    .filter((p) => p.debutDate?.slice(0, 4) === String(year))
    .sort((a, b) => a.debutDate!.localeCompare(b.debutDate!) || byPopularity(a, b));
}

/** 데뷔 연도별 인원 (최근 연도 먼저) */
export function debutYearCounts(people: FactPerson[]): { year: number; n: number }[] {
  const m = new Map<number, number>();
  for (const p of people) if (p.debutDate) m.set(Number(p.debutDate.slice(0, 4)), (m.get(Number(p.debutDate.slice(0, 4))) ?? 0) + 1);
  return [...m.entries()].map(([year, n]) => ({ year, n })).sort((a, b) => b.year - a.year);
}

/** 연도 페이지를 검색에 내보낼 최소 인원 */
export const MIN_YEAR_PEOPLE = 3;

/** 다음 생일 날짜 (오늘 포함, YYYY-MM-DD) */
export function nextBirthday(mmdd: string, today: string): string {
  const y = Number(today.slice(0, 4));
  const fix = (yy: number) => {
    const leap = (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0;
    return mmdd === "02-29" && !leap ? `${yy}-02-28` : `${yy}-${mmdd}`;
  };
  const d = fix(y);
  return d >= today ? d : fix(y + 1);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 소속사별 인원 상위 n ("A 3명·B 2명") — 2명 이상인 소속만 */
function agencyLine(list: FactPerson[], n = 3): string | null {
  const m = new Map<string, number>();
  for (const p of list) if (p.agency) m.set(p.agency, (m.get(p.agency) ?? 0) + 1);
  const top = [...m.entries()].filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1]).slice(0, n);
  return top.length ? top.map(([a, k]) => `${a} ${k}명`).join(", ") : null;
}

/** 월별 생일 페이지 첫 문단 */
export function birthdayMonthText(month: number, list: FactPerson[], total: number, today: string): string {
  if (list.length === 0) return `${month}월에 생일인 버튜버는 아직 확인하지 못했어요. 버모아가 생일을 확인한 버튜버는 ${count(total)}명이고, 매일 조금씩 늘어나요.`;
  const out: string[] = [];
  out.push(`${month}월에 생일인 버튜버는 버모아가 생일을 확인한 ${count(total)}명 가운데 ${count(list.length)}명이에요.`);
  const first = list[0]!;
  const last = list[list.length - 1]!;
  if (list.length > 1) {
    out.push(`가장 빠른 생일은 ${mdLabel(first.birthday!)}(${first.name}), 가장 늦은 생일은 ${mdLabel(last.birthday!)}(${last.name})이에요.`);
  }
  const byDay = new Map<string, string[]>();
  for (const p of list) byDay.set(p.birthday!, [...(byDay.get(p.birthday!) ?? []), p.name]);
  const shared = [...byDay.entries()].filter(([, ns]) => ns.length > 1).slice(0, 2);
  if (shared.length) out.push(`생일이 같은 날도 있어요: ${shared.map(([d, ns]) => `${mdLabel(d)} ${ns.slice(0, 3).join("·")}`).join(", ")}.`);
  const ag = agencyLine(list);
  if (ag) out.push(`소속사로 보면 ${ag}${josa(ag, "이에요", "예요")}.`);
  const upcoming = list
    .map((p) => ({ p, d: nextBirthday(p.birthday!, today) }))
    .filter((x) => x.d.slice(5, 7) === String(month).padStart(2, "0"))
    .sort((a, b) => a.d.localeCompare(b.d))[0];
  if (upcoming) {
    const n = daysBetween(today, upcoming.d);
    // 같은 날 생일이 여럿이면 모두
    const same = list.filter((p) => p.birthday === upcoming.p.birthday).map((p) => p.name).slice(0, 3).join("·");
    out.push(n === 0 ? `오늘은 ${same}의 생일이에요.` : n <= 45 ? `다음 생일은 ${mdLabel(upcoming.p.birthday!)}(${same}, D-${n})이에요.` : "");
  }
  return out.filter(Boolean).join(" ");
}

/** 연도별 데뷔 페이지 첫 문단 */
export function debutYearText(year: number, list: FactPerson[], today: string): string {
  const out: string[] = [];
  const thisYear = Number(today.slice(0, 4));
  out.push(`${year}년에 데뷔한 버튜버 가운데 버모아가 데뷔일을 확인한 버튜버는 ${count(list.length)}명이에요.`);
  if (list.length === 0) return out[0]!;
  const byMonth = new Map<number, number>();
  for (const p of list) byMonth.set(Number(p.debutDate!.slice(5, 7)), (byMonth.get(Number(p.debutDate!.slice(5, 7))) ?? 0) + 1);
  const busiest = [...byMonth.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  if (list.length >= 4 && busiest[1] >= 2) out.push(`가장 많이 데뷔한 달은 ${busiest[0]}월(${busiest[1]}명)이에요.`);
  const ag = agencyLine(list);
  if (ag) out.push(`소속사로 보면 ${ag}${josa(ag, "이에요", "예요")}.`);
  if (year < thisYear) {
    const n = thisYear - year;
    const next = list
      .map((p) => ({ p, d: `${thisYear}-${p.debutDate!.slice(5)}` }))
      .filter((x) => x.d >= today)
      .sort((a, b) => a.d.localeCompare(b.d))[0];
    out.push(`${thisYear}년에는 모두 데뷔 ${n}주년을 맞아요.`);
    if (next) {
      const k = daysBetween(today, next.d);
      if (k <= 60) out.push(`다음 기념일은 ${mdLabel(next.d.slice(5))}(${next.p.name}, ${k === 0 ? "오늘" : `D-${k}`})이에요.`);
    }
  }
  return out.join(" ");
}
