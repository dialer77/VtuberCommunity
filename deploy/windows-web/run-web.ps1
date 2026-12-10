<#
  미니PC 웹사이트 상주 감독 — 작업 스케줄러가 SYSTEM 으로 실행 (부팅 시 + 5분마다 살아있는지 보장).
  기본값은 VMOA(C:\vmoa-web). 다른 사이트는 -Name/-Root/-Port/-RepoUrl/-AppDir/-Mode 로 같은 스크립트를 쓴다
  (Mode next = next start, static = npm run build 결과(-OutDir)를 static-server.mjs 로 서비스). 사이트 목록은 docs/deploy-minipc-web.md

  구조 (C:\vmoa-web)
    a\, b\        저장소 사본 두 벌. 하나가 서비스 중(active)이면 다른 하나에서 새 버전을 빌드한다
    active.txt    지금 서비스 중인 사본 (a / b)
    web.env       환경변수 (BACKEND_URL, SITE_URL, NEXT_PUBLIC_* …) — 빌드·실행 모두 이 값을 쓴다
    logs\         supervisor.log, web-*.log, build-*.log

  하는 일
    1) active 사본에서 `next start -p 3000` 을 띄우고, 죽으면 다시 띄운다
    2) 1분마다 origin/main 을 확인. web/ 이 바뀌었으면 쉬는 사본에서 pull → (lock 변경 시) npm ci → next build
       → 빌드 성공하면 서버를 새 사본으로 바꿔 띄우고 응답을 확인. 응답이 없으면 이전 사본으로 되돌린다
       (빌드하는 몇 분 동안은 기존 버전이 계속 응답 — 바꿔 끼우는 몇 초만 끊김)
    3) deploy/windows-web/run-web.ps1 이 바뀌면 새 스크립트를 C:\vmoa-web 에 복사하고 다시 시작
#>
param(
  [string]$Root = 'C:\vmoa-web',
  [int]$Port = 3000,
  [int]$CheckIntervalSec = 60,
  [string]$Branch = 'main',
  [string]$Name = 'VMOA-Web',
  [string]$RepoUrl = 'https://github.com/dialer77/VtuberCommunity.git',
  [string]$AppDir = 'web',            # 저장소 안 앱 폴더 ('.' = 저장소 루트). 이 폴더가 바뀐 커밋만 빌드
  [ValidateSet('next', 'static')][string]$Mode = 'next',
  [string]$OutDir = 'dist',           # static: 빌드 결과 폴더 (AppDir 기준)
  [string]$HealthPath = '/about'
)
$ErrorActionPreference = 'Continue'
$LogDir = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force $LogDir | Out-Null
$SupLog = Join-Path $LogDir 'supervisor.log'
$NodeExe = 'C:\Program Files\nodejs\node.exe'
$NpmCmd = 'C:\Program Files\nodejs\npm.cmd'
$GitExe = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
if (-not $GitExe) { $GitExe = 'C:\Program Files\Git\cmd\git.exe' }

function Write-Sup([string]$m) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
  Add-Content -Path $SupLog -Value $line -Encoding UTF8
  Write-Host $line
}

function Invoke-LogRotation {
  if ((Test-Path $SupLog) -and (Get-Item $SupLog).Length -gt 5MB) { Move-Item $SupLog "$SupLog.old" -Force }
  Get-ChildItem $LogDir -Filter 'web-*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -Skip 20 | Remove-Item -Force -ErrorAction SilentlyContinue
  Get-ChildItem $LogDir -Filter 'build-*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item -Force -ErrorAction SilentlyContinue
}

# 외부 명령 실행 — 출력은 로그 파일로, 종료코드 반환
function Invoke-Logged([string]$exe, [string[]]$argv, [string]$cwd, [string]$log) {
  Add-Content -Path $log -Value ('> {0} {1}  ({2})' -f (Split-Path $exe -Leaf), ($argv -join ' '), $cwd) -Encoding UTF8
  Push-Location $cwd
  try {
    & $exe @argv *>> $log
    return $LASTEXITCODE
  } finally { Pop-Location }
}

function Git([string]$dir, [string[]]$argv) {
  $out = & $GitExe -C $dir @argv 2>&1
  return [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($out | ForEach-Object { "$_" }) }
}

function Import-WebEnv {
  $f = Join-Path $Root 'web.env'
  if (-not (Test-Path $f)) { return }
  foreach ($l in Get-Content $f -Encoding UTF8) {
    if ($l -match '^\s*#' -or $l -notmatch '=') { continue }
    $k, $v = $l -split '=', 2
    $v = $v.Trim().Trim('"')
    [Environment]::SetEnvironmentVariable($k.Trim(), $v, 'Process')
  }
  $env:NEXT_TELEMETRY_DISABLED = '1'
  # NODE_ENV=production 이 남아 있으면 npm ci 가 devDependencies(typescript 등)를 빼서 빌드가 깨짐 — next 가 알아서 정한다
  Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
}

function Get-Active { $f = Join-Path $Root 'active.txt'; if (Test-Path $f) { (Get-Content $f -Raw).Trim() } else { '' } }
function Set-Active([string]$s) { Set-Content -Path (Join-Path $Root 'active.txt') -Value $s -Encoding ASCII }
function Other([string]$s) { if ($s -eq 'a') { 'b' } else { 'a' } }
function SlotDir([string]$s) { Join-Path $Root $s }
$SubDir = if ($AppDir -and $AppDir -ne '.') { $AppDir } else { '' }   # '.' = 저장소 루트 (작업 스케줄러 인수로 빈 값을 넘기기 어려워서)
function AppPath([string]$s) { if ($SubDir) { Join-Path (SlotDir $s) $SubDir } else { SlotDir $s } }
function Get-BuiltSha([string]$s) { $f = Join-Path $Root "$s.sha"; if (Test-Path $f) { (Get-Content $f -Raw).Trim() } else { '' } }

# 사본을 origin/<branch> 로 맞추고 빌드. 성공하면 빌드한 커밋 sha, 실패하면 $null
function Build-Slot([string]$s) {
  $dir = SlotDir $s
  $log = Join-Path $LogDir ('build-{0}-{1}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $s)
  if (-not (Test-Path (Join-Path $dir '.git'))) {
    $src = SlotDir (Other $s)
    $url = if (Test-Path (Join-Path $src '.git')) { (Git $src @('remote', 'get-url', 'origin')).Out[0] } else { $RepoUrl }
    Write-Sup ('사본 {0} 만들기 (git clone)' -f $s)
    if ((Invoke-Logged $GitExe @('clone', '--quiet', $url, $dir) $Root $log) -ne 0) { Write-Sup "clone 실패 — $log"; return $null }
  }
  $null = Git $dir @('fetch', '--quiet', 'origin', $Branch)
  $null = Git $dir @('reset', '--hard', '--quiet', "origin/$Branch")
  $sha = ((Git $dir @('rev-parse', 'HEAD')).Out | Select-Object -First 1).Trim()
  $web = AppPath $s
  $lock = Join-Path $web 'package-lock.json'
  $lockHash = (Get-FileHash $lock -Algorithm SHA256).Hash
  $stamp = Join-Path $web 'node_modules\.vmoa-lock'
  $installed = if (Test-Path $stamp) { (Get-Content $stamp -Raw).Trim() } else { '' }
  if ($installed -ne $lockHash) {
    Write-Sup ('사본 {0}: npm ci' -f $s)
    if ((Invoke-Logged $NpmCmd @('ci', '--no-audit', '--no-fund') $web $log) -ne 0) { Write-Sup "npm ci 실패 — $log"; return $null }
    Set-Content -Path $stamp -Value $lockHash -Encoding ASCII
  }
  Write-Sup ('사본 {0}: {1} build ({2})' -f $s, $Mode, $sha.Substring(0, 7))
  $t = Get-Date
  $code = if ($Mode -eq 'next') { Invoke-Logged $NodeExe @('node_modules\next\dist\bin\next', 'build') $web $log } else { Invoke-Logged $NpmCmd @('run', 'build') $web $log }
  if ($code -ne 0) { Write-Sup "build 실패 — $log"; return $null }
  Set-Content -Path (Join-Path $Root "$s.sha") -Value $sha -Encoding ASCII
  Write-Sup ('사본 {0}: 빌드 완료 ({1}초)' -f $s, [int]((Get-Date) - $t).TotalSeconds)
  return $sha
}

function Stop-PortOwner {
  $pids = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
  foreach ($p in $pids) { if ($p -gt 4) { & taskkill.exe /T /F /PID $p *> $null } }
}

function Stop-Web($proc) {
  if ($proc -and -not $proc.HasExited) { & taskkill.exe /T /F /PID $proc.Id *> $null }
  Stop-PortOwner
  Start-Sleep -Seconds 1
}

function Start-Web([string]$s) {
  $web = AppPath $s
  $ts = Get-Date -Format 'yyyyMMdd-HHmmss'
  $out = Join-Path $LogDir "web-$ts.log"
  $err = Join-Path $LogDir "web-$ts.err.log"
  $argv = if ($Mode -eq 'next') { @('node_modules\next\dist\bin\next', 'start', '-p', "$Port") } else {
    @(('"{0}"' -f (Join-Path $PSScriptRoot 'static-server.mjs')), '--dir', ('"{0}"' -f (Join-Path $web $OutDir)), '--port', "$Port", '--config', ('"{0}"' -f (Join-Path $web 'vercel.json')))
  }
  $p = Start-Process -FilePath $NodeExe -ArgumentList $argv -WorkingDirectory $web `
    -RedirectStandardOutput $out -RedirectStandardError $err -NoNewWindow -PassThru
  $null = $p.Handle
  Write-Sup ('웹 시작 사본={0} pid={1}' -f $s, $p.Id)
  return $p
}

# 새로 띄운 서버가 실제로 페이지를 내는지 (최대 90초)
function Test-Web {
  $deadline = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-WebRequest "http://127.0.0.1:$Port$HealthPath" -UseBasicParsing -TimeoutSec 20
      if ($r.StatusCode -eq 200) { return $true }
    } catch {}
    Start-Sleep -Seconds 3
  }
  return $false
}

function Get-SingleInstanceLock {
  try { $m = New-Object System.Threading.Mutex($false, "Global\$Name-Supervisor") } catch { return $null }
  try { if ($m.WaitOne(0)) { return $m } } catch [System.Threading.AbandonedMutexException] { return $m }
  $m.Dispose(); return $null
}

# ---------------------------------------------------------------- main
$lock = Get-SingleInstanceLock
if (-not $lock) { Write-Host '감독이 이미 실행 중 — 종료'; exit 0 }
Import-WebEnv
Write-Sup ('감독 시작 {0} (root={1}, port={2}, mode={3})' -f $Name, $Root, $Port, $Mode)

$active = Get-Active
if (-not $active -or -not (Get-BuiltSha $active)) {
  $active = 'a'
  if (-not (Build-Slot $active)) { Write-Sup '첫 빌드 실패 — 5분 뒤 작업 스케줄러가 다시 시도'; exit 1 }
  Set-Active $active
}
Stop-PortOwner

$backoff = 0
while ($true) {
  try {
    Invoke-LogRotation
    $p = Start-Web $active
    $startedAt = Get-Date
    $nextCheck = (Get-Date).AddSeconds(30)
    $reason = ''
    while ($true) {
      if ($p.WaitForExit(5000)) { $reason = 'exited'; break }
      if ((Get-Date) -lt $nextCheck) { continue }
      $nextCheck = (Get-Date).AddSeconds($CheckIntervalSec)

      $dir = SlotDir $active
      $f = Git $dir @('fetch', '--quiet', 'origin', $Branch)
      if ($f.Code -ne 0) { continue }
      $remote = ((Git $dir @('rev-parse', "origin/$Branch")).Out | Select-Object -First 1).Trim()
      $built = Get-BuiltSha $active
      if (-not $remote -or $remote -eq $built -or $remote -eq $script:SkipSha) { continue }
      $files = @((Git $dir @('diff', '--name-only', $built, $remote)).Out | Where-Object { $_ })
      $webChanged = if ($SubDir) { [bool]($files | Where-Object { $_ -like "$SubDir/*" }) } else { $files.Count -gt 0 }
      # 감독 스크립트·정적 서버는 VMOA 저장소에만 있다 (다른 사이트 감독도 C:\vmoa-web 의 사본을 같이 쓴다)
      $selfChanged = [bool]($files | Where-Object { $_ -in @('deploy/windows-web/run-web.ps1', 'deploy/windows-web/static-server.mjs') })
      if (-not $webChanged -and -not $selfChanged) {
        # 웹과 상관없는 커밋 — 사본만 앞으로 맞춰 둔다 (다음 diff 가 짧아지게)
        $null = Git $dir @('reset', '--hard', '--quiet', $remote)
        Set-Content -Path (Join-Path $Root "$active.sha") -Value $remote -Encoding ASCII
        continue
      }
      Write-Sup ('업데이트 발견 {0} -> {1}' -f $built.Substring(0, 7), $remote.Substring(0, 7))
      $next = Other $active
      $sha = Build-Slot $next
      if (-not $sha) { $script:SkipSha = $remote; Write-Sup '빌드 실패 — 기존 버전 유지 (다음 커밋까지 다시 시도 안 함)'; continue }

      Write-Sup ('사본 {0} -> {1} 로 교체' -f $active, $next)
      Stop-Web $p
      $p = Start-Web $next
      if (Test-Web) {
        Set-Active $next
        $prev = $active
        $active = $next
        Write-Sup ('교체 완료 ({0})' -f $sha.Substring(0, 7))
        if ($selfChanged) {
          foreach ($f in @('run-web.ps1', 'static-server.mjs')) {
            $src = Join-Path (SlotDir $active) "deploy\windows-web\$f"
            if (Test-Path $src) { Copy-Item $src (Join-Path $PSScriptRoot $f) -Force }
          }
          Write-Sup '감독 스크립트 변경 — 새 버전으로 다시 시작'
          Stop-Web $p
          $lock.ReleaseMutex(); $lock.Dispose()
          & (Join-Path $PSScriptRoot 'run-web.ps1') -Root $Root -Port $Port -CheckIntervalSec $CheckIntervalSec -Branch $Branch `
            -Name $Name -RepoUrl $RepoUrl -AppDir $AppDir -Mode $Mode -OutDir $OutDir -HealthPath $HealthPath
          exit $LASTEXITCODE
        }
      } else {
        Write-Sup ('새 버전이 응답하지 않음 — 사본 {0} 으로 되돌림' -f $active)
        $script:SkipSha = $remote
        Stop-Web $p
        $p = Start-Web $active
      }
      $startedAt = Get-Date
    }
    if ($reason -eq 'exited') {
      $ran = [int]((Get-Date) - $startedAt).TotalSeconds
      Write-Sup ('웹 종료 code={0} (가동 {1}초)' -f $p.ExitCode, $ran)
      Stop-PortOwner
      if ($ran -lt 120) { $backoff = [Math]::Min([Math]::Max($backoff * 2, 10), 300) } else { $backoff = 5 }
      Start-Sleep -Seconds $backoff
    }
  } catch {
    Write-Sup ('감독 오류: {0}' -f $_.Exception.Message)
    Start-Sleep -Seconds 30
  }
}
