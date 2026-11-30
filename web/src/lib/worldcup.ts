// 클립 월드컵 주소 도우미

/** 월드컵 하기 주소 (src = all · week:<월요일> · vtuber:<platform>:<id> · tag:<순간> · game:<이름>) */
export function playHref(src: string, n = 16): string {
  return `/worldcup/play?src=${encodeURIComponent(src)}&n=${n}`;
}

export const WORLDCUP_SIZES = [8, 16, 32] as const;
