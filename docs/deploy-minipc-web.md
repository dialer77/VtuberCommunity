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

## 같은 미니PC의 다른 사이트 (2026-12-10 Vercel 에서 전부 옮김)

터널 `vmoa-web` 하나로 받고, 사이트마다 작업 스케줄러 작업 하나. `deploy/windows-web/setup-site.ps1` 로 등록 (사용 예는 파일 머리말).

| 주소 | 포트 | 작업 | 폴더 | 배포 방법 |
|---|---|---|---|---|
| vmoa.live · www · web | 3000 | `VMOA-Web` | `C:\vmoa-web` | VtuberCommunity push (`web/`) |
| manyage.com · www | 3001 | `Site-Lucky` (Next.js) | `C:\sites\lucky` | luckyNumberPage push → 자동 빌드·교체 |
| lab.manyage.com | 3002 | `Site-Robotics` (정적, `npm run build` → `dist`) | `C:\sites\robotics` | robotics-lab push → 자동 빌드·교체 |
| portfolio.manyage.com | 3003 | `Site-Portfolio` (정적 폴더) | `C:\sites\portfolio\site` | `92_Resume\deploy-site.ps1` (git 없음, 파일 업로드) |

- 다른 사이트 감독도 `C:\vmoa-web\run-web.ps1` · `static-server.mjs` 를 같이 쓴다 (VMOA push 로 이 둘이 바뀌면 VMOA 감독이 복사. 다른 감독은 다음 재시작 때 새 버전).
- 정적 사이트는 `static-server.mjs` 가 서비스 — 각 사이트 `vercel.json` 의 `cleanUrls`·`headers` 를 그대로 읽는다.
- lucky 데이터(로또 회차·시세 캐시)는 2026-12-11 Vercel Upstash 에서 미니PC 로컬 SQLite `C:\sites\lucky\data\kv.sqlite` 로 옮김 (`LOCAL_KV_PATH`, 두 사본이 같은 파일을 씀, 약 1,300키). Vercel 예비본은 Upstash 를 계속 쓰고 Vercel Cron 이 갱신 — Upstash 스토어 `upstash-kv-copper-candle` 은 지우지 말 것. 백업은 이 파일 복사.
- `C:\sites\lucky\web.env`: `LOCAL_KV_PATH`, `SITE_ENV=production`(IndexNow), `CRON_SECRET`, `TWELVEDATA_API_KEY`, `COINGECKO_API_KEY`. **값을 바꾸면 다시 빌드해야 한다** — 정적으로 굳은 ISR 페이지가 갱신 때 DYNAMIC_SERVER_USAGE 로 실패해 옛 페이지를 계속 냄. 무중단 재빌드: 서비스 중 사본의 `C:\sites\lucky\<active>.sha` 에 `HEAD~1` sha 를 적으면 감독이 쉬는 사본에서 빌드해 교체.
- lucky 로또 일일 동기화: 작업 `Site-Lucky-Cron` 매일 06:00 → `C:\sites\lucky\cron.ps1` → `/api/cron/lotto` (예전 Vercel Cron). 로그 `C:\sites\lucky\logs\cron.log`.
- robotics-lab 은 비공개 저장소 — GitHub 배포 키(읽기 전용, "vmoa-mini") `C:\sites\robotics\deploy_key`, `web.env` 의 `GIT_SSH_COMMAND` 로 받는다.
- www.manyage.com → manyage.com 308 은 lucky `next.config.ts` redirects 가 한다.
- manyage.com DNS 는 다른 존이라 개발 PC 인증서도 따로: `~/.cloudflared/cert-manyage.pem` (`cert.pem` = vmoa.live).
  `tools/cloudflared.exe tunnel --origincert ~/.cloudflared/cert-manyage.pem route dns --overwrite-dns vmoa-web <host>`
- `TWELVEDATA_API_KEY` 는 2026-12-10 사용자에게 받아 넣음(주식·금 실시세). `COINGECKO_API_KEY` 도 같은 날 받아 넣음. 단 무료(Demo) 키는 과거 시세를 최근 365일까지만 줘서 2015년 등을 쓰는 코인 페이지는 계속 예시값(Vercel 때도 같음) — 실시세로 바꾸려면 유료 플랜이나 다른 과거 시세 소스가 필요.

### manyage.com 을 Vercel 로 되돌리기 (모두 DNS only)

| 이름 | 종류 | 값 |
|---|---|---|
| `manyage.com` | A | `216.198.79.65` (그리고 `64.29.17.65`) |
| `www` | CNAME | `58b37f4489a26b4e.vercel-dns-017.com` |
| `lab` | CNAME | `2579e2a5ea7f82de.vercel-dns-017.com` |
| `portfolio` | CNAME | `24d3cc0132bdf682.vercel-dns-017.com` |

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
