import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL ?? "http://localhost:3000";

// 검색 유입이 없고 페이지만 대량으로 긁어 가는 봇 — Vercel 무료 사용량(함수 실행·CPU)을 대부분 차지해서 막는다 (2026-12-10).
// 구글·빙·네이버(Yeti)·다음 같은 검색엔진과 링크 미리보기(facebookexternalhit 등)는 그대로 둔다
const BLOCKED_BOTS = [
  "Reflectionbot",
  "meta-webindexer",
  "meta-externalagent",
  "ElevenlabsCrawler",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "Bytespider",
  "CCBot",
  "DataForSeoBot",
  "BLEXBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: BLOCKED_BOTS, disallow: "/" },
      { userAgent: "*", allow: "/" },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
