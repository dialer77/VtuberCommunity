<#
  미니PC에 VMOA 말고 다른 사이트 하나를 더 올린다 — 관리자 PowerShell (다시 실행해도 안전).
  setup-web.ps1 을 먼저 한 번 돌려서 C:\vmoa-web\run-web.ps1 · static-server.mjs · cloudflared 가 있어야 한다.

  git 저장소 + 자동 빌드 (run-web.ps1 감독, push 하면 1분 안에 반영)
    setup-site.ps1 -Name Site-Lucky -Root C:\sites\lucky -Port 3001 -RepoUrl https://github.com/dialer77/luckyNumberPage.git -AppDir . -HealthPath / -EnvFile .\lucky.env
    setup-site.ps1 -Name Site-Robotics -Root C:\sites\robotics -Port 3002 -RepoUrl git@github.com:dialer77/robotics-lab.git -AppDir . -Mode static -OutDir dist -HealthPath / -EnvFile .\robotics.env

  폴더 그대로 서비스 (빌드·git 없음 — 개발 PC 에서 파일을 올린다)
    setup-site.ps1 -Name Site-Portfolio -Root C:\sites\portfolio -Port 3003 -StaticDir C:\sites\portfolio\site

  터널 주소 연결은 이 스크립트가 하지 않는다 — C:\ProgramData\vmoa-web\cloudflared\config.yml 의 ingress 에 추가 후 Restart-Service cloudflared
#>
param(
  [Parameter(Mandatory = $true)][string]$Name,
  [Parameter(Mandatory = $true)][string]$Root,
  [Parameter(Mandatory = $true)][int]$Port,
  [string]$RepoUrl = '',
  [string]$AppDir = '.',
  [ValidateSet('next', 'static')][string]$Mode = 'next',
  [string]$OutDir = 'dist',
  [string]$HealthPath = '/',
  [string]$EnvFile = '',
  [string]$StaticDir = '',
  [string]$Shared = 'C:\vmoa-web'
)
$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw '관리자 권한으로 실행하세요' }
foreach ($f in @('run-web.ps1', 'static-server.mjs')) { if (-not (Test-Path (Join-Path $Shared $f))) { throw "$Shared\$f 없음 — setup-web.ps1 먼저" } }
if (-not $StaticDir -and -not $RepoUrl) { throw '-RepoUrl 또는 -StaticDir 가 필요합니다' }

New-Item -ItemType Directory -Force $Root, (Join-Path $Root 'logs') | Out-Null
& icacls $Root /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($EnvFile) { Copy-Item $EnvFile (Join-Path $Root 'web.env') -Force }

$node = 'C:\Program Files\nodejs\node.exe'
if ($StaticDir) {
  New-Item -ItemType Directory -Force $StaticDir | Out-Null
  $exe = $node
  $arg = '"{0}" --dir "{1}" --port {2}' -f (Join-Path $Shared 'static-server.mjs'), $StaticDir, $Port
} else {
  $exe = 'powershell.exe'
  $arg = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Name {1} -Root "{2}" -Port {3} -RepoUrl "{4}" -AppDir "{5}" -Mode {6} -OutDir "{7}" -HealthPath "{8}"' -f
    (Join-Path $Shared 'run-web.ps1'), $Name, $Root, $Port, $RepoUrl, $AppDir, $Mode, $OutDir, $HealthPath)
}
$action = New-ScheduledTaskAction -Execute $exe -Argument $arg -WorkingDirectory $Root
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5))
)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName $Name -Description "미니PC 사이트 $Name (port $Port) — deploy/windows-web/setup-site.ps1" `
  -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $Name
Write-Host ("OK  {0} 등록·시작 → http://127.0.0.1:{1}  (로그 {2}\logs)" -f $Name, $Port, $Root) -ForegroundColor Green
