# Installs, updates and removes the stand-in of the Windows installer through its own window, and
# takes pictures of every screen. An installed Skema is not touched.
#   powershell -ExecutionPolicy Bypass -File tools/check/installer.ps1 <empty work folder>
param([Parameter(Mandatory)][string]$Work)
. "$PSScriptRoot/installer-window.ps1"
$Work = (New-Item -ItemType Directory -Force $Work).FullName
$builds = foreach ($v in '0.2.0', '0.3.0') {
  $b = Start-Process python "`"$PSScriptRoot/installer-standin.py`" `"$Work/$v`" $v" -PassThru -NoNewWindow -RedirectStandardOutput "$Work/$v.log"; $null = $b.Handle; $b
}
$builds | ForEach-Object { $_.WaitForExit(); if ($_.ExitCode) { Get-Content "$Work/*.log"; exit 1 } }
foreach ($v in '0.2.0', '0.3.0') { Copy-Item "$Work/$v/setup-$v.exe" $Work }
$inst = "$env:LOCALAPPDATA\SkemaTest"
$data = "$env:APPDATA\io.github.c4rboncopier.skematest"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SkemaTest'
$desktop = [Environment]::GetFolderPath('Desktop') + '\SkemaTest.lnk'
$start = [Environment]::GetFolderPath('Programs') + '\SkemaTest.lnk'
$script:failed = 0
$began = Get-Date
function Say($Name, $Ok) { if ($Ok) { "ok    $Name" } else { $script:failed++; "FAIL  $Name" } }
function Version { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }
function Press($Top, $Text) { [SetupWindow]::Press([SetupWindow]::Child($Top, 'Button', $Text)) }
function Open-Setup($File, $Title, $Arguments) {
  $script:p = if ($Arguments) { Start-Process "$Work/$File" $Arguments -PassThru } else { Start-Process "$Work/$File" -PassThru }
  $null = $script:p.Handle
  if ($Title) { $script:h = Wait-Setup $script:p.Id { param($x) Test-Says $x $Title }; Start-Sleep -Milliseconds 400 }
}
function Next-Page($Title) { $script:h = Wait-Setup $script:p.Id { param($x) Test-Says $x $Title }; Start-Sleep -Milliseconds 300 }
function Shot($Name) { Start-Sleep -Milliseconds 600; [SetupWindow]::OnScreen($script:h, "$Work/$Name.png") }
function Ended { $script:p.WaitForExit(15000) }
# Without _?= the uninstaller copies itself and goes on as another process
function Open-Remover($Arguments) {
  $a = "$Arguments _?=$inst".Trim()
  $script:p = Start-Process "$inst\uninstall.exe" $a -PassThru; $null = $script:p.Handle
}
try {
  if (Test-Path $key) { throw 'The stand-in is installed already. Remove SkemaTest first.' }

  '-- a new install'
  Open-Setup 'setup-0.2.0.exe' 'Install SkemaTest'
  Shot 'new'
  $edit = [SetupWindow]::Child($h, 'Edit', ''); $says = @()
  foreach ($bad in 'nonsense', 'C:\', 'Q:\SkemaTest', 'C:\Windows\SkemaTest') {
    [SetupWindow]::Fill($edit, $bad); Press $h 'Install'; Start-Sleep -Milliseconds 300
    $said = [SetupWindow]::Texts($h) | Where-Object { $_ -match 'Choose|There is|Windows does' }
    "      $bad -> $said"; $says += [bool]$said
  }
  Say 'a folder that cannot be used is refused, with the reason' ($says -notcontains $false)
  Say 'nothing was left in C:\Windows' (-not (Test-Path C:\Windows\SkemaTest))
  Shot 'refused'
  $tick = [SetupWindow]::Child($h, 'Button', 'Put SkemaTest on the desktop'); $was = [SetupWindow]::Ticked($tick)
  Press $h 'Put SkemaTest on the desktop'; Start-Sleep -Milliseconds 200; $off = [SetupWindow]::Ticked($tick); Shot 'unticked'
  [SetupWindow]::Press([SetupWindow]::Child($h, 'Static', 'Put SkemaTest on the desktop')); Start-Sleep -Milliseconds 200
  Say 'the box can be ticked by itself and by its text' ($was -and -not $off -and [SetupWindow]::Ticked($tick))
  [SetupWindow]::Fill($edit, $inst); Press $h 'Install'
  Next-Page 'Installing SkemaTest'; Start-Sleep -Milliseconds 800; Shot 'installing'
  Next-Page 'is ready'; Shot 'ready'
  Say 'the app, its uninstaller, its entry in Windows and both shortcuts are there' ((Test-Path "$inst\skematest.exe") -and (Test-Path "$inst\uninstall.exe") -and (Version) -eq '0.2.0' -and (Test-Path $desktop) -and (Test-Path $start))
  Press $h 'Close'; $null = Ended
  Say "Close closes it without opening the app (exit code $($p.ExitCode))" ($p.ExitCode -eq 0 -and -not (Test-Path "$inst\opened.txt"))

  '-- an update'
  Set-Content "$inst\note.txt" 'mine'; Remove-Item $desktop
  Open-Setup 'setup-0.3.0.exe' 'Update SkemaTest'; Shot 'update'
  Say 'it names both versions' (Test-Says $h 'From version 0.2.0 to 0.3.0')
  Press $h 'Update'; Next-Page 'Updating SkemaTest'; Next-Page 'is ready'
  Say 'the version is new, other files stay, no desktop shortcut comes back' ((Version) -eq '0.3.0' -and (Test-Path "$inst\note.txt") -and -not (Test-Path $desktop))
  Press $h 'Open SkemaTest'; $null = Ended; Start-Sleep 1
  Say 'Open opens the app' ($p.ExitCode -eq 0 -and (Test-Path "$inst\opened.txt"))

  '-- the same version, and an older one'
  Open-Setup 'setup-0.3.0.exe' 'Reinstall SkemaTest'; Shot 'reinstall'; Press $h 'Reinstall'
  Next-Page 'is ready'; Press $h 'Close'; $null = Ended
  Say 'reinstall keeps other files' ((Version) -eq '0.3.0' -and (Test-Path "$inst\note.txt"))
  Open-Setup 'setup-0.3.0.exe' 'Reinstall SkemaTest'; $go = [SetupWindow]::Child($h, 'Button', 'Reinstall')
  [SetupWindow]::Key($go, 9); Start-Sleep -Milliseconds 300; Shot 'focus'
  [SetupWindow]::Key($go, 13); Next-Page 'is ready'
  [SetupWindow]::Key([SetupWindow]::Child($h, 'Button', 'Close'), 13); $null = Ended
  Say 'Enter alone installs and finishes' ($p.ExitCode -eq 0)
  Open-Setup 'setup-0.2.0.exe' 'Install 0.2.0'; Shot 'older'
  [SetupWindow]::Key([SetupWindow]::Child($h, 'Button', 'Install'), 27); $null = Ended
  Say 'Esc closes the window and changes nothing' ((Version) -eq '0.3.0')

  '-- the app is open'
  $lock = [IO.File]::Open("$inst\skematest.exe", 'Open', 'Read', 'Read')
  Open-Setup 'setup-0.3.0.exe' 'Reinstall SkemaTest'; Press $h 'Reinstall'; Shot 'open'
  Say 'it asks to close the app first' (Test-Says $h 'is open. Save your work')
  $lock.Close(); Press $h 'Reinstall'; Next-Page 'Installing SkemaTest'
  Say 'and goes on once it is closed' $true
  '-- a file cannot be replaced'
  $lock = [IO.File]::Open("$inst\LICENSE", 'Open', 'Read', 'Read')
  $ask = Wait-Setup $p.Id { param($x) Test-Says $x 'Error opening file' }
  Press $ask '&Abort'; Start-Sleep -Milliseconds 500; $h = [SetupWindow]::Tops($p.Id)[0]; Shot 'stopped'
  "      " + ([SetupWindow]::Texts($h) -join ' | ')
  Press $h 'Cancel'; $null = Ended; $lock.Close()
  Say "the Close button works (exit code $($p.ExitCode))" $p.HasExited

  '-- updates by the app itself'
  Open-Setup 'setup-0.3.0.exe' 'Updating SkemaTest' '/P /R /UPDATE'; Shot 'passive'
  Remove-Item "$inst\opened.txt" -ErrorAction SilentlyContinue
  Say 'an automatic update needs no click, then opens the app' ((Ended) -and $p.ExitCode -eq 0 -and $(Start-Sleep 1; Test-Path "$inst\opened.txt"))
  Open-Setup 'setup-0.2.0.exe' '' '/S'; Say 'a silent install shows nothing and works' ((Ended) -and (Version) -eq '0.2.0')

  '-- removing'
  $null = New-Item -ItemType Directory -Force $data; Set-Content "$data\settings.txt" 'x'
  Open-Remover; $h = Wait-Setup $p.Id { param($x) Test-Says $x 'Remove SkemaTest' }; Start-Sleep -Milliseconds 400; Shot 'remove'
  Press $h 'Cancel'; $null = Ended; Say 'Cancel changes nothing' (Test-Path "$inst\skematest.exe")
  Open-Remover; $h = Wait-Setup $p.Id { param($x) Test-Says $x 'Remove SkemaTest' }
  Press $h 'Remove'; Next-Page 'is removed'; Shot 'removed'; Press $h 'Close'; $null = Ended
  Say 'the app, its entry and shortcuts are gone' (-not (Test-Path "$inst\skematest.exe") -and -not (Test-Path $key) -and -not (Test-Path $start) -and -not (Test-Path $desktop))
  Say 'settings and other files stay unless the box is ticked' ((Test-Path "$data\settings.txt") -and (Test-Path "$inst\note.txt"))

  Open-Setup 'setup-0.3.0.exe' '' '/S'; $null = Ended
  Open-Remover; $h = Wait-Setup $p.Id { param($x) Test-Says $x 'Remove SkemaTest' }
  Press $h 'Also delete settings, recovery copies and downloaded compilers'; Start-Sleep -Milliseconds 300; Shot 'remove-all'
  Press $h 'Remove'; Next-Page 'is removed'; Press $h 'Close'; $null = Ended
  Say 'with the box ticked, settings and compilers go too' (-not (Test-Path $data) -and -not (Test-Path "$inst\note.txt"))
  Remove-Item "$inst\uninstall.exe"; Remove-Item $inst # started with _?=, it cannot remove itself
  Open-Setup 'setup-0.3.0.exe' '' '/S'; $null = Ended
  Start-Process "$inst\uninstall.exe" '/S /DELETEAPPDATA' -Wait
  foreach ($i in 1..40) { if (Test-Path $inst) { Start-Sleep -Milliseconds 250 } }
  Say 'the way Windows starts it, nothing at all is left' (-not (Test-Path $inst) -and -not (Test-Path $key))
  Say 'no pictures or fonts are left behind' (-not (Get-ChildItem "$env:TEMP\ns*.tmp" | Where-Object { $_.CreationTime -gt $began -and (Test-Path "$($_.FullName)\map.bmp") }))
} catch { $script:failed++; "FAIL  $_"; if ($h) { Shot 'fail' } }
finally { if ($lock) { $lock.Close() }; if ($p -and -not $p.HasExited) { $p.Kill() } }
if ($failed) { "$failed failed"; exit 1 } else { 'all ok' }
