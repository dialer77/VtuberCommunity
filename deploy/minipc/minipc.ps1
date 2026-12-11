<#
  미니PC(192.168.0.29) 관리 — 개발 PC 에서 SSH 로 실행:

    ssh vmoa-mini "powershell -NoProfile -ExecutionPolicy Bypass -File C:\vmoa\deploy\minipc\minipc.ps1 status"

  명령
    status          가동 시간·재부팅 대기·CPU/메모리/디스크·작업/서비스·사이트 응답·최근 업데이트
    policy          전원·Windows 업데이트 정책 적용 (다시 실행해도 안전)
    updates         설치 대기 중인 업데이트 목록
    updates-install 지금 다운로드·설치 (재부팅은 안 함 — 필요하면 reboot)
    reboot [초]     안내 후 재부팅 (기본 60초 뒤). 모든 사이트가 1~2분 멈춘다
    reboot-cancel   예약한 재부팅 취소
    logs            감독 로그 끝부분 (웹·백엔드·사이트)

  C:\vmoa 는 백엔드 저장소라 push 하면 이 스크립트도 자동으로 최신이 된다 (VMOA-Server 감독이 pull).
  자세한 운영 문서: docs/deploy-minipc-web.md "미니PC 관리"
#>
param(
  [Parameter(Position = 0)][string]$Command = 'status',
  [Parameter(Position = 1)][int]$Seconds = 60
)
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# 사이트: 이름 · 포트 · 확인 경로 · 작업
$Sites = @(
  @{ Name = 'vmoa.live'; Port = 3000; Path = '/about'; Task = 'VMOA-Web' },
  @{ Name = 'api.vmoa.live'; Port = 4000; Path = '/health'; Task = 'VMOA-Server' },
  @{ Name = 'manyage.com'; Port = 3001; Path = '/'; Task = 'Site-Lucky' },
  @{ Name = 'lab.manyage.com'; Port = 3002; Path = '/'; Task = 'Site-Robotics' },
  @{ Name = 'portfolio.manyage.com'; Port = 3003; Path = '/'; Task = 'Site-Portfolio' },
  @{ Name = 'gitea.manyage.com'; Port = 3300; Path = '/'; Service = 'gitea' }
)
$Logs = @(
  'C:\vmoa-web\logs\supervisor.log',
  'C:\vmoa\server\data\logs\supervisor.log',
  'C:\sites\lucky\logs\supervisor.log',
  'C:\sites\lucky\logs\cron.log',
  'C:\sites\robotics\logs\supervisor.log',
  'C:\gitea\log\gitea.log'
)

function Section($m) { Write-Output ''; Write-Output "== $m" }

function Test-PendingReboot {
  (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or
  (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
}

function Show-Status {
  $os = Get-CimInstance Win32_OperatingSystem
  $up = (Get-Date) - $os.LastBootUpTime
  Section '시스템'
  '{0} ({1})' -f $os.Caption, $os.Version
  '부팅 {0:yyyy-MM-dd HH:mm} · 가동 {1}일 {2}시간' -f $os.LastBootUpTime, $up.Days, $up.Hours
  '재부팅 대기: {0}' -f $(if (Test-PendingReboot) { '예 (다음 04:00 자동 재부팅)' } else { '아니오' })
  $cpu = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
  '메모리 {0:N1} / {1:N1} GB 사용 · CPU {2}%' -f (($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB), ($os.TotalVisibleMemorySize / 1MB), $cpu
  Get-PSDrive C | ForEach-Object { '디스크 C: {0:N0} GB 남음 / {1:N0} GB' -f ($_.Free / 1GB), (($_.Used + $_.Free) / 1GB) }

  Section '사이트 (로컬 응답)'
  foreach ($s in $Sites) {
    $code = try { (Invoke-WebRequest ('http://127.0.0.1:{0}{1}' -f $s.Port, $s.Path) -UseBasicParsing -TimeoutSec 10 -MaximumRedirection 0).StatusCode } catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'ERR' } }
    if ($s.Service) {
      $sv = Get-Service $s.Service -ErrorAction SilentlyContinue
      '{0,-22} :{1}  {2,-4} 서비스 {3}={4}' -f $s.Name, $s.Port, $code, $s.Service, $(if ($sv) { $sv.Status } else { '없음' })
    } else {
      $task = Get-ScheduledTask -TaskName $s.Task -ErrorAction SilentlyContinue
      '{0,-22} :{1}  {2,-4} 작업 {3}={4}' -f $s.Name, $s.Port, $code, $s.Task, $(if ($task) { $task.State } else { '없음' })
    }
  }
  $cron = Get-ScheduledTask -TaskName 'Site-Lucky-Cron' -ErrorAction SilentlyContinue
  if ($cron) { $i = $cron | Get-ScheduledTaskInfo; 'Site-Lucky-Cron 마지막 {0:MM-dd HH:mm} 결과 {1}' -f $i.LastRunTime, $i.LastTaskResult }

  Section '서비스'
  foreach ($n in 'cloudflared', 'sshd', 'wuauserv') {
    $sv = Get-Service $n -ErrorAction SilentlyContinue
    if ($sv) { '{0,-12} {1} ({2})' -f $n, $sv.Status, $sv.StartType }
  }

  Section 'Windows 업데이트'
  $au = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' -ErrorAction SilentlyContinue
  if ($au.AUOptions -eq 4) { '정책: 매일 {0:00}:00 자동 설치·필요 시 재부팅' -f $au.ScheduledInstallTime } else { '정책: 기본값 (policy 로 적용 필요)' }
  Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 3 | ForEach-Object { '{0} {1:yyyy-MM-dd}' -f $_.HotFixID, $_.InstalledOn }
}

function Set-Policy {
  Section '전원 (전원 연결 시)'
  & powercfg /change standby-timeout-ac 0
  & powercfg /change hibernate-timeout-ac 0
  & powercfg /change disk-timeout-ac 0
  & powercfg /hibernate off 2>$null
  # 빠른 시작 끔 — 재부팅·전원 복구 때 항상 깨끗하게 부팅
  Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power' -Name HiberbootEnabled -Value 0 -Type DWord
  '절전·최대 절전·디스크 끄기 안 함, 빠른 시작 끔 (모니터 끄기는 그대로)'

  Section 'Windows 업데이트'
  $wu = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate'
  $au = "$wu\AU"
  # New-Item -Force 는 있는 키를 비우므로 없을 때만 만든다
  if (-not (Test-Path $au)) { New-Item -Path $au -Force | Out-Null }
  $v = @{
    NoAutoUpdate                           = 0
    AUOptions                              = 4   # 자동 다운로드 + 예약 설치
    ScheduledInstallDay                    = 0   # 매일
    ScheduledInstallTime                   = 4   # 04:00 (방문 적은 시간, lucky cron 06:00 전)
    AlwaysAutoRebootAtScheduledTime        = 1   # 설치 후 재부팅이 필요하면 그 시각에 재부팅
    AlwaysAutoRebootAtScheduledTimeMinutes = 15
    NoAutoRebootWithLoggedOnUsers          = 0   # 원격 데스크톱 로그인 남아 있어도 예약 재부팅
  }
  foreach ($k in $v.Keys) { Set-ItemProperty -Path $au -Name $k -Value $v[$k] -Type DWord }
  Set-ItemProperty -Path $wu -Name ExcludeWUDriversInQualityUpdate -Value 1 -Type DWord   # 드라이버는 자동 업데이트 안 함
  Set-ItemProperty -Path $wu -Name DeferFeatureUpdates -Value 1 -Type DWord               # 큰 기능 업데이트는 90일 미룸
  Set-ItemProperty -Path $wu -Name DeferFeatureUpdatesPeriodInDays -Value 90 -Type DWord
  # 사용 시간(재부팅 금지 구간, 최대 18시간) — 예약 재부팅 04:00 은 그 바깥
  Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings' -Name ActiveHoursStart -Value 8 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings' -Name ActiveHoursEnd -Value 2 -Type DWord -ErrorAction SilentlyContinue
  '매일 04:00 설치 → 필요하면 04:15 재부팅. 드라이버 제외, 기능 업데이트 90일 미룸, 사용 시간 08~02시'
  & gpupdate /target:computer /force *> $null
  '재부팅 후 자동 복구: 작업(부팅 시 시작) + cloudflared 서비스(자동) — 로그인 필요 없음'
}

function Get-PendingUpdates {
  $s = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
  $r = $s.Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
  return $r.Updates
}

switch ($Command) {
  'status' { Show-Status }
  'policy' { Set-Policy }
  'updates' {
    Section '설치 대기 업데이트'
    $u = Get-PendingUpdates
    if ($u.Count -eq 0) { '없음' } else { foreach ($x in $u) { '- ' + $x.Title } }
    '재부팅 대기: {0}' -f (Test-PendingReboot)
  }
  'updates-install' {
    $u = Get-PendingUpdates
    if ($u.Count -eq 0) { '설치할 업데이트 없음'; break }
    $ses = New-Object -ComObject Microsoft.Update.Session
    $col = New-Object -ComObject Microsoft.Update.UpdateColl
    foreach ($x in $u) { if (-not $x.EulaAccepted) { $x.AcceptEula() }; [void]$col.Add($x) }
    $d = $ses.CreateUpdateDownloader(); $d.Updates = $col; [void]$d.Download()
    $i = $ses.CreateUpdateInstaller(); $i.Updates = $col; $res = $i.Install()
    '설치 결과 코드 {0} (2=성공), 재부팅 필요: {1}' -f $res.ResultCode, $res.RebootRequired
  }
  'reboot' {
    & shutdown.exe /r /t $Seconds /c "minipc.ps1 reboot — $Seconds 초 뒤 재부팅 (취소: reboot-cancel)"
    '{0}초 뒤 재부팅. 1~2분 뒤 status 로 확인' -f $Seconds
  }
  'reboot-cancel' { & shutdown.exe /a; '재부팅 취소' }
  'logs' {
    foreach ($l in $Logs) {
      if (-not (Test-Path $l)) { continue }
      Section $l
      # 감독 로그는 SYSTEM 이 기본 인코딩(cp949)으로 쓴다
      Get-Content $l -Tail 5 -Encoding Default
    }
  }
  default { "알 수 없는 명령: $Command (status | policy | updates | updates-install | reboot [초] | reboot-cancel | logs)" }
}
