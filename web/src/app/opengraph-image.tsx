import { OG_CONTENT_TYPE, OG_SIZE, cardResponse, SiteCard } from "@/lib/og/card";

export const alt = "버모아 VMOA — 지금 방송 중인 버튜버";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

/** 사이트 공통 공유 카드 (페이지별 카드가 없는 곳) */
export default async function Image() {
  return cardResponse(async () => <SiteCard />);
}
