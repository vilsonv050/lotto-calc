[CmdletBinding()]
param(
    [string] $AppDir,
    [string] $LiveSeedDirectory
)
$ErrorActionPreference = 'Stop'
if (-not $AppDir) { $AppDir = Split-Path -Parent $PSScriptRoot }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$module = Join-Path $PSScriptRoot 'StolotoTop3Archive.cs'
if (-not (Test-Path -LiteralPath $module)) { $module = Join-Path $AppDir 'StolotoTop3Archive.cs' }
$name = 'stoloto-keno2.txt'
$resource = 'Seed.' + $name
$work = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotokeno-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $work) { throw 'Duplicate test workspace.' }
$exe = Join-Path $work 'ArchiveTests.exe'
$seed = Join-Path $work $name
[void][IO.Directory]::CreateDirectory($work)
try {
    if ($LiveSeedDirectory) {
        $folder = [IO.Path]::GetFullPath($LiveSeedDirectory).TrimEnd('\','/')
        $data = $null
        foreach ($candidate in @($name, 'keno.txt', 'archive.txt')) {
            $inputFile = Join-Path $folder $candidate
            if ([IO.File]::Exists($inputFile)) {
                if ((Get-Item -LiteralPath $inputFile).Length -gt 32MB) { throw 'Seed too large.' }
                $data = [IO.File]::ReadAllBytes($inputFile)
                break
            }
        }
        if ($null -eq $data) {
            # Read the installed package as bytes. Never invoke its entry point or load it from disk by name.
            $app = Join-Path (Split-Path -Parent $folder) 'FortuneCollector.exe'
            $assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($app))
            $stream = $assembly.GetManifestResourceStream($resource)
            if ($null -eq $stream) { throw "Missing $resource in $app" }
            $copy = [IO.MemoryStream]::new()
            try {
                if ($stream.Length -le 0 -or $stream.Length -gt 32MB) { throw 'Invalid embedded seed length.' }
                $stream.CopyTo($copy)
                if ($copy.Length -ne $stream.Length) { throw 'Truncated embedded seed.' }
                $data = $copy.ToArray()
            } finally { $copy.Dispose(); $stream.Dispose() }
        }
        if ($data.Length -eq 0) { throw 'Empty archive.' }
        [IO.File]::WriteAllBytes($seed, $data)
    } else {
        # The offline fixture is a single verified row. Compile it into the test assembly too.
        [IO.File]::WriteAllText($seed, '318643|2026-02-28 13:47:30|246440086|12,52,16,4,79,17,73,77,78,68,66,37,74,41,26,46,25,45,21,47|6|FIFTY_FIFTY|100|0,0,0,0,0,0,0,5000,0,0,0,1063,0,0,0,0,364,0,0,1200,4180,0,200,750,1920,0,200,400,300,0,100,300,300,280,289,150,150,150,163,150,200,100,100,0,0,340,0,0,0,0,0,700,0,0,0,0' + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    }
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/resource:$seed,$resource") ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoKenoArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $work } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Keno archive tests failed.' }
} finally {
    foreach ($created in @($exe, $seed)) {
        if ([IO.File]::Exists($created)) { [IO.File]::Delete($created) }
    }
    [IO.Directory]::Delete($work, $false)
}
