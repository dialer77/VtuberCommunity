<#
  사용자 DB(Postgres) 백업 — 로그인 사용자 데이터(최애·알림·좋아요·재생목록·태그 투표·본 기록)는
  수집 DB 와 달리 다시 만들 수 없으므로, 외부 DB 로 옮기기 전까지 배포 PC 에서 매일 백업한다.

    powershell -ExecutionPolicy Bypass -File deploy\windows\backup-userdb.ps1               # 지금 한 번 백업
    powershell -ExecutionPolicy Bypass -File deploy\windows\backup-userdb.ps1 -Install      # 매일 04:00 자동 백업 등록 (관리자 PowerShell)
    powershell -ExecutionPolicy Bypass -File deploy\windows\backup-userdb.ps1 -List         # 백업 목록·자동 백업 마지막 결과
    powershell -ExecutionPolicy Bypass -File deploy\windows\backup-userdb.ps1 -Uninstall    # 자동 백업 해제

  옵션
    -OutDir "E:\VMOA-backup"   백업 폴더 (기본 server\data\backups). 디스크 고장에 대비해 다른 디스크나 클라우드 동기화 폴더 권장
    -Keep 14                   남길 백업 개수 (오래된 것부터 지움)
    -At "04:00"                자동 백업 시각 (-Install 과 함께)
    -PgDump "C:\...\bin\pg_dump.exe"   pg_dump 를 자동으로 못 찾을 때

  복원은 docs/user-accounts.md "백업에서 복원" 참고.
#>
param(
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$List,
  [string]$OutDir = '',
  [int]$Keep = 14,
  [string]$At = '04:00',
  [string]$PgDump = ''
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')

$BackupTask = 'VMOA-UserDB-Backup'
$LogFile = Join-Path $LogDir 'backup-userdb.log'
if (-not $OutDir) { $OutDir = Join-Path $DataDir 'backups' }

function Step([string]$m) { Write-Host ''; Write-Host "== $m" -ForegroundColor Cyan }
function Ok([string]$m)   { Write-Host "   OK  $m" -ForegroundColor Green }
function Warn([string]$m) { Write-Host "   !!  $m" -ForegroundColor Yellow }

function Write-Log([string]$m) {
  if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Force $LogDir | Out-Null }
  Add-Content -Path $LogFile -Value ('{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) -Encoding UTF8
}

function Fail([string]$m) {
  $env:PGPASSWORD = $null
  Write-Log ('실패: {0}' -f $m)
  Write-Host "   XX  $m" -ForegroundColor Red
  exit 1
}

# pg_dump 찾기: 지정 경로 → 실행 중인 Postgres 서비스의 bin → PATH → Program Files
function Find-PgDump {
  if ($PgDump) { if (Test-Path $PgDump) { return (Resolve-Path $PgDump).Path } else { return '' } }
  $services = @(Get-CimInstance Win32_Service -Filter "Name LIKE 'postgresql%'" -ErrorAction SilentlyContinue | Sort-Object { $_.State -ne 'Running' })
  foreach ($s in $services) {
    if ($s.PathName -match '^"?(.+?\\bin)\\pg_ctl\.exe') {
      $cand = Join-Path $Matches[1] 'pg_dump.exe'
      if (Test-Path $cand) { return $cand }
    }
  }
  $onPath = Find-Exe 'pg_dump.exe'
  if ($onPath) { return $onPath }
  $found = @(Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe', 'D:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending)
  if ($found.Count -gt 0) { return $found[0].FullName }
  return ''
}

# postgres://user:pass@host:port/db → 부분별 (비밀번호는 화면에 내지 않음)
function Get-DbParts([string]$Url) {
  try { $u = [Uri]$Url } catch { return $null }
  if ($u.Scheme -notin @('postgres', 'postgresql')) { return $null }
  $info = $u.UserInfo.Split(':', 2)
  return [pscustomobject]@{
    User     = [Uri]::UnescapeDataString($info[0])
    Password = if ($info.Count -gt 1) { [Uri]::UnescapeDataString($info[1]) } else { '' }
    Host     = $u.Host
    Port     = if ($u.Port -gt 0) { $u.Port } else { 5432 }
    Db       = [Uri]::UnescapeDataString($u.AbsolutePath.TrimStart('/'))
  }
}

function Show-List {
  Step ('백업 폴더: {0}' -f $OutDir)
  $files = @(Get-ChildItem (Join-Path $OutDir 'vmoa_users_*.dump') -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
  if ($files.Count -eq 0) { Warn '백업이 아직 없습니다' }
  foreach ($f in $files) { Write-Host ('   {0}  {1:N0} KB' -f $f.Name, ($f.Length / 1KB)) }
  $task = Get-ScheduledTask -TaskName $BackupTask -ErrorAction SilentlyContinue
  if ($task) {
    $info = Get-ScheduledTaskInfo -TaskName $BackupTask
    Ok ('자동 백업 등록됨 — 마지막 실행 {0}, 결과 {1} (0 = 성공), 다음 실행 {2}' -f $info.LastRunTime, $info.LastTaskResult, $info.NextRunTime)
  } else {
    Warn '자동 백업이 등록돼 있지 않습니다 (-Install)'
  }
  if (Test-Path $LogFile) {
    Write-Host ''
    Write-Host '   최근 기록:'
    Get-Content $LogFile -Tail 5 -Encoding UTF8 | ForEach-Object { Write-Host "     $_" }
  }
}

function Invoke-Backup {
  Step '사용자 DB 백업'
  $url = Get-EnvValue 'USER_DATABASE_URL'
  if (-not $url) { $url = $env:USER_DATABASE_URL }
  if (-not $url) {
    Warn '사용자 DB 가 설정돼 있지 않아 백업할 것이 없습니다 (setup-userdb.ps1 먼저)'
    Write-Log '건너뜀: USER_DATABASE_URL 없음'
    return
  }
  $db = Get-DbParts $url
  if (-not $db -or -not $db.Db) { Fail 'USER_DATABASE_URL 형식을 읽지 못했습니다 (postgres://계정:비밀번호@호스트:포트/DB)' }

  $exe = Find-PgDump
  if (-not $exe) { Fail 'pg_dump.exe 를 찾지 못했습니다. -PgDump "C:\...\bin\pg_dump.exe" 로 경로를 지정하세요.' }
  # pg_restore 는 같은 폴더 (백업 파일이 제대로 읽히는지 확인용)
  $restoreExe = Join-Path (Split-Path $exe) ((Split-Path $exe -Leaf) -replace '^pg_dump', 'pg_restore')

  if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Force $OutDir | Out-Null }
  $stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
  $final = Join-Path $OutDir ('vmoa_users_{0}.dump' -f $stamp)
  $tmp = '{0}.part' -f $final

  # 비밀번호는 명령줄에 넣지 않고 환경 변수로만 넘긴다
  $env:PGPASSWORD = $db.Password
  try {
    $r = Invoke-Native $exe @('-h', $db.Host, '-p', [string]$db.Port, '-U', $db.User, '-d', $db.Db, '-w', '-Fc', '-Z', '6', '--no-owner', '-f', $tmp)
  } finally {
    $env:PGPASSWORD = $null
  }
  if ($r.Code -ne 0) {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    Fail ('pg_dump 실패 (종료 코드 {0}): {1}' -f $r.Code, ($r.Output -join ' '))
  }
  if (-not (Test-Path $tmp) -or (Get-Item $tmp).Length -le 0) { Fail 'pg_dump 가 빈 파일을 만들었습니다' }

  if (Test-Path $restoreExe) {
    $v = Invoke-Native $restoreExe @('--list', $tmp)
    if ($v.Code -ne 0) {
      Remove-Item $tmp -Force -ErrorAction SilentlyContinue
      Fail ('백업 파일 확인 실패 (pg_restore --list): {0}' -f ($v.Output -join ' '))
    }
    $entries = @($v.Output | Where-Object { $_ -and -not $_.StartsWith(';') }).Count
    Ok ('파일 확인: 항목 {0}개' -f $entries)
  } else {
    Warn 'pg_restore.exe 가 없어 파일 확인은 건너뜁니다'
  }
  Move-Item $tmp $final -Force
  $size = (Get-Item $final).Length
  Ok ('{0} ({1:N0} KB)' -f $final, ($size / 1KB))

  # 오래된 백업 정리 (최근 Keep 개만)
  $all = @(Get-ChildItem (Join-Path $OutDir 'vmoa_users_*.dump') | Sort-Object Name -Descending)
  $old = @($all | Select-Object -Skip ([Math]::Max(1, $Keep)))
  foreach ($f in $old) { Remove-Item $f.FullName -Force }
  if ($old.Count -gt 0) { Ok ('오래된 백업 {0}개 정리 (최근 {1}개 유지)' -f $old.Count, $Keep) }
  Write-Log ('성공: {0} ({1:N0} KB), 보관 {2}개' -f (Split-Path $final -Leaf), ($size / 1KB), [Math]::Min($all.Count, [Math]::Max(1, $Keep)))
}

if ($List) { Show-List; exit 0 }

if ($Uninstall) {
  if (-not (Test-IsAdmin)) { Write-Host '관리자 PowerShell 에서 실행하세요.' -ForegroundColor Red; exit 1 }
  Unregister-ScheduledTask -TaskName $BackupTask -Confirm:$false -ErrorAction SilentlyContinue
  Ok ('자동 백업 해제: {0} (백업 파일은 그대로 둡니다)' -f $BackupTask)
  exit 0
}

if ($Install) {
  if (-not (Test-IsAdmin)) { Write-Host '관리자 PowerShell 에서 실행하세요.' -ForegroundColor Red; exit 1 }
  Step ('자동 백업 등록: 매일 {0}' -f $At)
  $argList = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath), '-OutDir', ('"{0}"' -f $OutDir), '-Keep', [string]$Keep)
  if ($PgDump) { $argList += @('-PgDump', ('"{0}"' -f $PgDump)) }
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ($argList -join ' ') -WorkingDirectory $RepoRoot
  $trigger = New-ScheduledTaskTrigger -Daily -At $At
  $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  # 컴퓨터가 꺼져 있어 놓쳤으면 켜진 뒤 바로 실행
  $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $BackupTask -Description 'VMOA 사용자 DB 매일 백업 — deploy/windows/backup-userdb.ps1' `
    -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
  Ok ('등록됨 — 폴더 {0}, 최근 {1}개 유지' -f $OutDir, $Keep)
  # 등록하면서 한 번 바로 백업해 동작을 확인
  Invoke-Backup
  exit 0
}

Invoke-Backup
exit 0
