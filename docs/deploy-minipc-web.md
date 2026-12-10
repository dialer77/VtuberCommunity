# 웹 배포 — 미니PC + Cloudflare Tunnel (2026-12-10~)

> `web/`(Next.js)을 집의 **미니PC(192.168.0.29, Intel N150 · 16GB · Windows 11 Pro)** 에서 실행하고,
> Cloudflare Tunnel `vmoa-web` 으로 `vmoa.live` · `www.vmoa.live` · `web.vmoa.live` 에 공개한다.
> API(`server/`)는 다른 PC 그대로 — [deploy-windows-tunnel.md](./deploy-windows-tunnel.md).

## 왜 옮겼나

2026-12-10 Vercel 무료(Hobby) 사용량 초과 메일. 30분 표본에서 함수 실행 555회 중 실제 방문은 몇 건뿐이고
나머지는 수집 봇(Reflectionbot, meta-webindexer, HeadlessChrome, ElevenLabs …) — 모든 페이지가 `force-dynamic` 이라
봇 요청마다 서버 렌더링 CPU 를 썼다. robots.txt 차단(`web/src/app/robots.ts`)과 함께 웹을 자체 호스팅으로 옮김.
속도는 비슷하거나 더 빠름 (첫 바이트: 홈 0.9초 vs Vercel 1.5초).

## 구성

```
방문자 → Cloudflare(프록시) → 터널 vmoa-web → 미니PC  next start :3000  → BACKEND_URL https://api.vmoa.live
                                                └ 작업 스케줄러 VMOA-Web (SYSTEM) → C:\vmoa-web\run-web.ps1
```

| 항목 | 값 |
|---|---|
| 작업 폴더 | `C:\vmoa-web` — `a\`, `b\` 저장소 사본 두 벌, `active.txt`(서비스 중인 사본), `web.env`, `logs\` |
| 환경변수 | `C:\vmoa-web\web.env`: `BACKEND_URL`, `SITE_URL`, `NEXT_PUBLIC_ADSENSE_CLIENT` (SYSTEM·Administrators 만 읽기) |
| 터널 | `vmoa-web` (`73b5c196-6d87-4fdd-8f81-d1de51f16c52`), 설정 `C:\ProgramData\vmoa-web\cloudflared\config.yml`, 서비스 `Cloudflared` |
| 터널 인증 | 개발 PC `server\data\seed\vmoa-web-tunnel.json` (git 제외 — 비밀) |
| DNS | `vmoa.live`, `www.vmoa.live`, `web.vmoa.live` → 터널 CNAME (Proxied) |
| www | `web/next.config.ts` redirects 가 `www.vmoa.live` → `https://vmoa.live` 308 |
| 원격 관리 | 개발 PC 에서 `ssh vmoa-mini` (키 `~/.ssh/vmoa_minipc_ed25519`, 미니PC 방화벽은 LAN 만 허용) |

## 자동 업데이트 (`deploy/windows-web/run-web.ps1`)

1분마다 origin/main 확인 → `web/` 이 바뀌었으면 **쉬는 사본**에서 reset → (lock 바뀌면) `npm ci` → `next build`
→ 서버를 새 사본으로 바꿔 띄우고 `/about` 200 확인 → 실패하면 이전 사본으로 되돌림.
빌드(약 30~40초, npm ci 포함 2분) 동안은 기존 버전이 응답, 교체 순간 몇 초만 끊김.
`web/` 과 상관없는 커밋은 빌드하지 않음. `deploy/windows-web/run-web.ps1` 이 바뀌면 새 스크립트로 다시 시작.

## 자주 쓰는 명령 (개발 PC)

```bash
ssh vmoa-mini 'Get-Content C:\vmoa-web\logs\supervisor.log -Tail 20 -Encoding UTF8'   # 감독 로그
ssh vmoa-mini 'Get-Content C:\vmoa-web\active.txt; Get-Content C:\vmoa-web\a.sha, C:\vmoa-web\b.sha'
ssh vmoa-mini 'Restart-Service cloudflared'                                            # 터널 재시작
ssh vmoa-mini 'Stop-ScheduledTask VMOA-Web; Start-ScheduledTask VMOA-Web'              # 감독 재시작
```

환경변수를 바꿀 때: `C:\vmoa-web\web.env` 수정 → 감독 재시작. `NEXT_PUBLIC_*` 는 빌드에 박히므로 `a.sha`/`b.sha` 를 지우고 재시작하면 다시 빌드한다.

## 처음부터 다시 설치

1. 미니PC(관리자 PowerShell, 원격 데스크톱): OpenSSH 서버 설치 + 개발 PC 키 등록 (LAN 만 허용 방화벽).
2. 개발 PC: `scp web.env server/data/seed/vmoa-web-tunnel.json deploy/windows-web/setup-web.ps1 vmoa-mini:C:/Users/yong/vmoa-setup/`
3. `ssh vmoa-mini 'cd C:\Users\yong\vmoa-setup; powershell -ExecutionPolicy Bypass -File .\setup-web.ps1 -EnvFile .\web.env -TunnelCredFile .\vmoa-web-tunnel.json'`

## Vercel 로 되돌리기 (미니PC 장애 시)

Vercel 프로젝트 `dialer77/vtuber-community` 는 예비로 그대로 두고, push 마다 자동 배포도 계속된다.
Cloudflare DNS 를 원래 값으로 바꾸면 바로 돌아간다 (둘 다 **DNS only**):

| 이름 | 종류 | 값 |
|---|---|---|
| `vmoa.live` | A | `216.198.79.1` |
| `www` | CNAME | `f3d2ad4329188041.vercel-dns-017.com` |
