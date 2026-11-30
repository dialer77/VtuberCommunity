// 클립 월드컵 결과 → 백엔드 (로그인 없음). 백엔드가 서명한 표를 확인하고, 한 곳에서 너무 많이 오면 막는다
const BACKEND = process.env.BACKEND_URL ?? "http://localhost:4000";

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 4000) return Response.json({ error: "too_large" }, { status: 413 });
  // 너무 많이 보내는 곳을 막는 데만 쓴다 (저장하지 않음)
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  try {
    const res = await fetch(`${BACKEND}/api/worldcup/results`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-client-ip": ip },
      body: text,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "backend_unavailable" }, { status: 502 });
  }
}
