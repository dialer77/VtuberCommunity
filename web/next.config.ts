import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // www → 대표 주소 (미니PC 자체 호스팅에서는 Vercel 도메인 리다이렉트가 없으므로 여기서 처리)
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.vmoa.live" }],
        destination: "https://vmoa.live/:path*",
        permanent: true,
      },
    ];
  },
  env: {
    // 로그인에 필요한 값이 모두 있어야 로그인 UI 를 켠다 (lib/auth.ts 의 authEnabled 와 같은 조건). 빌드 시점에 고정되므로 값을 넣은 뒤 재배포 필요
    NEXT_PUBLIC_AUTH_ENABLED:
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.NEXTAUTH_SECRET &&
      process.env.INTERNAL_SECRET
        ? "1"
        : "",
  },
};

export default nextConfig;
