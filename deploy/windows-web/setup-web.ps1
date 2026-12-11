<#
  VMOA 웹(Next.js) 미니PC 설치 — 관리자 PowerShell 에서 1회 (다시 실행해도 안전).

    powershell -ExecutionPolicy Bypass -File setup-web.ps1 -EnvFile <web.env> -TunnelCredFile <vmoa-web-tunnel.json>

  하는 일
    1. Node·Git 확인, SYSTEM 계정이 저장소를 다룰 수 있게 git safe.directory 등록
    2. C:\vmoa-web 준비 — 감독 스크립트 복사, web.env 저장 (Administrators·SYSTEM 만 읽기)
    3. 절전 끔
    4. cloudflared 설치 + 터널 서비스 (web.vmoa.live · vmoa.live · www.vmoa.live → localhost:3000, api.vmoa.live → 4000(백엔드), manyage.com 사이트들 → 3001~3003)
    5. 작업 스케줄러 'VMOA-Web' 등록·시작 (첫 빌드는 감독이 한다 — N150 기준 몇 분)
#>
param(
  [string]$Root = 'C:\vmoa-web',
  [int]$Port = 3000,
  [Parameter(Mandatory = $true)][string]$EnvFile,
  [string]$TunnelCredFile = '',
  # 'host' = VMOA 포트, 'host=port' = 같은 터널로 받는 다른 사이트 (setup-site.ps1 로 올린 것)
  [string[]]$Hosts = @('web.vmoa.live', 'vmoa.live', 'www.vmoa.live', 'api.vmoa.live=4000',
    'manyage.com=3001', 'www.manyage.com=3001', 'lab.manyage.com=3002', 'portfolio.manyage.com=3003'),
  [string]$RepoUrl = 'https://github.com/dialer77/VtuberCommunity.git'
)
$ErrorActionPreference = 'Stop'
function Step($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Ok($m) { Write-Host "  OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  !!  $m" -ForegroundColor Yellow }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw '관리자 권한으로 실행하세요' }

Step 'Node · Git'
$node = 'C:\Program Files\nodejs\node.exe'
if (-not (Test-Path $node)) {
  winget install --id OpenJS.NodeJS.LTS -e --scope machine --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
}
if (-not (Test-Path $node)) { throw 'Node 설치 실패' }
Ok ('node {0}' -f (& $node -v))
$git = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
if (-not $git) { throw 'git 이 없습니다 — winget install Git.Git' }
$safe = @(& $git config --system --get-all safe.directory 2>$null)
if ($safe -notcontains '*') { & $git config --system --add safe.directory '*' }
Ok 'git safe.directory (SYSTEM 계정용)'

Step "작업 폴더 $Root"
New-Item -ItemType Directory -Force $Root, (Join-Path $Root 'logs') | Out-Null
$slotA = Join-Path $Root 'a'
if (-not (Test-Path (Join-Path $slotA '.git'))) { & $git clone --quiet $RepoUrl $slotA }
& $git -C $slotA fetch --quiet origin main
& $git -C $slotA reset --hard --quiet origin/main
Copy-Item (Join-Path $slotA 'deploy\windows-web\run-web.ps1') (Join-Path $Root 'run-web.ps1') -Force
Copy-Item $EnvFile (Join-Path $Root 'web.env') -Force
& icacls (Join-Path $Root 'web.env') /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
Ok '감독 스크립트 · web.env'

Step '절전 끄기'
& powercfg /change standby-timeout-ac 0
& powercfg /change hibernate-timeout-ac 0
& powercfg /hibernate off 2>$null
Ok '전원 연결 시 절전·최대 절전 안 함'

if ($TunnelCredFile) {
  Step 'Cloudflare 터널'
  $cf = (Get-Command cloudflared.exe -ErrorAction SilentlyContinue).Source
  foreach ($c in @("${env:ProgramFiles}\cloudflared\cloudflared.exe", "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe")) { if (-not $cf -and (Test-Path $c)) { $cf = $c } }
  if (-not $cf) {
    winget install --id Cloudflare.cloudflared -e --scope machine --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
    foreach ($c in @("${env:ProgramFiles}\cloudflared\cloudflared.exe", "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe")) { if (-not $cf -and (Test-Path $c)) { $cf = $c } }
  }
  if (-not $cf) { throw 'cloudflared 설치 실패' }
  Ok $cf
  $cred = Get-Content $TunnelCredFile -Raw -Encoding UTF8 | ConvertFrom-Json
  $tid = [string]$cred.TunnelID
  if (-not $tid) { throw '터널 인증 파일이 아닙니다 (TunnelID 없음)' }
  $cfDir = Join-Path $env:ProgramData 'vmoa-web\cloudflared'
  New-Item -ItemType Directory -Force $cfDir | Out-Null
  $credDst = Join-Path $cfDir "$tid.json"
  Copy-Item $TunnelCredFile $credDst -Force
  $lines = @("tunnel: $tid", "credentials-file: $credDst", 'ingress:')
  foreach ($h in $Hosts) {
    $name, $p = $h -split '=', 2
    if (-not $p) { $p = $Port }
    $lines += "  - hostname: $name"; $lines += "    service: http://localhost:$p"
  }
  $lines += '  - service: http_status:404'
  $cfg = Join-Path $cfDir 'config.yml'
  [IO.File]::WriteAllText($cfg, (($lines -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding($false)))
  & icacls $cfDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
  if (-not (Get-Service cloudflared -ErrorAction SilentlyContinue)) {
    # cloudflared 는 안내 문구를 stderr 로 내서, Stop 모드면 성공해도 오류로 멈춘다
    $ErrorActionPreference = 'Continue'
    & $cf service install *> $null
    $ErrorActionPreference = 'Stop'
    if (-not (Get-Service cloudflared -ErrorAction SilentlyContinue)) {
      New-Service -Name 'Cloudflared' -DisplayName 'Cloudflared agent' -StartupType Automatic -BinaryPathName ('"{0}"' -f $cf) | Out-Null
    }
  }
  Stop-Service cloudflared -Force -ErrorAction SilentlyContinue
  Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\Cloudflared' -Name ImagePath -Value ('"{0}" --config "{1}" tunnel run' -f $cf, $cfg)
  Set-Service cloudflared -StartupType Automatic
  & sc.exe failure Cloudflared reset= 86400 actions= restart/10000/restart/10000/restart/60000 | Out-Null
  Start-Service cloudflared
  Ok ('터널 {0} → {1}' -f $tid.Substring(0, 8), ($Hosts -join ', '))
}

Step "작업 스케줄러 'VMOA-Web'"
$TaskName = 'VMOA-Web'
$script = Join-Path $Root 'run-web.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Root "{1}" -Port {2}' -f $script, $Root, $Port)
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5))
)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName $TaskName -Description 'VMOA 웹(Next.js) 감독 — deploy/windows-web/run-web.ps1' `
  -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Ok '등록·시작 — 첫 빌드 진행 상황: Get-Content C:\vmoa-web\logs\supervisor.log -Wait'
