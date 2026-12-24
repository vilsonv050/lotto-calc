#requires -Version 5.1
# Run in Windows PowerShell. Use trusted local builds only. Never starts Setup or the applications.
param(
    [Parameter(Mandatory)][string]$PriceScoutSetup,
    [Parameter(Mandatory)][string]$FortuneSetup
)
$ErrorActionPreference = 'Stop'
$flags = [Reflection.BindingFlags]'NonPublic,Static'
function Get-SetupMethod([string]$file, [string]$class, [string]$method) {
    $assembly = [Reflection.Assembly]::LoadFile((Get-Item -LiteralPath $file).FullName)
    $result = $assembly.GetType($class, $true).GetMethod($method, $flags)
    if (!$result) { throw "Missing $class.$method" }
    return $result
}
function Assert-Link([string]$path, [string]$target, [string]$arguments) {
    if (![IO.File]::Exists($path)) { throw "Missing $path" }
    $link = $shell.CreateShortcut($path)
    if ($link.TargetPath -ne $target -or $link.Arguments -ne $arguments -or
        $link.WorkingDirectory -ne [IO.Path]::GetDirectoryName($target) -or
        $link.WindowStyle -ne 1 -or $link.IconLocation.Replace(', ', ',') -ne "$target,0") {
        throw "Invalid shortcut $path"
    }
}
function Assert-Rejected([scriptblock]$operation) {
    try { & $operation }
    catch {
        if ($_.Exception.GetBaseException() -is [IO.IOException]) { return }
        throw
    }
    throw 'Expected a shortcut conflict'
}
$price = Get-SetupMethod $PriceScoutSetup 'PriceScout.Setup' 'SetShortcut'
$fortune = Get-SetupMethod $FortuneSetup 'Setup' 'CreateShortcut'
$shell = New-Object -ComObject WScript.Shell
$parent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$root = Join-Path $parent ('shortcuts-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
try {
    $desktop = [IO.Path]::Combine($root,'Рабочий стол')
    $menu = [IO.Path]::Combine($root,'Пуск')
    $launcher = [IO.Path]::Combine($root,'PriceScout.Launcher.exe')
    $collector = [IO.Path]::Combine($root,'FortuneCollector.exe')
    $pl = Join-Path $desktop 'PriceScout.lnk'
    $fl = Join-Path $desktop 'FortuneCollector.lnk'
    $start = Join-Path $menu 'Сборщик тиражей.lnk'
    Assert-Rejected { $price.Invoke($null, @($desktop,$launcher,$false)) }
    Assert-Rejected { $fortune.Invoke($null, @($desktop,'FortuneCollector',$collector)) }
    [IO.File]::WriteAllBytes($launcher, [byte[]]@())
    [IO.File]::WriteAllBytes($collector, [byte[]]@())
    [void][IO.Directory]::CreateDirectory($menu)
    $legacy = $shell.CreateShortcut($start)
    $legacy.TargetPath = $collector
    $legacy.Save()
    foreach ($pass in 1,2) {
        $price.Invoke($null, @($desktop,$launcher,$false))
        $price.Invoke($null, @($menu,$launcher,$false))
        $fortune.Invoke($null, @($desktop,'FortuneCollector',$collector))
        $fortune.Invoke($null, @($menu,'Сборщик тиражей',$collector))
        Assert-Link $pl $launcher ''
        Assert-Link (Join-Path $menu 'PriceScout.lnk') $launcher ''
        Assert-Link $fl $collector '--show'
        Assert-Link $start $collector '--show'
        if ([IO.Directory]::GetFiles($desktop).Count -ne 2) { throw 'Duplicate shortcuts' }
    }
    $price.Invoke($null, @($desktop,$launcher,$true))
    if (Test-Path -LiteralPath $pl) { throw 'Uninstall left a shortcut' }
    Assert-Link $fl $collector '--show'
    $price.Invoke($null, @($desktop,$launcher,$false))
    Assert-Link $pl $launcher ''
    $custom = $shell.CreateShortcut($pl)
    $custom.Arguments = '--custom'
    $custom.Save()
    Assert-Rejected { $price.Invoke($null, @($desktop,$launcher,$false)) }
    $price.Invoke($null, @($desktop,$launcher,$true))
    Assert-Link $pl $launcher '--custom'
    [IO.File]::Copy($pl,$fl,$true)
    Assert-Rejected { $fortune.Invoke($null, @($desktop,'FortuneCollector',$collector)) }
    Assert-Link $fl $launcher '--custom'
    'PASS: missing targets, desktop and Start, legacy link, reinstall, removal, repair, custom links'
} finally {
    $resolved = (Get-Item -LiteralPath $root).FullName
    if ([IO.Path]::GetDirectoryName($resolved) -eq $parent -and
        [IO.Path]::GetFileName($resolved) -match '^shortcuts-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
