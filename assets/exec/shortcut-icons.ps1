# Zhiyi - Hana shortcut icon helper (Windows PowerShell)
#
# Finds the shortcuts that point to HanaAgent.exe (Desktop, Start Menu, taskbar pinned)
# and switches their icon to one of Hana's built-in icons (an .ico file prepared by the
# Node helper), or resets them to the exe's own default icon.
#
# Usage (the Node helper runs it with -EncodedCommand, so execution policy never matters):
#   ZHIYI_SHORTCUT_ACTION=list
#   ZHIYI_SHORTCUT_ACTION=set  + ZHIYI_SHORTCUT_ICON=<.ico path>
#   ZHIYI_SHORTCUT_ACTION=reset
#
# Output: base64(UTF-8 JSON) on stdout, one line. Base64 keeps Chinese paths safe from
# whatever console code page Windows PowerShell happens to use.
#
# Test hook: ZHIYI_SHORTCUT_ROOTS="desktop=C:\tmp\a|taskbar=C:\tmp\b" replaces the
# standard folders (used by automated tests so real shortcuts are never touched).

# Invoked with -EncodedCommand; parameters arrive through env vars (paths can be any Unicode):
#   ZHIYI_SHORTCUT_ACTION  list | set | reset   (default list)
#   ZHIYI_SHORTCUT_ICON    .ico path for "set"
#   ZHIYI_SHORTCUT_ROOTS   "kind=dir|kind=dir" replaces the standard folders (tests only)
$Action = [string]$env:ZHIYI_SHORTCUT_ACTION
if ([string]::IsNullOrWhiteSpace($Action)) { $Action = 'list' }
$IconFile = [string]$env:ZHIYI_SHORTCUT_ICON
$Roots = [string]$env:ZHIYI_SHORTCUT_ROOTS

# Windows PowerShell 5.1 writes progress records (CLIXML) to redirected stdout unless muted.
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'

function Write-JsonResult($obj) {
  $json = $obj | ConvertTo-Json -Depth 6 -Compress
  if ($null -eq $json -or $json -eq '') { $json = 'null' }
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  [Console]::Out.Write([Convert]::ToBase64String($bytes))
}

function Get-Places {
  $list = New-Object System.Collections.ArrayList
  if (-not [string]::IsNullOrWhiteSpace($Roots)) {
    foreach ($part in $Roots.Split('|')) {
      if ([string]::IsNullOrWhiteSpace($part)) { continue }
      $eq = $part.IndexOf('=')
      if ($eq -lt 1) { continue }
      [void]$list.Add(@{ kind = $part.Substring(0, $eq); path = $part.Substring($eq + 1) })
    }
    return @($list)
  }
  $desktop = ''
  $commonDesktop = ''
  try { $desktop = [Environment]::GetFolderPath('Desktop') } catch { $desktop = '' }
  try { $commonDesktop = [Environment]::GetFolderPath('CommonDesktopDirectory') } catch { $commonDesktop = '' }
  # Derive AppData from the shell folders, not from $env:APPDATA:
  # when the app spawns this helper the environment may be a stripped one.
  $roaming = ''
  $commonApp = ''
  try { $roaming = [Environment]::GetFolderPath('ApplicationData') } catch { $roaming = '' }
  try { $commonApp = [Environment]::GetFolderPath('CommonApplicationData') } catch { $commonApp = '' }
  if ([string]::IsNullOrWhiteSpace($roaming)) { $roaming = [string]$env:APPDATA }
  if ([string]::IsNullOrWhiteSpace($commonApp)) { $commonApp = [string]$env:ProgramData }
  $startUser = ''
  $startAll = ''
  $pinned = ''
  if (-not [string]::IsNullOrWhiteSpace($roaming)) {
    $startUser = Join-Path $roaming 'Microsoft\Windows\Start Menu'
    $pinned = Join-Path $roaming 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
  }
  if (-not [string]::IsNullOrWhiteSpace($commonApp)) { $startAll = Join-Path $commonApp 'Microsoft\Windows\Start Menu' }
  [void]$list.Add(@{ kind = 'desktop'; path = $desktop })
  [void]$list.Add(@{ kind = 'desktop'; path = $commonDesktop })
  [void]$list.Add(@{ kind = 'start'; path = $startUser })
  [void]$list.Add(@{ kind = 'start'; path = $startAll })
  [void]$list.Add(@{ kind = 'taskbar'; path = $pinned })
  return @($list)
}

$script:shell = New-Object -ComObject WScript.Shell

function Get-HanaShortcuts {
  $found = New-Object System.Collections.ArrayList
  $seen = @{}
  foreach ($place in (Get-Places)) {
    $dir = $place.path
    if ([string]::IsNullOrWhiteSpace($dir)) { continue }
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    $files = @()
    try {
      $files = Get-ChildItem -LiteralPath $dir -Filter '*.lnk' -Recurse -File -ErrorAction SilentlyContinue
    } catch { continue }
    foreach ($f in $files) {
      $key = $f.FullName.ToLowerInvariant()
      if ($seen.ContainsKey($key)) { continue }
      $seen[$key] = $true
      $sc = $null
      try { $sc = $script:shell.CreateShortcut($f.FullName) } catch { continue }
      $target = ''
      try { $target = [string]$sc.TargetPath } catch { $target = '' }
      if ([string]::IsNullOrWhiteSpace($target)) { continue }
      $leaf = ''
      try { $leaf = [System.IO.Path]::GetFileName($target).ToLowerInvariant() } catch { $leaf = '' }
      if ($leaf -ne 'hanaagent.exe') { continue }
      $icon = ''
      try { $icon = [string]$sc.IconLocation } catch { $icon = '' }
      [void]$found.Add([pscustomobject]@{
        path = [string]$f.FullName
        place = [string]$place.kind
        name = [string]$f.BaseName
        target = [string]$target
        icon = [string]$icon
      })
    }
  }
  return @($found)
}

function Send-IconRefresh($paths) {
  try {
    Add-Type -Namespace ZhiyiShell -Name Notify -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
[System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
public static extern void SHChangeNotify(int eventId, uint flags, string item1, string item2);
'@ -ErrorAction SilentlyContinue
    # One UPDATEITEM per touched shortcut, so Desktop / Start Menu drop their old icon right away.
    foreach ($p in @($paths)) {
      if ([string]::IsNullOrWhiteSpace($p)) { continue }
      try { [ZhiyiShell.Notify]::SHChangeNotify(0x00002000, 0x0005, [string]$p, [string]$null) } catch { }
    }
    # SHCNE_ASSOCCHANGED: asks Explorer to reload icon associations / thumbnails.
    [ZhiyiShell.Notify]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
  } catch { }
  # Ask the shell icon cache to rebuild; hidden window, never a console flash.
  try {
    $win = ''
    try { $win = [Environment]::GetFolderPath('Windows') } catch { $win = '' }
    if ([string]::IsNullOrWhiteSpace($win)) { $win = [string]$env:WINDIR }
    $ie4 = Join-Path $win 'System32\ie4uinit.exe'
    if (-not [string]::IsNullOrWhiteSpace($win) -and (Test-Path -LiteralPath $ie4)) {
      Start-Process -FilePath $ie4 -ArgumentList '-show' -WindowStyle Hidden -Wait -ErrorAction SilentlyContinue
    }
  } catch { }
}

if ($Action -eq 'list') {
  Write-JsonResult @{ ok = $true; shortcuts = @(Get-HanaShortcuts) }
  exit 0
}

if ($Action -eq 'set' -or $Action -eq 'reset') {
  if ($Action -eq 'set') {
    if ([string]::IsNullOrWhiteSpace($IconFile) -or -not (Test-Path -LiteralPath $IconFile)) {
      Write-JsonResult @{ ok = $false; error = 'icon_missing' }
      exit 0
    }
  }
  $changed = New-Object System.Collections.ArrayList
  $failed = New-Object System.Collections.ArrayList
  foreach ($item in (Get-HanaShortcuts)) {
    try {
      $sc = $script:shell.CreateShortcut($item.path)
      if ($Action -eq 'reset') {
        $sc.IconLocation = ('{0},0' -f $item.target)
      } else {
        $sc.IconLocation = ('{0},0' -f $IconFile)
      }
      $sc.Save()
      [void]$changed.Add($item.path)
    } catch {
      [void]$failed.Add(@{ path = $item.path; error = [string]$_.Exception.Message })
    }
  }
  if ($changed.Count -gt 0) { Send-IconRefresh @($changed) }
  Write-JsonResult @{ ok = ($failed.Count -eq 0); changed = @($changed); failed = @($failed) }
  exit 0
}

Write-JsonResult @{ ok = $false; error = 'unknown_action' }
